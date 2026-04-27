#!/usr/bin/env node
/**
 * PreCompact hook.
 *
 * Triggered before Claude Code compacts its conversation context. We:
 *   1. Copy the full transcript to `projects/<slug>/transcripts/`.
 *   2. Rotate transcripts to retain the last N (default 30).
 *   3. Spawn a *detached* compressor over the active session file. The
 *      compression itself can take 30-60s; we cannot block PreCompact
 *      that long, so we fire-and-forget and let the worker finish in
 *      the background. Result lands as a new (compressed) version of the
 *      same active file with a `.original.md` backup.
 *
 * Silent-fail on every error.
 */

import { copyFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { readStdinJson, debug } from "../lib/hook-io.ts";
import { isInternalCall } from "../lib/hook-guard.ts";
import { vaultPaths, projectPaths } from "../lib/paths.ts";
import { readActiveSession, ppidFlagPath } from "../lib/session.ts";
import { ensureDir, pruneByCount } from "../lib/fs-utils.ts";
import { loadConfig, effectiveConfig } from "../lib/config.ts";

type HookInput = {
	readonly transcript_path?: unknown;
	readonly trigger?: unknown;
};

function pad(n: number): string {
	return n.toString().padStart(2, "0");
}

function timestamp(d = new Date()): string {
	return (
		`${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}` +
		`_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
	);
}

async function main(): Promise<void> {
	if (isInternalCall()) {
		debug("pre-compact: skipped (internal call)");
		process.exit(0);
	}
	const input = await readStdinJson<HookInput>();
	if (!input) process.exit(0);

	const vault = vaultPaths();
	const session = readActiveSession(vault, ppidFlagPath(vault));
	if (!session) {
		debug("pre-compact: no active session");
		process.exit(0);
	}

	const cfg = effectiveConfig(loadConfig(vault));
	const proj = projectPaths(vault, session.projectSlug);

	// 1. Backup transcript.
	const transcriptPath =
		typeof input.transcript_path === "string" ? input.transcript_path : "";
	if (transcriptPath && existsSync(transcriptPath)) {
		ensureDir(proj.transcripts);
		const trigger =
			typeof input.trigger === "string" ? input.trigger : "unknown";
		const dest = join(
			proj.transcripts,
			`session_${trigger}_${timestamp()}.jsonl`,
		);
		try {
			copyFileSync(transcriptPath, dest);
			debug(`pre-compact: backup → ${dest}`);
		} catch (e) {
			debug("pre-compact: backup failed", e);
		}

		// 2. Rotate.
		pruneByCount(
			proj.transcripts,
			(n) => n.startsWith("session_") && n.endsWith(".jsonl"),
			cfg.transcript_retention,
		);
	}

	// 3. Fire-and-forget compression worker on the active session file.
	//    Worker runs `scripts/dm-compress-worker.ts` which takes the file
	//    path and a mode and exits when done.
	if (existsSync(session.path)) {
		try {
			const here = dirname(fileURLToPath(import.meta.url));
			const worker = join(here, "..", "scripts", "dm-compress-worker.ts");
			const child = spawn(
				process.execPath,
				[
					"--experimental-strip-types",
					worker,
					session.path,
					cfg.default_mode,
				],
				{
					stdio: "ignore",
					detached: true,
					windowsHide: true,
				},
			);
			child.unref();
			debug(`pre-compact: spawned compressor for ${session.path}`);
		} catch (e) {
			debug("pre-compact: compressor spawn failed", e);
		}
	}
}

main().then(
	() => process.exit(0),
	(err) => {
		debug("pre-compact: top-level error", err);
		process.exit(0);
	},
);
