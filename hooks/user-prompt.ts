#!/usr/bin/env node
/**
 * UserPromptSubmit hook.
 *
 * Two responsibilities, both silent on failure:
 *   1. Append the user's prompt to the active session file with a
 *      timestamp marker. This is the raw "ink" we'll later compress.
 *   2. Run the multilingual classifier; if any signal matches, emit a
 *      `hookSpecificOutput` with routing hints for Claude.
 */

import { readStdinJson, writeHookOutput, debug } from "../lib/hook-io.ts";
import { isInternalCall } from "../lib/hook-guard.ts";
import { readActiveSession, appendToSession, ppidFlagPath } from "../lib/session.ts";
import { vaultPaths } from "../lib/paths.ts";
import { classify, buildAdditionalContext } from "../lib/classify.ts";
import { effectiveConfig, loadConfig } from "../lib/config.ts";

type HookInput = {
	readonly prompt?: unknown;
	readonly hook_event_name?: unknown;
};

async function main(): Promise<void> {
	if (isInternalCall()) {
		debug("user-prompt: skipped (internal call)");
		process.exit(0);
	}
	const input = await readStdinJson<HookInput>();
	if (!input) {
		process.exit(0);
	}

	const prompt = typeof input.prompt === "string" ? input.prompt : "";
	if (!prompt) {
		process.exit(0);
	}

	const vault = vaultPaths();
	const session = readActiveSession(vault, ppidFlagPath(vault));

	// 1. Append prompt to active session log.
	if (session) {
		const stamp = new Date().toISOString();
		const block = [
			"",
			`### Usuario · ${stamp}`,
			"",
			prompt.replace(/\r\n/g, "\n").trimEnd(),
			"",
		].join("\n");
		appendToSession(session.path, block);
	}

	// 2. Classify and emit hints.
	const cfg = effectiveConfig(loadConfig(vault));
	if (cfg.silent_classifier) {
		process.exit(0);
	}

	const hits = classify(prompt);
	if (hits.length === 0) {
		process.exit(0);
	}
	debug("user-prompt: matched", hits.map((h) => h.name).join(","));

	const eventName =
		typeof input.hook_event_name === "string"
			? input.hook_event_name
			: "UserPromptSubmit";

	writeHookOutput(eventName, buildAdditionalContext(hits));
}

main().then(
	() => process.exit(0),
	(err) => {
		debug("user-prompt: top-level error", err);
		process.exit(0);
	},
);
