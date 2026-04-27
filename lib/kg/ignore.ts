/** Minimal .gitignore-style pattern matcher for file detection. */

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

type IgnorePattern = {
	pattern: string;
	negate: boolean;
	dirOnly: boolean;
	re: RegExp;
};

function escapeRegex(s: string): string {
	return s.replace(/[.+^${}()|[\]\\]/g, "\\$&");
}

function patternToRegex(pat: string): RegExp {
	let p = pat;
	const dirOnly = p.endsWith("/");
	if (dirOnly) p = p.slice(0, -1);

	// Convert glob to regex
	let re = "";
	for (let i = 0; i < p.length; i++) {
		const c = p[i]!;
		if (c === "*") {
			if (p[i + 1] === "*") {
				re += ".*";
				i++;
			} else {
				re += "[^/]*";
			}
		} else if (c === "?") {
			re += "[^/]";
		} else {
			re += escapeRegex(c);
		}
	}

	// If pattern has no slash (except trailing), match anywhere in path
	const hasSlash = p.includes("/");
	if (!hasSlash) {
		re = `(^|/)${re}($|/)`;
	} else {
		// Anchored from root of the search tree
		re = `^${re}($|/)`;
	}

	return new RegExp(re);
}

function parseLine(line: string): IgnorePattern | null {
	const trimmed = line.trimEnd();
	if (!trimmed || trimmed.startsWith("#")) return null;
	const negate = trimmed.startsWith("!");
	const pattern = negate ? trimmed.slice(1) : trimmed;
	const dirOnly = pattern.endsWith("/");
	try {
		return { pattern, negate, dirOnly, re: patternToRegex(pattern) };
	} catch {
		return null;
	}
}

export class GitIgnore {
	private readonly patterns: IgnorePattern[];

	constructor(patterns: IgnorePattern[]) {
		this.patterns = patterns;
	}

	static load(projectRoot: string): GitIgnore {
		const gi = join(projectRoot, ".gitignore");
		if (!existsSync(gi)) return new GitIgnore([]);
		try {
			const lines = readFileSync(gi, "utf-8").split("\n");
			return new GitIgnore(lines.flatMap((l) => {
				const p = parseLine(l);
				return p ? [p] : [];
			}));
		} catch {
			return new GitIgnore([]);
		}
	}

	/** Returns true if the given relative path should be ignored. */
	ignores(relPath: string, isDir = false): boolean {
		let ignored = false;
		const normalized = relPath.replace(/\\/g, "/");
		for (const p of this.patterns) {
			if (p.dirOnly && !isDir) continue;
			if (p.re.test(normalized)) {
				ignored = !p.negate;
			}
		}
		return ignored;
	}
}
