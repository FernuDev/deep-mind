/**
 * Compression orchestrator.
 *
 * Pipeline:
 *   1. Refuse sensitive paths (denylist).
 *   2. Refuse files larger than MAX_FILE_SIZE (safety + cost cap).
 *   3. Skip non-text / binary files by extension.
 *   4. Read original; back up to `<file>.original.md` if missing.
 *   5. Call LLM with the wenyan prompt for the chosen mode.
 *   6. Validate output. On failure, retry up to MAX_RETRIES with a fix
 *      prompt that targets each validation error.
 *   7. On success, atomically write the compressed text to the original
 *      path. On final failure, restore the original from backup.
 *
 * Adapted from caveman's `compress.py` — same retry loop, same backup
 * convention, but in TypeScript and with prompts in Spanish.
 */

import {
	existsSync,
	readFileSync,
	writeFileSync,
	statSync,
	unlinkSync,
} from "node:fs";
import { extname, basename } from "node:path";
import { isSensitivePath } from "./sensitive.ts";
import { callLLM, stripWrapperFence } from "./llm.ts";
import { buildCompressPrompt, buildFixPrompt } from "./wenyan-prompts.ts";
import { validate } from "./validate.ts";
import type { CompressionMode, CompressionEngine } from "./config.ts";

const MAX_FILE_SIZE = 500_000; // 500 KB
const MAX_RETRIES = 2;

const TEXT_EXTENSIONS: ReadonlySet<string> = new Set([
	".md",
	".markdown",
	".mdx",
	".txt",
	"",
]);

const BINARY_REFUSE_EXTENSIONS: ReadonlySet<string> = new Set([
	".py",
	".js",
	".ts",
	".tsx",
	".jsx",
	".mjs",
	".cjs",
	".json",
	".yaml",
	".yml",
	".toml",
	".env",
	".lock",
	".css",
	".scss",
	".html",
	".htm",
	".xml",
	".sql",
	".sh",
	".bash",
	".zsh",
	".ps1",
	".bat",
	".cmd",
	".exe",
	".dll",
	".so",
	".dylib",
	".bin",
	".png",
	".jpg",
	".jpeg",
	".gif",
	".webp",
	".pdf",
	".zip",
	".tar",
	".gz",
]);

export type CompressOptions = {
	mode?: CompressionMode;
	engine?: CompressionEngine;
	model?: string;
	timeoutMs?: number;
	keepBackup?: boolean;
	silent?: boolean;
};

/**
 * "Tell" markers that reveal a file is itself a compressor prompt — a
 * symptom of the recursion bug where `claude --print` re-triggered our
 * hooks and logged the prompt as user input. We refuse to compress such
 * files; the runtime guard in hook-guard.ts already prevents the
 * recursion, but this catches any leftover poisoned files.
 */
const RECURSION_MARKERS: readonly string[] = [
	"=== TEXTO A COMPRIMIR ===",
	"Eres un compresor de memoria",
	"Modo: WENYAN-FULL",
	"Estás corrigiendo un archivo wenyan-comprimido",
];

export function looksRecursive(content: string): boolean {
	let hits = 0;
	for (const marker of RECURSION_MARKERS) {
		if (content.includes(marker)) hits++;
		if (hits >= 2) return true;
	}
	return false;
}

export type CompressResult = {
	ok: boolean;
	skipped: boolean;
	reason?: string;
	originalBytes?: number;
	compressedBytes?: number;
	savedPercent?: number;
	backupPath?: string;
	mode?: CompressionMode;
	attempts?: number;
};

export function backupPathFor(filepath: string): string {
	const ext = extname(filepath);
	if (ext.toLowerCase() === ".md") {
		return filepath.slice(0, -ext.length) + ".original.md";
	}
	return filepath + ".original";
}

export function shouldCompress(filepath: string): {
	ok: boolean;
	reason?: string;
} {
	const name = basename(filepath);
	if (name.endsWith(".original.md") || name.endsWith(".original")) {
		return { ok: false, reason: "es backup .original" };
	}
	const ext = extname(filepath).toLowerCase();
	if (BINARY_REFUSE_EXTENSIONS.has(ext)) {
		return { ok: false, reason: `extensión no comprimible: ${ext}` };
	}
	if (!TEXT_EXTENSIONS.has(ext)) {
		// Unknown extension — be conservative and skip.
		return { ok: false, reason: `extensión desconocida: ${ext}` };
	}
	return { ok: true };
}

export async function compressFile(
	filepath: string,
	options: CompressOptions = {},
): Promise<CompressResult> {
	const mode = options.mode ?? "wenyan-lite";

	// 1. Existence and basic checks.
	if (!existsSync(filepath)) {
		return { ok: false, skipped: true, reason: "archivo no existe" };
	}
	const stat = statSync(filepath);
	if (!stat.isFile()) {
		return { ok: false, skipped: true, reason: "no es archivo" };
	}
	if (stat.size > MAX_FILE_SIZE) {
		return {
			ok: false,
			skipped: true,
			reason: `archivo > ${MAX_FILE_SIZE} bytes`,
		};
	}

	// 2. Sensitive path refuse.
	if (isSensitivePath(filepath)) {
		return {
			ok: false,
			skipped: true,
			reason: "ruta sensible (credenciales/secretos)",
		};
	}

	// 3. File-type policy.
	const policy = shouldCompress(filepath);
	if (!policy.ok) {
		return { ok: false, skipped: true, reason: policy.reason };
	}

	// 4. Read original, prepare backup.
	const original = readFileSync(filepath, "utf-8");

	// 4a. Recursion poison check.
	if (looksRecursive(original)) {
		return {
			ok: false,
			skipped: true,
			reason:
				"contenido parece basura recursiva (prompt del compresor) — saltado",
		};
	}

	const backupPath = backupPathFor(filepath);
	const backupExisted = existsSync(backupPath);

	// If a backup already exists and contains different content, keep it
	// untouched — the user may have hand-edited the .original.
	if (!backupExisted) {
		writeFileSync(backupPath, original, "utf-8");
	}

	// 5. First compression attempt.
	let compressed: string;
	let attempts = 0;
	{
		const prompt = buildCompressPrompt(mode, original);
		const r = await callLLM(prompt, {
			engine: options.engine,
			model: options.model,
			timeoutMs: options.timeoutMs,
		});
		attempts++;
		if (!r.ok) {
			if (!backupExisted) {
				try {
					unlinkSync(backupPath);
				} catch {
					/* noop */
				}
			}
			return {
				ok: false,
				skipped: false,
				reason: `LLM falló (${r.backend}): ${r.error}`,
				attempts,
			};
		}
		compressed = stripWrapperFence(r.text);
	}

	// 6. Validate + fix loop.
	for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
		const result = validate(original, compressed);
		if (result.valid) break;

		if (attempt === MAX_RETRIES - 1) {
			// Final failure → restore backup.
			if (!backupExisted) {
				try {
					unlinkSync(backupPath);
				} catch {
					/* noop */
				}
			}
			return {
				ok: false,
				skipped: false,
				reason: `validación falló tras ${attempts} intento(s): ${result.errors.slice(0, 3).join("; ")}`,
				attempts,
			};
		}

		// Cherry-pick fix.
		const fixPrompt = buildFixPrompt(original, compressed, result.errors);
		const r = await callLLM(fixPrompt, {
			engine: options.engine,
			model: options.model,
			timeoutMs: options.timeoutMs,
		});
		attempts++;
		if (!r.ok) {
			if (!backupExisted) {
				try {
					unlinkSync(backupPath);
				} catch {
					/* noop */
				}
			}
			return {
				ok: false,
				skipped: false,
				reason: `fix LLM falló: ${r.error}`,
				attempts,
			};
		}
		compressed = stripWrapperFence(r.text);
	}

	// 7. Write compressed text to original path.
	writeFileSync(filepath, compressed, "utf-8");

	const originalBytes = Buffer.byteLength(original, "utf-8");
	const compressedBytes = Buffer.byteLength(compressed, "utf-8");
	const savedPercent =
		originalBytes > 0
			? Math.round((1 - compressedBytes / originalBytes) * 100)
			: 0;

	return {
		ok: true,
		skipped: false,
		originalBytes,
		compressedBytes,
		savedPercent,
		backupPath,
		mode,
		attempts,
	};
}

/**
 * Restore `<file>.original.md` over `<file>`. Used by /dm-decompress.
 */
export function decompressFile(filepath: string): {
	ok: boolean;
	reason?: string;
} {
	const backup = backupPathFor(filepath);
	if (!existsSync(backup)) {
		return { ok: false, reason: "no existe .original" };
	}
	try {
		const data = readFileSync(backup, "utf-8");
		writeFileSync(filepath, data, "utf-8");
		return { ok: true };
	} catch (e) {
		return {
			ok: false,
			reason: e instanceof Error ? e.message : String(e),
		};
	}
}
