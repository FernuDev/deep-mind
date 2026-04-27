#!/usr/bin/env node
/**
 * Background index refresh worker.
 *
 * Spawned detached by SessionStart and (debounced) by PostToolUse via
 * the index-dirty sentinel. Rebuilds the BM25 index if it's stale or
 * if the sentinel is newer than the index.
 */

import { existsSync, readFileSync, statSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { vaultPaths } from "../lib/paths.ts";
import { buildIndex, saveIndex, loadIndex } from "../lib/bm25.ts";
import { debug } from "../lib/hook-io.ts";

function main(): void {
	const vault = vaultPaths();
	const sentinel = join(vault.meta, ".index-dirty");

	const idx = loadIndex(vault);
	const sentinelExists = existsSync(sentinel);
	const indexStat = (() => {
		try {
			return statSync(vault.indexPath);
		} catch {
			return null;
		}
	})();
	const sentinelStat = sentinelExists
		? (() => {
				try {
					return statSync(sentinel);
				} catch {
					return null;
				}
			})()
		: null;

	let shouldRebuild = false;
	if (!idx) shouldRebuild = true;
	else if (sentinelStat && (!indexStat || sentinelStat.mtimeMs > indexStat.mtimeMs)) {
		shouldRebuild = true;
	} else {
		// Always refresh if older than 1h (cheap insurance).
		const ageMs = Date.now() - new Date(idx.created).getTime();
		if (ageMs > 60 * 60 * 1000) shouldRebuild = true;
	}

	if (!shouldRebuild) {
		debug("refresh-index: skipping (fresh)");
		return;
	}

	const fresh = buildIndex(vault);
	saveIndex(vault, fresh);
	debug(`refresh-index: rebuilt (${fresh.docs.length} docs)`);

	if (sentinelExists) {
		try {
			unlinkSync(sentinel);
		} catch {
			/* noop */
		}
	}
	void readFileSync;
}

try {
	main();
	process.exit(0);
} catch (e) {
	debug("refresh-index: error", e);
	process.exit(0);
}
