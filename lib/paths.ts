/**
 * Resolución de rutas del vault y proyecto.
 *
 * Cascada para resolver la ruta del vault (primera que gane):
 *   1. $DEEP_MIND_VAULT
 *   2. ~/.deep-mind/.deep-mind/config.json → vault_path
 *   3. ~/.deep-mind/  (default)
 *
 * El proyecto se identifica por slug derivado del basename de
 * $CLAUDE_PROJECT_DIR (o cwd si no existe).
 */

import { homedir } from "node:os";
import { join, basename, resolve, sep } from "node:path";
import { existsSync, readFileSync } from "node:fs";

const DEFAULT_VAULT_DIRNAME = ".deep-mind";

export type VaultPaths = {
	readonly root: string;
	readonly brain: string;
	readonly projects: string;
	readonly people: string;
	readonly org: string;
	readonly reference: string;
	readonly templates: string;
	readonly meta: string;
	readonly manifestPath: string;
	readonly configPath: string;
	readonly indexPath: string;
	readonly sessionFlagPath: string;
	readonly brujulaPath: string;
	readonly proyectosPath: string;
};

export type ProjectPaths = {
	readonly slug: string;
	readonly root: string;
	readonly sessionsActive: string;
	readonly sessionsArchive: string;
	readonly notes: string;
	readonly notesDecisions: string;
	readonly notesGotchas: string;
	readonly notesPatterns: string;
	readonly transcripts: string;
	readonly claudeOriginal: string;
	readonly claudeCompressed: string;
	readonly knowledgeGraph: string;
	readonly claudeContextPath: string;
};

function expandHome(p: string): string {
	if (p.startsWith("~/") || p === "~") {
		return join(homedir(), p.slice(1));
	}
	return p;
}

export function resolveVaultRoot(): string {
	const fromEnv = process.env["DEEP_MIND_VAULT"];
	if (fromEnv && fromEnv.trim()) {
		return resolve(expandHome(fromEnv.trim()));
	}
	const defaultRoot = join(homedir(), DEFAULT_VAULT_DIRNAME);
	const cfgPath = join(defaultRoot, ".deep-mind", "config.json");
	if (existsSync(cfgPath)) {
		try {
			const cfg = JSON.parse(readFileSync(cfgPath, "utf-8")) as {
				vault_path?: unknown;
			};
			if (typeof cfg.vault_path === "string" && cfg.vault_path.trim()) {
				return resolve(expandHome(cfg.vault_path.trim()));
			}
		} catch {
			/* config corrupted → fall through to default */
		}
	}
	return defaultRoot;
}

export function vaultPaths(root?: string): VaultPaths {
	const r = root ?? resolveVaultRoot();
	const meta = join(r, ".deep-mind");
	const brain = join(r, "brain");
	return {
		root: r,
		brain,
		projects: join(r, "projects"),
		people: join(r, "people"),
		org: join(r, "org"),
		reference: join(r, "reference"),
		templates: join(r, "templates"),
		meta,
		manifestPath: join(meta, "vault-manifest.json"),
		configPath: join(meta, "config.json"),
		indexPath: join(meta, "index.json"),
		sessionFlagPath: join(meta, ".session-active"),
		brujulaPath: join(brain, "Brujula.md"),
		proyectosPath: join(brain, "Proyectos.md"),
	};
}

const SLUG_INVALID = /[^a-z0-9._-]+/g;

export function slugifyProject(name: string): string {
	const lowered = name.toLowerCase().trim();
	const cleaned = lowered.replace(SLUG_INVALID, "-").replace(/^-+|-+$/g, "");
	return cleaned || "default";
}

export function detectProject(): { name: string; slug: string; cwd: string } {
	const cwd =
		process.env["CLAUDE_PROJECT_DIR"] ??
		process.env["CODEX_PROJECT_DIR"] ??
		process.env["GEMINI_PROJECT_DIR"] ??
		process.cwd();
	const parts = cwd.split(sep).filter(Boolean);
	const name = basename(cwd) || (parts.length > 0 ? parts[parts.length - 1]! : "default");
	return { name, slug: slugifyProject(name), cwd };
}

export function projectPaths(vault: VaultPaths, slug: string): ProjectPaths {
	const root = join(vault.projects, slug);
	const sessions = join(root, "sessions");
	const notes = join(root, "notes");
	return {
		slug,
		root,
		sessionsActive: join(sessions, "active"),
		sessionsArchive: join(sessions, "archive"),
		notes,
		notesDecisions: join(notes, "decisions"),
		notesGotchas: join(notes, "gotchas"),
		notesPatterns: join(notes, "patterns"),
		transcripts: join(root, "transcripts"),
		claudeOriginal: join(root, "CLAUDE.original.md"),
		claudeCompressed: join(root, "CLAUDE.compressed.md"),
		knowledgeGraph: join(root, "knowledge-graph"),
		claudeContextPath: join(root, "knowledge-graph", "CLAUDE-CONTEXT.md"),
	};
}

/**
 * Returns true if `child` is contained inside `parent` (or equals it).
 * Resolves both paths; safe against `..` shenanigans.
 */
export function isInside(parent: string, child: string): boolean {
	const p = resolve(parent);
	const c = resolve(child);
	if (c === p) return true;
	const withSep = p.endsWith(sep) ? p : p + sep;
	return c.startsWith(withSep);
}
