/**
 * Minimal YAML frontmatter parser/serializer.
 *
 * Handles the flat `key: value` and `key: [a, b, c]` cases that the vault
 * actually uses — no anchors, no nested maps, no multi-line strings.
 * Stays in pure TypeScript so the plugin keeps zero deps.
 */

const FENCE = "---";

export type Frontmatter = Record<string, string | number | boolean | string[]>;

export function hasFrontmatter(text: string): boolean {
	const lines = text.split(/\r?\n/);
	if (lines.length < 2) return false;
	if (lines[0]?.trim() !== FENCE) return false;
	for (let i = 1; i < lines.length; i++) {
		if (lines[i]?.trim() === FENCE) return true;
	}
	return false;
}

export function splitFrontmatter(text: string): {
	frontmatter: string;
	body: string;
} {
	if (!hasFrontmatter(text)) return { frontmatter: "", body: text };
	const lines = text.split(/\r?\n/);
	let end = -1;
	for (let i = 1; i < lines.length; i++) {
		if (lines[i]?.trim() === FENCE) {
			end = i;
			break;
		}
	}
	if (end < 0) return { frontmatter: "", body: text };
	const frontmatter = lines.slice(1, end).join("\n");
	const body = lines.slice(end + 1).join("\n");
	return { frontmatter, body };
}

function parseValue(raw: string): string | number | boolean | string[] {
	const v = raw.trim();
	if (v === "") return "";
	if (v === "true") return true;
	if (v === "false") return false;
	if (v.startsWith("[") && v.endsWith("]")) {
		const inner = v.slice(1, -1).trim();
		if (!inner) return [];
		return inner
			.split(",")
			.map((s) => s.trim().replace(/^['"]|['"]$/g, ""));
	}
	if (
		(v.startsWith('"') && v.endsWith('"')) ||
		(v.startsWith("'") && v.endsWith("'"))
	) {
		return v.slice(1, -1);
	}
	if (/^-?\d+$/.test(v)) return parseInt(v, 10);
	if (/^-?\d*\.\d+$/.test(v)) return parseFloat(v);
	return v;
}

export function parseFrontmatter(text: string): Frontmatter {
	const { frontmatter } = splitFrontmatter(text);
	if (!frontmatter) return {};
	const out: Frontmatter = {};
	for (const rawLine of frontmatter.split(/\r?\n/)) {
		const line = rawLine.replace(/^\s+/, "");
		if (!line || line.startsWith("#")) continue;
		const idx = line.indexOf(":");
		if (idx < 0) continue;
		const key = line.slice(0, idx).trim();
		const value = line.slice(idx + 1);
		if (!key) continue;
		out[key] = parseValue(value);
	}
	return out;
}

function serializeValue(v: string | number | boolean | string[]): string {
	if (Array.isArray(v)) {
		return "[" + v.map((s) => String(s)).join(", ") + "]";
	}
	if (typeof v === "string") {
		// Quote if contains characters that would confuse the parser.
		if (/[:#\n]/.test(v)) return JSON.stringify(v);
		return v;
	}
	return String(v);
}

export function serializeFrontmatter(fm: Frontmatter): string {
	const lines: string[] = [FENCE];
	for (const [k, v] of Object.entries(fm)) {
		lines.push(`${k}: ${serializeValue(v)}`);
	}
	lines.push(FENCE);
	return lines.join("\n");
}

export function withFrontmatter(fm: Frontmatter, body: string): string {
	return serializeFrontmatter(fm) + "\n" + body;
}

export function validateRequired(
	fm: Frontmatter,
	required: readonly string[],
): { valid: boolean; missing: string[] } {
	const missing: string[] = [];
	for (const key of required) {
		const v = fm[key];
		if (v === undefined || v === null || v === "") missing.push(key);
	}
	return { valid: missing.length === 0, missing };
}
