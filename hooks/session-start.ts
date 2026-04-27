#!/usr/bin/env node
/**
 * SessionStart hook.
 *
 * Responsibilities (in order):
 *   1. Bootstrap the vault if missing (idempotent).
 *   2. Detect the current project, ensure its tree exists.
 *   3. Create a fresh active session file, persist its id as flag.
 *   4. Emit `additionalContext` with: wizard nudge (first run only),
 *      Brújula excerpt, last 3 archived sessions of this project,
 *      recent decisions/gotchas from `notes/`, list of brain topics.
 *
 * Hard cap: ~2K tokens of injected context. Silent-fails on every error.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { writeRawContext, debug } from "../lib/hook-io.ts";
import { isInternalCall } from "../lib/hook-guard.ts";
import {
	bootstrapVault,
	isWizardPending,
	listVaultBrainFiles,
} from "../lib/bootstrap.ts";
import {
	vaultPaths,
	detectProject,
	projectPaths,
} from "../lib/paths.ts";
import {
	createSessionFile,
	makeSessionId,
	writeActiveSession,
	ppidFlagPath,
	cleanupStaleFlagFiles,
} from "../lib/session.ts";
import { ensureProjectTree } from "../lib/project-init.ts";
import { take, listMdRecursive, listByMtime } from "../lib/fs-utils.ts";
import { loadConfig, effectiveConfig } from "../lib/config.ts";
import { splitFrontmatter, parseFrontmatter } from "../lib/frontmatter.ts";

const MAX_CONTEXT_CHARS = 8000; // ≈ 2K tokens

function safe<T>(fn: () => T, fallback: T): T {
	try {
		return fn();
	} catch (e) {
		debug("session-start: error", e);
		return fallback;
	}
}

function readNorthStar(vault: ReturnType<typeof vaultPaths>): string {
	// Prefer new Spanish name; fall back to legacy English name for unmigrated vaults.
	const p = existsSync(vault.brujulaPath)
		? vault.brujulaPath
		: join(vault.brain, "North Star.md");
	if (!existsSync(p)) return "(Brújula aún no configurada)";
	const raw = safe(() => readFileSync(p, "utf-8"), "");
	const body = splitFrontmatter(raw).body.trim();
	return take(body, 25);
}

function readClaudeContext(proj: ReturnType<typeof projectPaths>): string {
	const p = proj.claudeContextPath;
	if (!existsSync(p)) return "(grafo no generado — corre `/dm-init`)";
	const raw = safe(() => readFileSync(p, "utf-8"), "");
	return splitFrontmatter(raw).body.trim();
}

function recentArchivedSessions(
	project: ReturnType<typeof projectPaths>,
	n: number,
): string {
	if (!existsSync(project.sessionsArchive)) return "(sin sesiones archivadas)";
	const files = listMdRecursive(project.sessionsArchive);
	const ranked = files
		.map((f) => {
			try {
				return { f, mtime: statSync(f).mtimeMs };
			} catch {
				return { f, mtime: 0 };
			}
		})
		.sort((a, b) => b.mtime - a.mtime)
		.slice(0, n);

	if (ranked.length === 0) return "(sin sesiones archivadas)";

	const blocks: string[] = [];
	for (const { f } of ranked) {
		const raw = safe(() => readFileSync(f, "utf-8"), "");
		const fm = parseFrontmatter(raw);
		const body = splitFrontmatter(raw).body.trim();
		const date = fm["date"] ?? "?";
		const compressed = fm["compressed"] === true ? " [wenyan]" : "";
		// Take first ~12 lines of compressed sessions; they're already dense.
		blocks.push(`#### ${date}${compressed} — \`${f.split(/[\\/]/).pop()}\`\n\n${take(body, 12)}`);
	}
	return blocks.join("\n\n");
}

function recentNotes(dir: string, n: number, label: string): string {
	if (!existsSync(dir)) return `(sin ${label})`;
	const files = listByMtime(dir, (name) => name.endsWith(".md")).slice(0, n);
	if (files.length === 0) return `(sin ${label})`;
	const lines: string[] = [];
	for (const { name } of files) {
		const p = join(dir, name);
		const raw = safe(() => readFileSync(p, "utf-8"), "");
		const fm = parseFrontmatter(raw);
		const date = fm["date"] ?? "?";
		const desc = fm["description"];
		const title = name.replace(/\.md$/, "");
		lines.push(
			`- ${date} — [[${title}]]` + (desc ? ` — ${desc}` : ""),
		);
	}
	return lines.join("\n");
}

function brainIndex(vault: ReturnType<typeof vaultPaths>): string {
	const files = listVaultBrainFiles(vault);
	if (files.length === 0) return "(brain/ vacío)";
	const lines: string[] = [];
	for (const f of files) {
		const raw = safe(() => readFileSync(join(vault.brain, f), "utf-8"), "");
		const fm = parseFrontmatter(raw);
		const desc = fm["description"];
		const name = f.replace(/\.md$/, "");
		lines.push(`- [[${name}]]${desc ? ` — ${desc}` : ""}`);
	}
	return lines.join("\n");
}

function wizardNudge(): string {
	return [
		"### Primera ejecución detectada",
		"",
		"deep-mind acaba de inicializar tu vault en `~/.deep-mind/` con la",
		"estructura por defecto. Para registrar este proyecto en el cerebro,",
		"corre **`/dm-init`** cuando estés listo. Para ver el estado del vault,",
		"**`/dm-status`**.",
		"",
		"Puedes editar `brain/Brujula.md` para definir tus goals — el",
		"contenido se inyecta en cada sesión a partir de ahora.",
		"",
	].join("\n");
}

async function main(): Promise<void> {
	if (isInternalCall()) {
		debug("session-start: skipped (internal call)");
		return;
	}
	const vault = vaultPaths();
	const bootstrapResult = safe(
		() => bootstrapVault(vault),
		{ created: false, wizardPending: true, vaultPath: vault.root, created_paths: [] },
	);
	debug("session-start: bootstrap", bootstrapResult);

	const project = detectProject();
	const proj = projectPaths(vault, project.slug);
	safe(() => ensureProjectTree(proj), undefined);

	// Clean up flags from dead processes before writing the new one.
	safe(() => cleanupStaleFlagFiles(vault), undefined);

	const sessionId = makeSessionId();
	const sessionPath = safe(
		() => createSessionFile(proj, sessionId),
		"",
	);
	if (sessionPath) {
		const flagPath = ppidFlagPath(vault);
		writeActiveSession(vault, {
			id: sessionId,
			projectSlug: project.slug,
			path: sessionPath,
			startedAt: new Date().toISOString(),
		}, flagPath);
	}

	const cfg = effectiveConfig(loadConfig(vault));
	void cfg.context_inject_max_tokens;

	const sections: string[] = [
		"## deep-mind context",
		"",
		`*proyecto: \`${project.slug}\` · sesión: \`${sessionId}\` · vault: \`${vault.root}\`*`,
		"",
	];

	if (isWizardPending(vault)) {
		sections.push(wizardNudge());
	}

	sections.push("### North Star", readNorthStar(vault), "");
	sections.push("### Brain (índice)", brainIndex(vault), "");
	sections.push("### Codebase (wenyan)", readClaudeContext(proj), "");
	sections.push(
		"### Decisiones recientes (este proyecto)",
		recentNotes(proj.notesDecisions, 5, "decisiones"),
		"",
	);
	sections.push(
		"### Gotchas recientes (este proyecto)",
		recentNotes(proj.notesGotchas, 5, "gotchas"),
		"",
	);
	sections.push(
		"### Últimas 3 sesiones archivadas (wenyan)",
		recentArchivedSessions(proj, 3),
		"",
	);

	let output = sections.join("\n");
	if (output.length > MAX_CONTEXT_CHARS) {
		output = output.slice(0, MAX_CONTEXT_CHARS) + "\n\n*[contexto truncado al límite de inyección]*\n";
	}

	writeRawContext(output);

	// Also kick a fire-and-forget index refresh so the next /dm-search is fresh.
	// Spawn detached; do not wait.
	try {
		const here = dirname(fileURLToPath(import.meta.url));
		const refresh = spawn(process.execPath, [
			"--experimental-strip-types",
			join(here, "..", "scripts", "dm-refresh-index.ts"),
		], { stdio: "ignore", detached: true });
		refresh.unref();
	} catch (e) {
		debug("session-start: index refresh spawn failed", e);
	}

	// Avoid unused-import warning when readdirSync isn't called directly.
	void readdirSync;
}

main().then(
	() => process.exit(0),
	(err) => {
		debug("session-start: top-level error", err);
		process.exit(0);
	},
);
