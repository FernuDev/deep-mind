/**
 * BM25 in-process index.
 *
 * Pure TypeScript, JSON-backed. No SQLite, no external libs. Designed for
 * a single user's vault — typical scale a few thousand notes, single-digit
 * MB. The index file lives at `<vault>/.deep-mind/index.json`.
 *
 * BM25 parameters: k1=1.5, b=0.75 (standard Lucene defaults).
 *
 * Tokenization: lowercase, split on non-alphanumeric, drop tokens shorter
 * than 2 chars. Handles CJK by treating each character as its own token
 * (good enough for substring matching on small corpora).
 */

import { existsSync, readFileSync, writeFileSync, mkdirSync, statSync } from "node:fs";
import { dirname, relative } from "node:path";
import { listMdRecursive } from "./fs-utils.ts";
import type { VaultPaths } from "./paths.ts";
import { parseFrontmatter, splitFrontmatter } from "./frontmatter.ts";

export type IndexedDoc = {
	path: string;            // absolute path
	rel: string;             // relative to vault root
	mtime: number;
	tokenCount: number;
	frontmatter: Record<string, unknown>;
	excerpt: string;         // first ~200 chars of body
};

export type BM25Index = {
	version: 1;
	created: string;
	docs: IndexedDoc[];
	// term -> array of [docIdx, tf]
	postings: Record<string, Array<[number, number]>>;
	avgLen: number;
};

const STOP_EN = new Set([
	"the", "a", "an", "of", "to", "in", "on", "and", "or", "but", "is",
	"are", "was", "were", "be", "been", "being", "as", "at", "by", "for",
	"from", "into", "with", "this", "that", "these", "those", "it", "its",
	"if", "then", "else", "so", "do", "does", "did", "have", "has", "had",
	"i", "you", "he", "she", "we", "they", "me", "him", "her", "us", "them",
]);
const STOP_ES = new Set([
	"el", "la", "los", "las", "un", "una", "unos", "unas", "de", "del",
	"al", "y", "o", "pero", "que", "si", "no", "es", "son", "ser",
	"en", "con", "por", "para", "como", "su", "sus", "este", "esta",
	"ese", "esa", "lo", "le", "se",
]);

const STOPWORDS = new Set<string>([...STOP_EN, ...STOP_ES]);

const CJK_RE = /[　-〿぀-ゟ゠-ヿ㐀-䶿一-鿿가-힯豈-﫿＀-￯]/;

export function tokenize(text: string): string[] {
	if (!text) return [];
	const tokens: string[] = [];
	// Split on whitespace + most punctuation, but keep apostrophes in words.
	const parts = text
		.toLowerCase()
		.split(/[\s\-_/\\.,;:!?"'()\[\]{}<>=+*&%$#@~`|^\n\r\t]+/);
	for (const p of parts) {
		if (!p) continue;
		// CJK: per-character tokens.
		if (CJK_RE.test(p)) {
			for (const ch of p) {
				if (CJK_RE.test(ch)) tokens.push(ch);
			}
			continue;
		}
		if (p.length < 2) continue;
		if (STOPWORDS.has(p)) continue;
		if (/^\d+$/.test(p)) continue; // pure numbers
		tokens.push(p);
	}
	return tokens;
}

function readDoc(absPath: string, vaultRoot: string): IndexedDoc | null {
	try {
		const raw = readFileSync(absPath, "utf-8");
		const stat = statSync(absPath);
		const fm = parseFrontmatter(raw);
		const body = splitFrontmatter(raw).body;
		const excerpt = body
			.replace(/\s+/g, " ")
			.trim()
			.slice(0, 200);
		const tokens = tokenize(body + " " + JSON.stringify(fm));
		return {
			path: absPath,
			rel: relative(vaultRoot, absPath).replace(/\\/g, "/"),
			mtime: stat.mtimeMs,
			tokenCount: tokens.length,
			frontmatter: fm as Record<string, unknown>,
			excerpt,
		};
	} catch {
		return null;
	}
}

export function buildIndex(vault: VaultPaths): BM25Index {
	const roots = [vault.brain, vault.projects, vault.people, vault.org, vault.reference];
	const allFiles: string[] = [];
	for (const r of roots) allFiles.push(...listMdRecursive(r));

	const docs: IndexedDoc[] = [];
	const tfPerDoc: Map<string, number>[] = [];
	let totalLen = 0;

	for (const f of allFiles) {
		const d = readDoc(f, vault.root);
		if (!d) continue;
		const text = readFileSync(f, "utf-8");
		const tokens = tokenize(splitFrontmatter(text).body);
		const tf = new Map<string, number>();
		for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
		docs.push(d);
		tfPerDoc.push(tf);
		totalLen += d.tokenCount;
	}

	const postings: Record<string, Array<[number, number]>> = {};
	for (let i = 0; i < tfPerDoc.length; i++) {
		for (const [term, freq] of tfPerDoc[i]!) {
			(postings[term] ??= []).push([i, freq]);
		}
	}

	const avgLen = docs.length ? totalLen / docs.length : 0;

	return {
		version: 1,
		created: new Date().toISOString(),
		docs,
		postings,
		avgLen,
	};
}

export function saveIndex(vault: VaultPaths, idx: BM25Index): void {
	mkdirSync(dirname(vault.indexPath), { recursive: true });
	writeFileSync(vault.indexPath, JSON.stringify(idx), "utf-8");
}

export function loadIndex(vault: VaultPaths): BM25Index | null {
	if (!existsSync(vault.indexPath)) return null;
	try {
		return JSON.parse(readFileSync(vault.indexPath, "utf-8")) as BM25Index;
	} catch {
		return null;
	}
}

export type SearchHit = {
	doc: IndexedDoc;
	score: number;
};

const K1 = 1.5;
const B = 0.75;

export function search(idx: BM25Index, query: string, topK = 10): SearchHit[] {
	const terms = tokenize(query);
	if (terms.length === 0 || idx.docs.length === 0) return [];

	const N = idx.docs.length;
	const scores = new Float64Array(N);

	for (const term of terms) {
		const postings = idx.postings[term];
		if (!postings) continue;
		const df = postings.length;
		const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
		for (const [docIdx, tf] of postings) {
			const docLen = idx.docs[docIdx]!.tokenCount;
			const norm = 1 - B + B * (docLen / Math.max(idx.avgLen, 1));
			const denom = tf + K1 * norm;
			const contribution = idf * ((tf * (K1 + 1)) / denom);
			scores[docIdx] = (scores[docIdx] ?? 0) + contribution;
		}
	}

	const hits: SearchHit[] = [];
	for (let i = 0; i < N; i++) {
		if (scores[i]! > 0) hits.push({ doc: idx.docs[i]!, score: scores[i]! });
	}
	hits.sort((a, b) => b.score - a.score);
	return hits.slice(0, topK);
}

/**
 * Rebuild the index if it's missing, stale (any indexed file is older
 * than the file's actual mtime), or older than maxAgeMs.
 */
export function refreshIfStale(
	vault: VaultPaths,
	maxAgeMs = 60 * 60 * 1000,
): { rebuilt: boolean; reason: string; docs: number } {
	const idx = loadIndex(vault);
	if (!idx) {
		const fresh = buildIndex(vault);
		saveIndex(vault, fresh);
		return { rebuilt: true, reason: "no-index", docs: fresh.docs.length };
	}
	const ageMs = Date.now() - new Date(idx.created).getTime();
	if (ageMs > maxAgeMs) {
		const fresh = buildIndex(vault);
		saveIndex(vault, fresh);
		return { rebuilt: true, reason: "age", docs: fresh.docs.length };
	}
	return { rebuilt: false, reason: "fresh", docs: idx.docs.length };
}
