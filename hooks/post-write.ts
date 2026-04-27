#!/usr/bin/env node
/**
 * PostToolUse hook (matcher: Write|Edit).
 *
 * Two jobs:
 *   1. If the written file is inside the vault: validate frontmatter
 *      against the manifest schema; if fields are missing, hint Claude
 *      to add them (so notes stay queryable).
 *   2. If the written file is inside the active project: append a
 *      `[wrote: <path>]` breadcrumb to the active session log.
 *
 * Also schedules a debounced index refresh sentinel — we don't actually
 * spawn a refresher here (that runs on SessionStart), we just touch a
 * sentinel file the next refresh will read.
 */

import { existsSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { join, dirname, sep } from "node:path";
import { readStdinJson, writeHookOutput, debug } from "../lib/hook-io.ts";
import { isInternalCall } from "../lib/hook-guard.ts";
import { vaultPaths, isInside } from "../lib/paths.ts";
import { readActiveSession, appendToSession, ppidFlagPath } from "../lib/session.ts";
import { loadManifest, type FrontmatterSpec } from "../lib/manifest.ts";
import {
	parseFrontmatter,
	hasFrontmatter,
	validateRequired,
} from "../lib/frontmatter.ts";
import { readTextSafe } from "../lib/fs-utils.ts";

type HookInput = {
	readonly tool_name?: unknown;
	readonly tool_input?: { file_path?: unknown };
	readonly tool_response?: unknown;
	readonly hook_event_name?: unknown;
};

function inferNoteType(filepath: string): string {
	if (filepath.includes(`${sep}sessions${sep}`)) return "session";
	if (filepath.includes(`${sep}decisions${sep}`)) return "decision";
	if (filepath.includes(`${sep}gotchas${sep}`)) return "gotcha";
	if (filepath.includes(`${sep}patterns${sep}`)) return "pattern";
	if (filepath.includes(`${sep}brain${sep}`)) return "brain";
	return "global";
}

async function main(): Promise<void> {
	if (isInternalCall()) {
		debug("post-write: skipped (internal call)");
		process.exit(0);
	}
	const input = await readStdinJson<HookInput>();
	if (!input) {
		debug("post-write: null input");
		process.exit(0);
	}

	const filepath =
		typeof input.tool_input?.file_path === "string"
			? input.tool_input.file_path
			: "";
	debug(`post-write: filepath="${filepath}" exists=${filepath ? existsSync(filepath) : "n/a"}`);
	if (!filepath || !existsSync(filepath)) process.exit(0);

	const vault = vaultPaths();
	const session = readActiveSession(vault, ppidFlagPath(vault));

	const insideVault = isInside(vault.root, filepath);
	const insideProject =
		session !== null &&
		isInside(dirname(session.path), filepath);

	// Project-side breadcrumb — only for files outside the vault but in
	// the project (typical: Claude wrote source code).
	if (session && !insideVault) {
		const stamp = new Date().toISOString();
		appendToSession(session.path, `\n_${stamp}: \`Write/Edit\` → \`${filepath}\`_\n`);
	}

	if (!insideVault) {
		// Touch index sentinel so a future refresh knows nothing changed
		// inside the vault.
		void insideProject;
		process.exit(0);
	}

	// Vault-side: validate frontmatter, refresh sentinel.
	const text = readTextSafe(filepath) ?? "";
	if (!filepath.endsWith(".md")) {
		// Non-markdown writes inside vault are rare; just touch sentinel.
		touchIndexSentinel(vault);
		process.exit(0);
	}

	const manifest = loadManifest(vault);
	const noteType = inferNoteType(filepath);
	const requiredGlobal = manifest.frontmatter.global;
	const { global: _global, ...typeSpecs } = manifest.frontmatter;
	const typeSpec = (typeSpecs as Record<string, FrontmatterSpec>)[noteType];
	const requiredType = typeSpec?.required ?? [];

	const hints: string[] = [];

	if (!hasFrontmatter(text)) {
		const allRequired = Array.from(new Set([...requiredGlobal, ...requiredType]));
		hints.push(
			`El archivo \`${filepath}\` no tiene frontmatter YAML. Añade al menos: ${allRequired.map((k) => `\`${k}\``).join(", ")}.`,
		);
	} else {
		const fm = parseFrontmatter(text);
		const checks = [
			validateRequired(fm, requiredGlobal),
			validateRequired(fm, requiredType),
		];
		const allMissing = Array.from(
			new Set(checks.flatMap((c) => c.missing)),
		);
		if (allMissing.length > 0) {
			hints.push(
				`Frontmatter incompleto en \`${filepath}\`. Faltan: ${allMissing
					.map((k) => `\`${k}\``)
					.join(", ")}.`,
			);
		}
	}

	touchIndexSentinel(vault);

	if (hints.length === 0) process.exit(0);

	const eventName =
		typeof input.hook_event_name === "string"
			? input.hook_event_name
			: "PostToolUse";

	writeHookOutput(
		eventName,
		[
			"**deep-mind: validación de notas**",
			"",
			...hints.map((h) => `- ${h}`),
		].join("\n"),
	);
}

function touchIndexSentinel(vault: ReturnType<typeof vaultPaths>): void {
	const sentinel = join(vault.meta, ".index-dirty");
	try {
		if (!existsSync(sentinel)) {
			writeFileSync(sentinel, String(Date.now()), "utf-8");
		} else {
			utimesSync(sentinel, new Date(), new Date());
		}
	} catch (e) {
		debug("post-write: sentinel touch failed", e);
	}
	void statSync;
}

main().then(
	() => process.exit(0),
	(err) => {
		debug("post-write: top-level error", err);
		process.exit(0);
	},
);
