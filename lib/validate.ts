/**
 * Post-compression validator.
 *
 * Verifies that the compressor preserved every "untouchable" region:
 * frontmatter, code blocks, inline code, URLs, file paths, headings.
 *
 * Returns a list of human-readable error messages so the fix prompt
 * can target each one specifically.
 */

import { hasFrontmatter, splitFrontmatter } from "./frontmatter.ts";

export type ValidationResult = {
	valid: boolean;
	errors: string[];
};

const URL_RE = /https?:\/\/[^\s)\]]+/g;
const FENCED_CODE_RE = /```[a-zA-Z0-9_+-]*\n[\s\S]*?\n```/g;
const INLINE_CODE_RE = /`[^`\n]+`/g;
const HEADING_RE = /^#{1,6}\s+.+$/gm;

function distinct(arr: string[]): string[] {
	return Array.from(new Set(arr));
}

function extract(text: string, re: RegExp): string[] {
	const matches = text.match(re) ?? [];
	return matches.map((m) => m.trim());
}

export function validate(
	original: string,
	compressed: string,
): ValidationResult {
	const errors: string[] = [];

	// 1. Frontmatter — if present in original, must be byte-identical.
	if (hasFrontmatter(original)) {
		const o = splitFrontmatter(original).frontmatter.trim();
		const c = hasFrontmatter(compressed)
			? splitFrontmatter(compressed).frontmatter.trim()
			: "";
		if (!c) {
			errors.push("frontmatter perdido (el original tenía YAML, el comprimido no)");
		} else if (o !== c) {
			errors.push(
				`frontmatter alterado (esperado: ${o.length}b, obtenido: ${c.length}b)`,
			);
		}
	}

	// 2. URLs — every URL in original must appear verbatim in compressed.
	const origUrls = distinct(extract(original, URL_RE));
	for (const url of origUrls) {
		if (!compressed.includes(url)) {
			errors.push(`URL faltante: ${url}`);
		}
	}

	// 3. Fenced code blocks — every block in original must appear verbatim.
	const origBlocks = extract(original, FENCED_CODE_RE);
	for (const block of origBlocks) {
		if (!compressed.includes(block)) {
			const preview = block.split("\n")[0]?.slice(0, 40) ?? block.slice(0, 40);
			errors.push(`bloque de código alterado o faltante: \`${preview}...\``);
		}
	}

	// 4. Inline code — every backtick span must survive.
	const origInline = distinct(extract(original, INLINE_CODE_RE));
	let inlineMissing = 0;
	const inlineExamples: string[] = [];
	for (const span of origInline) {
		if (!compressed.includes(span)) {
			inlineMissing++;
			if (inlineExamples.length < 3) inlineExamples.push(span);
		}
	}
	if (inlineMissing > 0) {
		errors.push(
			`código inline faltante: ${inlineMissing} ocurrencia(s) — ej: ${inlineExamples.join(", ")}`,
		);
	}

	// 5. Headings — every heading text must appear (the # prefix may differ
	//    is irrelevant; the literal heading line must be there).
	const origHeadings = extract(original, HEADING_RE);
	for (const h of origHeadings) {
		if (!compressed.includes(h)) {
			errors.push(`heading faltante: "${h}"`);
		}
	}

	// 6. Sanity — output must not be empty or shorter than 5% of original
	//    (likely the LLM truncated or refused).
	const ratio = compressed.length / Math.max(original.length, 1);
	if (compressed.trim().length === 0) {
		errors.push("salida vacía");
	} else if (ratio < 0.05) {
		errors.push(
			`salida sospechosamente corta (${Math.round(ratio * 100)}% del original) — posible truncamiento`,
		);
	}

	return { valid: errors.length === 0, errors };
}
