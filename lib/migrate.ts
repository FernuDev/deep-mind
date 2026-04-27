/**
 * One-shot vault migration to v1.1.0.
 *
 * Called by bootstrapVault() when manifest.version < "1.1.0".
 * Idempotent — each step checks its target state before acting.
 *
 * Changes:
 *   - Rename English brain seeds to Spanish.
 *   - Rename English templates to Spanish.
 *   - Delete stray 0-byte vault-root community file.
 *   - Delete empty vault-level knowledge-graph/ stub.
 *   - Move duplicate README.md in deep-mind project to transcripts/.
 *   - Archive orphaned active sessions (mtime > 24h).
 *   - Fix empty vault_path in config.json.
 */

import {
	existsSync,
	renameSync,
	unlinkSync,
	rmSync,
	mkdirSync,
	readFileSync,
	writeFileSync,
	statSync,
	readdirSync,
} from "node:fs";
import { join } from "node:path";
import type { VaultPaths } from "./paths.ts";

const BRAIN_RENAMES: [string, string][] = [
	["North Star.md", "Brujula.md"],
	["Projects.md", "Proyectos.md"],
	["Skills.md", "Habilidades.md"],
	["Gotchas.md", "Tropiezos.md"],
];

const TEMPLATE_RENAMES: [string, string][] = [
	["Session.md", "Sesion.md"],
	["Gotcha.md", "Tropiezo.md"],
	["Pattern.md", "Patron.md"],
	["Project.md", "Proyecto.md"],
];

function safeStat(p: string): { size: number; mtimeMs: number } | null {
	try { return statSync(p); } catch { return null; }
}

function archivePath(sessionsArchive: string, filename: string): string {
	const now = new Date();
	const year = now.getFullYear().toString();
	const month = (now.getMonth() + 1).toString().padStart(2, "0");
	const dir = join(sessionsArchive, year, month);
	mkdirSync(dir, { recursive: true });
	return join(dir, filename);
}

export function migrateVaultIfNeeded(vault: VaultPaths): void {
	// 1. Rename brain seeds.
	for (const [oldName, newName] of BRAIN_RENAMES) {
		const oldPath = join(vault.brain, oldName);
		const newPath = join(vault.brain, newName);
		if (existsSync(oldPath) && !existsSync(newPath)) {
			try { renameSync(oldPath, newPath); } catch { /* best effort */ }
		}
	}

	// 2. Rename templates.
	for (const [oldName, newName] of TEMPLATE_RENAMES) {
		const oldPath = join(vault.templates, oldName);
		const newPath = join(vault.templates, newName);
		if (existsSync(oldPath) && !existsSync(newPath)) {
			try { renameSync(oldPath, newPath); } catch { /* best effort */ }
		}
	}

	// 3. Delete stray 0-byte vault-root community file.
	const stray = join(vault.root, "_COMMUNITY_EstojanApp.tsx.md");
	const strayStat = safeStat(stray);
	if (strayStat && strayStat.size === 0) {
		try { unlinkSync(stray); } catch { /* best effort */ }
	}

	// 4. Delete vault-level knowledge-graph/ if it only contains the empty canvas stub.
	const vaultKg = join(vault.root, "knowledge-graph");
	if (existsSync(vaultKg)) {
		try {
			const canvas = join(vaultKg, "obsidian", "graph.canvas");
			let isEmpty = false;
			if (existsSync(canvas)) {
				const content = readFileSync(canvas, "utf-8").trim();
				isEmpty = content === "{}" || content === "";
			} else {
				// No canvas at all — check if dir is fully empty
				const entries = readdirSync(vaultKg);
				isEmpty = entries.length === 0;
			}
			if (isEmpty) {
				rmSync(vaultKg, { recursive: true, force: true });
			}
		} catch { /* best effort */ }
	}

	// 5. In projects/deep-mind/: move README.md → transcripts/legacy-readme.md
	//    if both deep-mind.md and README.md coexist.
	const dmProject = join(vault.projects, "deep-mind");
	if (existsSync(dmProject)) {
		const slugMd  = join(dmProject, "deep-mind.md");
		const readme  = join(dmProject, "README.md");
		const transcripts = join(dmProject, "transcripts");
		if (existsSync(slugMd) && existsSync(readme)) {
			const dest = join(transcripts, "legacy-readme.md");
			if (!existsSync(dest)) {
				try {
					mkdirSync(transcripts, { recursive: true });
					renameSync(readme, dest);
				} catch { /* best effort */ }
			}
		}
	}

	// 6. Archive orphaned active sessions (mtime > 24h) across all projects.
	const twentyFourHoursMs = 24 * 60 * 60 * 1000;
	const now = Date.now();
	if (existsSync(vault.projects)) {
		let projectDirs: string[];
		try { projectDirs = readdirSync(vault.projects); } catch { projectDirs = []; }
		for (const slug of projectDirs) {
			const activeDir = join(vault.projects, slug, "sessions", "active");
			const archiveDir = join(vault.projects, slug, "sessions", "archive");
			if (!existsSync(activeDir)) continue;
			let files: string[];
			try { files = readdirSync(activeDir); } catch { continue; }
			for (const f of files) {
				if (!f.endsWith(".md")) continue;
				const fp = join(activeDir, f);
				const st = safeStat(fp);
				if (!st) continue;
				if (now - st.mtimeMs > twentyFourHoursMs) {
					const dest = archivePath(archiveDir, f);
					if (!existsSync(dest)) {
						try { renameSync(fp, dest); } catch { /* best effort */ }
					}
				}
			}
		}
	}

	// 7. Fix empty vault_path in config.json.
	if (existsSync(vault.configPath)) {
		try {
			const raw = readFileSync(vault.configPath, "utf-8");
			const cfg = JSON.parse(raw) as Record<string, unknown>;
			if (!cfg["vault_path"] || cfg["vault_path"] === "") {
				cfg["vault_path"] = vault.root;
				writeFileSync(vault.configPath, JSON.stringify(cfg, null, 2), "utf-8");
			}
		} catch { /* best effort */ }
	}

}
