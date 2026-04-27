#!/usr/bin/env node
/**
 * Stop hook.
 *
 * Single job: spawn a detached worker that
 *   - waits a few seconds (so any final agent writes settle),
 *   - compresses the active session file with `archive_mode`
 *     (wenyan-full by default),
 *   - moves it to `sessions/archive/YYYY/MM/`,
 *   - clears the active-session flag.
 *
 * Conceptually the agent has already ended its turn by the time Stop
 * fires, so we do NOT inject `additionalContext` here — the Stop schema
 * rejects `hookSpecificOutput` anyway. The "promote decisions/gotchas
 * before closing" nudge lives in `/dm-wrap.md` and the `## deep-mind`
 * section of CLAUDE.md (read at SessionStart).
 *
 * The worker is `scripts/dm-stop-worker.ts`.
 */

import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { readStdinJson, debug } from "../lib/hook-io.ts";
import { isInternalCall } from "../lib/hook-guard.ts";
import { vaultPaths } from "../lib/paths.ts";
import { readActiveSession, ppidFlagPath } from "../lib/session.ts";
import { effectiveConfig, loadConfig } from "../lib/config.ts";

type HookInput = {
	readonly stop_hook_active?: unknown;
	readonly hook_event_name?: unknown;
};

async function main(): Promise<void> {
	if (isInternalCall()) {
		debug("stop: skipped (internal call)");
		process.exit(0);
	}
	const input = await readStdinJson<HookInput>();
	if (!input) process.exit(0);

	const vault = vaultPaths();
	const flagPath = ppidFlagPath(vault);
	const session = readActiveSession(vault, flagPath);
	if (!session) {
		debug("stop: no active session");
		process.exit(0);
	}

	const cfg = effectiveConfig(loadConfig(vault));

	// No JSON output — Stop's schema rejects `hookSpecificOutput`, and
	// any nudge to the agent at this point is too late anyway.
	void input.hook_event_name;

	// Spawn detached archive worker.
	if (existsSync(session.path)) {
		try {
			const here = dirname(fileURLToPath(import.meta.url));
			const worker = join(here, "..", "scripts", "dm-stop-worker.ts");
			const child = spawn(
				process.execPath,
				[
					"--experimental-strip-types",
					worker,
					session.id,
					session.projectSlug,
					session.path,
					cfg.archive_mode,
					String(process.ppid), // ← PPID so worker clears the right flag
				],
				{
					stdio: "ignore",
					detached: true,
					windowsHide: true,
				},
			);
			child.unref();
			debug(`stop: spawned archive worker for ${session.path}`);
		} catch (e) {
			debug("stop: worker spawn failed", e);
		}
	}
}

main().then(
	() => process.exit(0),
	(err) => {
		debug("stop: top-level error", err);
		process.exit(0);
	},
);
