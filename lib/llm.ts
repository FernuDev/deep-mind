/**
 * LLM abstraction.
 *
 * Two backends, picked by config:
 *   - "cli"  : runs `claude --print` with the prompt on stdin.
 *   - "api"  : POSTs to https://api.anthropic.com/v1/messages with native fetch.
 *   - "auto" : api if ANTHROPIC_API_KEY is set, else cli.
 *
 * Both return the raw text output. We never expose the SDK so the plugin
 * stays dependency-free.
 */

import { spawn } from "node:child_process";
import type { CompressionEngine } from "./config.ts";
import { internalEnv } from "./hook-guard.ts";

const ANTHROPIC_API_URL = "https://api.anthropic.com/v1/messages";
const ANTHROPIC_API_VERSION = "2023-06-01";

export type LLMResult = {
	ok: boolean;
	text: string;
	error?: string;
	backend: "cli" | "api" | "none";
};

export type LLMOptions = {
	engine?: CompressionEngine;
	model?: string;
	maxTokens?: number;
	timeoutMs?: number;
};

function pickBackend(engine: CompressionEngine): "cli" | "api" {
	if (engine === "api") return "api";
	if (engine === "cli") return "cli";
	// auto: prefer api when key is present, fall back to cli.
	return process.env["ANTHROPIC_API_KEY"] ? "api" : "cli";
}

async function callApi(
	prompt: string,
	opts: Required<Pick<LLMOptions, "model" | "maxTokens" | "timeoutMs">>,
): Promise<LLMResult> {
	const apiKey = process.env["ANTHROPIC_API_KEY"];
	if (!apiKey) {
		return { ok: false, text: "", error: "ANTHROPIC_API_KEY not set", backend: "api" };
	}
	const ctrl = new AbortController();
	const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs);
	try {
		const res = await fetch(ANTHROPIC_API_URL, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				"x-api-key": apiKey,
				"anthropic-version": ANTHROPIC_API_VERSION,
			},
			body: JSON.stringify({
				model: opts.model,
				max_tokens: opts.maxTokens,
				messages: [{ role: "user", content: prompt }],
			}),
			signal: ctrl.signal,
		});
		if (!res.ok) {
			const errText = await res.text().catch(() => "");
			return {
				ok: false,
				text: "",
				error: `API ${res.status}: ${errText.slice(0, 500)}`,
				backend: "api",
			};
		}
		const data = (await res.json()) as {
			content?: Array<{ type: string; text?: string }>;
		};
		const text = (data.content ?? [])
			.filter((b) => b.type === "text" && typeof b.text === "string")
			.map((b) => b.text!)
			.join("");
		return { ok: true, text, backend: "api" };
	} catch (err) {
		const msg = err instanceof Error ? err.message : String(err);
		return { ok: false, text: "", error: msg, backend: "api" };
	} finally {
		clearTimeout(timer);
	}
}

function callCli(prompt: string, timeoutMs: number): Promise<LLMResult> {
	return new Promise((resolve) => {
		// Critical: pass DEEP_MIND_INTERNAL=1 so the child Claude Code
		// session does NOT re-trigger our hooks. Otherwise this call
		// recurses infinitely.
		const child = spawn("claude", ["--print"], {
			stdio: ["pipe", "pipe", "pipe"],
			windowsHide: true,
			env: internalEnv(),
		});
		let out = "";
		let err = "";
		const timer = setTimeout(() => {
			try {
				child.kill();
			} catch {
				/* noop */
			}
			resolve({
				ok: false,
				text: "",
				error: `cli timeout after ${timeoutMs}ms`,
				backend: "cli",
			});
		}, timeoutMs);

		child.on("error", (e) => {
			clearTimeout(timer);
			resolve({
				ok: false,
				text: "",
				error: `claude CLI not found: ${e.message}`,
				backend: "cli",
			});
		});
		child.stdout.on("data", (b: Buffer) => {
			out += b.toString("utf-8");
		});
		child.stderr.on("data", (b: Buffer) => {
			err += b.toString("utf-8");
		});
		child.on("close", (code) => {
			clearTimeout(timer);
			if (code !== 0) {
				resolve({
					ok: false,
					text: "",
					error: `claude CLI exit ${code}: ${err.slice(0, 500)}`,
					backend: "cli",
				});
				return;
			}
			resolve({ ok: true, text: out.trim(), backend: "cli" });
		});
		child.stdin.write(prompt);
		child.stdin.end();
	});
}

export async function callLLM(
	prompt: string,
	options: LLMOptions = {},
): Promise<LLMResult> {
	const engine = options.engine ?? "auto";
	const model = options.model ?? "claude-sonnet-4-6";
	const maxTokens = options.maxTokens ?? 8192;
	const timeoutMs = options.timeoutMs ?? 120_000;

	const backend = pickBackend(engine);
	if (backend === "api") {
		const r = await callApi(prompt, { model, maxTokens, timeoutMs });
		if (r.ok) return r;
		// If API fails and engine is auto, try CLI as fallback.
		if (engine === "auto") return callCli(prompt, timeoutMs);
		return r;
	}
	return callCli(prompt, timeoutMs);
}

/**
 * Strip a wrapping ```markdown ... ``` fence the LLM may have added.
 * Inner code blocks from the original content stay intact.
 */
const OUTER_FENCE = /^\s*(`{3,}|~{3,})[^\n]*\n([\s\S]*)\n\1\s*$/;

export function stripWrapperFence(text: string): string {
	const m = text.match(OUTER_FENCE);
	if (m && m[2]) return m[2];
	return text;
}
