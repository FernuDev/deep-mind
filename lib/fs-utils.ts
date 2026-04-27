/**
 * Small filesystem helpers used across hooks.
 */

import {
	readdirSync,
	statSync,
	mkdirSync,
	existsSync,
	unlinkSync,
	readFileSync,
	writeFileSync,
	type Dirent,
} from "node:fs";
import { join, dirname } from "node:path";

export function ensureDir(p: string): void {
	mkdirSync(p, { recursive: true });
}

export function listMd(dir: string): string[] {
	if (!existsSync(dir)) return [];
	let entries: Dirent[] = [];
	try {
		entries = readdirSync(dir, { withFileTypes: true });
	} catch {
		return [];
	}
	return entries
		.filter((e) => e.isFile() && e.name.endsWith(".md"))
		.map((e) => e.name)
		.sort();
}

export function listMdRecursive(dir: string, maxDepth = 6): string[] {
	const results: string[] = [];
	function walk(current: string, depth: number): void {
		if (depth > maxDepth) return;
		let entries: Dirent[] = [];
		try {
			entries = readdirSync(current, { withFileTypes: true });
		} catch {
			return;
		}
		for (const e of entries) {
			const full = join(current, e.name);
			if (e.isDirectory()) walk(full, depth + 1);
			else if (e.isFile() && e.name.endsWith(".md")) results.push(full);
		}
	}
	if (existsSync(dir)) walk(dir, 0);
	return results.sort();
}

export type FileEntry = { name: string; mtime: number };

export function listByMtime(dir: string, predicate: (name: string) => boolean): FileEntry[] {
	if (!existsSync(dir)) return [];
	try {
		return readdirSync(dir)
			.filter(predicate)
			.map((name) => {
				try {
					return { name, mtime: statSync(join(dir, name)).mtimeMs };
				} catch {
					return { name, mtime: 0 };
				}
			})
			.sort((a, b) => b.mtime - a.mtime);
	} catch {
		return [];
	}
}

export function pruneByCount(dir: string, predicate: (n: string) => boolean, retain: number): number {
	const ordered = listByMtime(dir, predicate);
	let removed = 0;
	for (const { name } of ordered.slice(retain)) {
		try {
			unlinkSync(join(dir, name));
			removed++;
		} catch {
			/* best effort */
		}
	}
	return removed;
}

export function readTextSafe(p: string): string | null {
	try {
		return readFileSync(p, "utf-8");
	} catch {
		return null;
	}
}

export function writeTextAtomic(p: string, content: string): boolean {
	try {
		ensureDir(dirname(p));
		writeFileSync(p, content, "utf-8");
		return true;
	} catch {
		return false;
	}
}

export function take(text: string, lines: number): string {
	const arr = text.split(/\r?\n/);
	if (arr.length <= lines) return text;
	return arr.slice(0, lines).join("\n") + "\n...";
}
