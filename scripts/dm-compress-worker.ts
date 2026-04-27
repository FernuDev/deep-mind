#!/usr/bin/env node
/**
 * Background compression worker.
 *
 * Spawned detached by the PreCompact hook. Takes:
 *   argv[2] = file path to compress
 *   argv[3] = compression mode (wenyan-lite | wenyan-full | wenyan-ultra)
 *
 * Always exits 0 — no point exiting nonzero, nobody is reading.
 */

import { compressFile } from "../lib/compress.ts";
import { loadConfig, effectiveConfig, type CompressionMode } from "../lib/config.ts";
import { vaultPaths } from "../lib/paths.ts";
import { debug } from "../lib/hook-io.ts";

async function main(): Promise<void> {
	const filepath = process.argv[2];
	const mode = (process.argv[3] as CompressionMode) || "wenyan-lite";

	if (!filepath) {
		debug("compress-worker: no filepath");
		process.exit(0);
	}

	const cfg = effectiveConfig(loadConfig(vaultPaths()));

	const result = await compressFile(filepath, {
		mode,
		engine: cfg.engine,
		model: cfg.model,
		timeoutMs: 120_000,
	});

	if (result.ok) {
		debug(
			`compress-worker: ok ${filepath} — ${result.savedPercent}% saved (${result.attempts} attempts)`,
		);
	} else {
		debug(`compress-worker: failed ${filepath} — ${result.reason}`);
	}
}

main().then(
	() => process.exit(0),
	(err) => {
		debug("compress-worker: top-level error", err);
		process.exit(0);
	},
);
