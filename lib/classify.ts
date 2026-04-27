/**
 * Classifier for user prompts.
 *
 * Approach: Latin-letter lookarounds for word boundaries (works with mixed
 * Latin/CJK text where \b misbehaves on CJK), case-insensitive. CJK
 * patterns match as literal substrings.
 */

import { SIGNALS, type Signal } from "./signals.ts";

const HAS_CJK = /[　-〿぀-ゟ゠-ヿ㐀-䶿一-鿿가-힯豈-﫿＀-￯]/;

function hasCjk(s: string): boolean {
	return HAS_CJK.test(s);
}

function escapeRegex(s: string): string {
	return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildPatternRegex(pattern: string): RegExp {
	if (hasCjk(pattern)) {
		// Literal substring match for CJK (no word boundaries).
		return new RegExp(escapeRegex(pattern), "i");
	}
	// Latin: surround with non-letter lookarounds so "decision" doesn't
	// match inside "predecisional", but does match in "the decision is".
	return new RegExp(
		`(^|[^a-zA-Z])${escapeRegex(pattern)}(?=[^a-zA-Z]|$)`,
		"i",
	);
}

const REGEX_CACHE = new WeakMap<Signal, RegExp[]>();

function regexesFor(signal: Signal): RegExp[] {
	let cached = REGEX_CACHE.get(signal);
	if (!cached) {
		cached = signal.patterns.map(buildPatternRegex);
		REGEX_CACHE.set(signal, cached);
	}
	return cached;
}

export type ClassificationHit = {
	name: string;
	hint: string;
	matched: string;
};

export function classify(prompt: string): ClassificationHit[] {
	if (!prompt || typeof prompt !== "string") return [];
	const hits: ClassificationHit[] = [];
	for (const signal of SIGNALS) {
		const regs = regexesFor(signal);
		for (let i = 0; i < regs.length; i++) {
			if (regs[i]!.test(prompt)) {
				hits.push({
					name: signal.name,
					hint: signal.hint,
					matched: signal.patterns[i]!,
				});
				break; // one match per signal is enough
			}
		}
	}
	return hits;
}

export function buildAdditionalContext(hits: ClassificationHit[]): string {
	if (hits.length === 0) return "";
	const lines = ["**deep-mind: clasificación del prompt**", ""];
	for (const h of hits) {
		lines.push(`- ${h.hint}`);
	}
	lines.push("");
	lines.push(
		"Recordatorio: usa templates de `templates/`, añade [[wikilinks]] y respeta `CLAUDE.md`.",
	);
	return lines.join("\n");
}
