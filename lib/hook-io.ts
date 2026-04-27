/**
 * Hook I/O helpers.
 *
 * - `readStdinJson()` — read full stdin, parse as JSON, return `null` on
 *   any failure (empty / malformed / oversized).
 * - `writeHookOutput()` — emit a `hookSpecificOutput` envelope on stdout
 *   so Claude Code injects `additionalContext` into the conversation.
 * - `debug()` — log to stderr only when `DEEP_MIND_DEBUG=1`. Hooks must
 *   never spam stderr in normal use; it pollutes the user's terminal.
 *
 * All hooks must call `process.exit(0)` at the end. Non-zero exit codes
 * can block the session in some hook contexts.
 */

const MAX_STDIN_BYTES = 1024 * 1024 * 8; // 8 MB hard cap

export async function readStdinJson<T = unknown>(): Promise<T | null> {
	if (process.stdin.isTTY) return null;
	try {
		const chunks: Buffer[] = [];
		let total = 0;
		for await (const chunk of process.stdin as unknown as AsyncIterable<Buffer>) {
			total += chunk.length;
			if (total > MAX_STDIN_BYTES) return null;
			chunks.push(chunk);
		}
		const raw = Buffer.concat(chunks).toString("utf-8").trim();
		if (!raw) return null;
		return JSON.parse(raw) as T;
	} catch {
		return null;
	}
}

export type HookOutput = {
	hookSpecificOutput: {
		hookEventName: string;
		additionalContext: string;
	};
};

export function buildHookOutput(
	eventName: string,
	additionalContext: string,
): HookOutput {
	return {
		hookSpecificOutput: {
			hookEventName: eventName,
			additionalContext,
		},
	};
}

export function writeHookOutput(
	eventName: string,
	additionalContext: string,
): void {
	if (!additionalContext) return;
	process.stdout.write(JSON.stringify(buildHookOutput(eventName, additionalContext)));
}

export function writeRawContext(context: string): void {
	if (!context) return;
	process.stdout.write(context);
	if (!context.endsWith("\n")) process.stdout.write("\n");
}

export function debug(...args: unknown[]): void {
	if (process.env["DEEP_MIND_DEBUG"] !== "1") return;
	const stamp = new Date().toISOString();
	process.stderr.write(`[deep-mind ${stamp}] ${args.map(String).join(" ")}\n`);
}
