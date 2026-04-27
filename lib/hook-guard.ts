/**
 * Recursion guard.
 *
 * deep-mind's compressor calls `claude --print` (CLI fallback) when no
 * `ANTHROPIC_API_KEY` is set. That child Claude Code session also loads
 * the deep-mind plugin, which would dispatch its own SessionStart /
 * UserPromptSubmit / Stop hooks → which would spawn another compressor
 * → which would call `claude --print` again. Infinite loop.
 *
 * Every spawn of an LLM child sets `DEEP_MIND_INTERNAL=1`. Every hook
 * checks this flag first and exits silently if it's set. The CLI for
 * slash commands (`/dm-*`) does NOT check it — those are user-initiated
 * inside the child, and we want them functional.
 */

export const INTERNAL_ENV_VAR = "DEEP_MIND_INTERNAL";

export function isInternalCall(): boolean {
	return process.env[INTERNAL_ENV_VAR] === "1";
}

/**
 * Add `DEEP_MIND_INTERNAL=1` to a child process env without mutating
 * `process.env` of the caller.
 */
export function internalEnv(
	base: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
	return { ...base, [INTERNAL_ENV_VAR]: "1" };
}
