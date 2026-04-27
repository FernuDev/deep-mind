#!/usr/bin/env node
/**
 * Background archive worker (Stop hook).
 *
 * Spawned detached by the Stop hook. Takes:
 *   argv[2] = session id
 *   argv[3] = project slug
 *   argv[4] = active session file path
 *   argv[5] = archive compression mode (wenyan-full by default)
 *
 * Steps:
 *   1. Wait 3s (let any final agent writes settle).
 *   2. Update the session frontmatter: set duration_min based on
 *      `started_at`, mark compressed=true.
 *   3. Compress with archive_mode.
 *   4. Move the file to `sessions/archive/YYYY/MM/<id>.md`.
 *   5. Move the `.original.md` backup alongside.
 *   6. Clear the active-session flag.
 *   7. Prune archive by retention policy.
 */

import { existsSync, renameSync, readFileSync, writeFileSync, statSync, unlinkSync } from "node:fs";
import { join, basename } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { compressFile, backupPathFor } from "../lib/compress.ts";
import { vaultPaths, projectPaths } from "../lib/paths.ts";
import { archivePathFor, clearActiveSession, readActiveSession, ppidFlagPath } from "../lib/session.ts";
import {
	parseFrontmatter,
	splitFrontmatter,
	withFrontmatter,
	type Frontmatter,
} from "../lib/frontmatter.ts";
import { loadConfig, effectiveConfig, type CompressionMode } from "../lib/config.ts";
import { listMdRecursive } from "../lib/fs-utils.ts";
import { debug } from "../lib/hook-io.ts";

function updateSessionFrontmatter(filepath: string): void {
	if (!existsSync(filepath)) return;
	const raw = readFileSync(filepath, "utf-8");
	const fm = parseFrontmatter(raw) as Frontmatter;
	const body = splitFrontmatter(raw).body;
	const startedAtRaw = fm["started_at"];
	let durationMin = 0;
	if (typeof startedAtRaw === "string") {
		const start = Date.parse(startedAtRaw);
		if (!Number.isNaN(start)) {
			durationMin = Math.max(0, Math.round((Date.now() - start) / 60000));
		}
	}
	fm["duration_min"] = durationMin;
	fm["compressed"] = true;
	fm["closed_at"] = new Date().toISOString();
	writeFileSync(filepath, withFrontmatter(fm, body), "utf-8");
}

function pruneArchive(archiveRoot: string, retain: number): void {
	if (!existsSync(archiveRoot)) return;
	const all = listMdRecursive(archiveRoot)
		.map((p) => {
			try {
				return { p, mtime: statSync(p).mtimeMs };
			} catch {
				return { p, mtime: 0 };
			}
		})
		.sort((a, b) => b.mtime - a.mtime);
	for (const { p } of all.slice(retain)) {
		try {
			unlinkSync(p);
			const backup = backupPathFor(p);
			if (existsSync(backup)) unlinkSync(backup);
		} catch {
			/* best effort */
		}
	}
}

async function main(): Promise<void> {
	const sessionId = process.argv[2];
	const slug = process.argv[3];
	const activePath = process.argv[4];
	const mode = (process.argv[5] as CompressionMode) || "wenyan-full";
	// argv[6] = PPID of the Claude Code process that spawned stop.ts
	const ownerPpid = parseInt(process.argv[6] ?? "0", 10);

	if (!sessionId || !slug || !activePath) {
		debug("stop-worker: missing args");
		process.exit(0);
	}

	const vault = vaultPaths();
	const proj = projectPaths(vault, slug);
	const cfg = effectiveConfig(loadConfig(vault));

	// Resolve which flag file this session owns.
	// Falls back to the legacy global flag if no PPID was provided.
	const flagPath = ownerPpid > 0
		? ppidFlagPath(vault, ownerPpid)
		: vault.sessionFlagPath;

	// 1. Settle delay.
	await sleep(3000);

	if (!existsSync(activePath)) {
		debug(`stop-worker: ${activePath} disappeared`);
		clearActiveSession(vault, flagPath);
		process.exit(0);
	}

	// 2. Update frontmatter (duration, compressed flag).
	try {
		updateSessionFrontmatter(activePath);
	} catch (e) {
		debug("stop-worker: frontmatter update failed", e);
	}

	// 3. Compress.
	const result = await compressFile(activePath, {
		mode,
		engine: cfg.engine,
		model: cfg.model,
		timeoutMs: 180_000,
	});
	if (!result.ok) {
		debug(`stop-worker: compression failed — ${result.reason}`);
		// Still archive uncompressed so we don't lose the log.
	} else {
		debug(`stop-worker: compressed ${activePath} (${result.savedPercent}%)`);
	}

	// 4. Move active → archive.
	const dest = archivePathFor(proj, sessionId);
	try {
		renameSync(activePath, dest);
		debug(`stop-worker: archived → ${dest}`);
	} catch (e) {
		debug("stop-worker: rename failed", e);
		process.exit(0);
	}

	// 5. Move .original.md alongside if it exists.
	const backupActive = backupPathFor(activePath);
	if (existsSync(backupActive)) {
		const backupDest = backupPathFor(dest);
		try {
			renameSync(backupActive, backupDest);
		} catch (e) {
			debug("stop-worker: backup move failed", e);
		}
	}

	// 6. Clear flag — ONLY if it still points to THIS session.
	// Using the per-PPID flag path means concurrent windows never share a flag,
	// and sequential sessions in the same window can't clobber each other:
	// if SessionStart already wrote a new session to this flag, we skip the clear.
	const currentSession = readActiveSession(vault, flagPath);
	if (!currentSession || currentSession.id === sessionId) {
		clearActiveSession(vault, flagPath);
	} else {
		debug(`stop-worker: flag already updated to ${currentSession.id} — skipping clear`);
	}

	// 7. Prune archive.
	pruneArchive(proj.sessionsArchive, cfg.session_log_retention);

	void basename;
}

main().then(
	() => process.exit(0),
	(err) => {
		debug("stop-worker: top-level error", err);
		process.exit(0);
	},
);
