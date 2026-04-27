/** File system walker: returns all source files to analyze. */

import { readdirSync, statSync, type Dirent } from "node:fs";
import { join, relative, extname } from "node:path";
import { ALWAYS_EXCLUDE, EXT_TO_LANG, LANGUAGES, MAX_FILE_BYTES } from "./language.ts";
import { GitIgnore } from "./ignore.ts";

export interface DetectedFile {
	abs: string;
	rel: string;    // relative to project root
	language: string;
	size: number;
}

export interface DetectResult {
	ok: boolean;
	reason?: string;
	files: DetectedFile[];
}

function buildExcludeSet(dirName: string): boolean {
	return ALWAYS_EXCLUDE.has(dirName);
}

function isLangExcluded(dirName: string): boolean {
	for (const def of Object.values(LANGUAGES)) {
		if (def.excludeDirs.includes(dirName)) return true;
	}
	return false;
}

function walk(
	dir: string,
	projectRoot: string,
	gi: GitIgnore,
	results: DetectedFile[],
	maxFiles: number,
): boolean {
	let entries: Dirent<string>[];
	try {
		entries = readdirSync(dir, { withFileTypes: true, encoding: "utf8" });
	} catch {
		return true;
	}

	for (const entry of entries) {
		if (results.length >= maxFiles) return false;

		const name = entry.name;
		if (buildExcludeSet(name) || isLangExcluded(name)) continue;

		const abs = join(dir, name);
		const rel = relative(projectRoot, abs).replace(/\\/g, "/");

		if (entry.isDirectory()) {
			if (gi.ignores(rel, true)) continue;
			if (!walk(abs, projectRoot, gi, results, maxFiles)) return false;
		} else if (entry.isFile()) {
			if (gi.ignores(rel, false)) continue;
			const ext = extname(name).toLowerCase();
			const lang = EXT_TO_LANG.get(ext);
			if (!lang) continue;
			let size = 0;
			try { size = statSync(abs).size; } catch { continue; }
			results.push({ abs, rel, language: lang, size });
		}
	}
	return true;
}

export function detectFiles(projectRoot: string, maxFiles: number): DetectResult {
	const gi = GitIgnore.load(projectRoot);
	const files: DetectedFile[] = [];
	const ok = walk(projectRoot, projectRoot, gi, files, maxFiles);
	if (!ok) {
		return {
			ok: false,
			reason: `Demasiados archivos (>${maxFiles}). Usa --max-files para aumentar el límite.`,
			files,
		};
	}
	return { ok: true, files };
}
