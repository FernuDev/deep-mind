/**
 * vault-manifest.json — versioned metadata for the vault.
 *
 * Carries: schema version, frontmatter requirements per note type,
 * sensitive-path denylist, retention windows. Used by /dm-init,
 * the validator hook, and (in the future) by /dm-vault-upgrade.
 */

import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { VaultPaths } from "./paths.ts";

export const MANIFEST_VERSION = "1.1.0";

export type FrontmatterSpec = {
	readonly required: readonly string[];
};

export type VaultManifest = {
	template: "deep-mind";
	version: string;
	released: string;
	language: string;
	frontmatter: {
		global: readonly string[];
		session: FrontmatterSpec;
		decision: FrontmatterSpec;
		gotcha: FrontmatterSpec;
		pattern: FrontmatterSpec;
		project: FrontmatterSpec;
	};
	sensitive_denylist: readonly string[];
	retention: {
		session_logs: number;
		transcripts: number;
	};
	user_content_roots: readonly string[];
};

export const DEFAULT_MANIFEST: VaultManifest = {
	template: "deep-mind",
	version: MANIFEST_VERSION,
	released: new Date().toISOString().slice(0, 10),
	language: "es",
	frontmatter: {
		global: ["date", "type"],
		session: {
			required: ["date", "project", "duration_min", "compressed", "type"],
		},
		decision: { required: ["date", "project", "status", "type"] },
		gotcha: { required: ["date", "project", "severity", "type"] },
		pattern: { required: ["date", "scope", "type"] },
		project: { required: ["date", "slug", "type"] },
	},
	sensitive_denylist: [
		".env",
		".env.*",
		".netrc",
		"credentials",
		"credentials.*",
		"secret",
		"secrets",
		"secrets.*",
		"password",
		"passwords",
		"id_rsa",
		"id_dsa",
		"id_ecdsa",
		"id_ed25519",
		"authorized_keys",
		"known_hosts",
		"*.pem",
		"*.key",
		"*.p12",
		"*.pfx",
		"*.crt",
		"*.cer",
		"*.jks",
		"*.keystore",
		"*.asc",
		"*.gpg",
	],
	retention: {
		session_logs: 50,
		transcripts: 30,
	},
	user_content_roots: [
		"brain/*.md",
		"projects/*/sessions/active/*.md",
		"projects/*/sessions/archive/**/*.md",
		"projects/*/notes/**/*.md",
		"people/*.md",
		"org/*.md",
		"reference/**/*.md",
	],
};

export function loadManifest(vault: VaultPaths): VaultManifest {
	if (!existsSync(vault.manifestPath)) return DEFAULT_MANIFEST;
	try {
		const raw = readFileSync(vault.manifestPath, "utf-8");
		return JSON.parse(raw) as VaultManifest;
	} catch {
		return DEFAULT_MANIFEST;
	}
}

export function saveManifest(
	vault: VaultPaths,
	manifest: VaultManifest = DEFAULT_MANIFEST,
): void {
	mkdirSync(dirname(vault.manifestPath), { recursive: true });
	writeFileSync(
		vault.manifestPath,
		JSON.stringify(manifest, null, 2),
		"utf-8",
	);
}
