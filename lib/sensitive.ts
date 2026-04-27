/**
 * Sensitive-path heuristics.
 *
 * The compressor sends file bytes to the Anthropic API — a third-party
 * boundary. We hard-refuse before reading anything that looks like it
 * holds credentials, keys, or PII.
 *
 * Adapted from caveman's `compress.py::is_sensitive_path` — same denylist
 * shape, same rationale.
 */

import { basename, sep } from "node:path";

const BASENAME_DENY = new RegExp(
	[
		"^\\.env(\\..+)?$",
		"^\\.netrc$",
		"^credentials(\\..+)?$",
		"^secrets?(\\..+)?$",
		"^passwords?(\\..+)?$",
		"^id_(rsa|dsa|ecdsa|ed25519)(\\.pub)?$",
		"^authorized_keys$",
		"^known_hosts$",
		".*\\.(pem|key|p12|pfx|crt|cer|jks|keystore|asc|gpg)$",
	].join("|"),
	"i",
);

const PATH_COMPONENTS_DENY: ReadonlySet<string> = new Set([
	".ssh",
	".aws",
	".gnupg",
	".kube",
	".docker",
]);

const NAME_TOKENS_DENY: readonly string[] = [
	"secret",
	"credential",
	"password",
	"passwd",
	"apikey",
	"accesskey",
	"token",
	"privatekey",
];

export function isSensitivePath(filepath: string): boolean {
	const name = basename(filepath);
	if (BASENAME_DENY.test(name)) return true;

	const partsLower = filepath
		.split(/[/\\]/)
		.map((p) => p.toLowerCase());
	for (const component of partsLower) {
		if (PATH_COMPONENTS_DENY.has(component)) return true;
	}

	// Normalize separators: `api-key`, `api_key`, `api.key` all match `apikey`.
	const lower = name.toLowerCase().replace(/[_\-\s.]/g, "");
	for (const tok of NAME_TOKENS_DENY) {
		if (lower.includes(tok)) return true;
	}
	return false;
}

export class SensitivePathError extends Error {
	readonly filepath: string;
	constructor(filepath: string) {
		super(
			`deep-mind: refusing to read ${filepath} — looks like a credential ` +
				`or key file. Compression sends content to the LLM API. ` +
				`Rename if this is a false positive.`,
		);
		this.filepath = filepath;
		this.name = "SensitivePathError";
	}
}

// Used purely so the symbol can be referenced for type imports without TS
// complaining about an unused export when path lib already exports `sep`.
void sep;
