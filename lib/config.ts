/**
 * Read/write deep-mind config.json.
 *
 * Config is created by the install wizard on first run. All fields are
 * optional and have safe defaults so a missing or corrupted config never
 * blocks a session.
 */

import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { vaultPaths, type VaultPaths } from "./paths.ts";

export type CompressionMode =
	| "wenyan-lite"
	| "wenyan-full"
	| "wenyan-ultra";

export type CompressionEngine = "cli" | "api" | "auto";

export type DeepMindConfig = {
	vault_path?: string;
	installed_at?: string;
	wizard_completed?: boolean;
	default_mode?: CompressionMode;
	archive_mode?: CompressionMode;
	engine?: CompressionEngine;
	model?: string;
	session_log_retention?: number;
	transcript_retention?: number;
	context_inject_max_tokens?: number;
	silent_classifier?: boolean;
};

export const DEFAULT_CONFIG: Required<
	Omit<DeepMindConfig, "vault_path" | "installed_at">
> = {
	wizard_completed: false,
	default_mode: "wenyan-full",
	archive_mode: "wenyan-full",
	engine: "auto",
	model: "claude-sonnet-4-6",
	session_log_retention: 50,
	transcript_retention: 30,
	context_inject_max_tokens: 2000,
	silent_classifier: false,
};

export function loadConfig(vault: VaultPaths = vaultPaths()): DeepMindConfig {
	if (!existsSync(vault.configPath)) return {};
	try {
		const raw = readFileSync(vault.configPath, "utf-8");
		const parsed = JSON.parse(raw) as DeepMindConfig;
		return parsed && typeof parsed === "object" ? parsed : {};
	} catch {
		return {};
	}
}

export function saveConfig(
	cfg: DeepMindConfig,
	vault: VaultPaths = vaultPaths(),
): void {
	mkdirSync(dirname(vault.configPath), { recursive: true });
	writeFileSync(vault.configPath, JSON.stringify(cfg, null, 2), "utf-8");
}

export function effectiveConfig(
	cfg: DeepMindConfig,
): Required<DeepMindConfig> {
	return {
		vault_path: cfg.vault_path ?? "",
		installed_at: cfg.installed_at ?? "",
		wizard_completed: cfg.wizard_completed ?? DEFAULT_CONFIG.wizard_completed,
		default_mode: cfg.default_mode ?? DEFAULT_CONFIG.default_mode,
		archive_mode: cfg.archive_mode ?? DEFAULT_CONFIG.archive_mode,
		engine: cfg.engine ?? DEFAULT_CONFIG.engine,
		model: cfg.model ?? DEFAULT_CONFIG.model,
		session_log_retention:
			cfg.session_log_retention ?? DEFAULT_CONFIG.session_log_retention,
		transcript_retention:
			cfg.transcript_retention ?? DEFAULT_CONFIG.transcript_retention,
		context_inject_max_tokens:
			cfg.context_inject_max_tokens ??
			DEFAULT_CONFIG.context_inject_max_tokens,
		silent_classifier:
			cfg.silent_classifier ?? DEFAULT_CONFIG.silent_classifier,
	};
}
