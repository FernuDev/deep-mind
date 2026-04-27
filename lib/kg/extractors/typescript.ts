/** TypeScript / JavaScript / ESM extractor. */

import { dirname, join, extname } from "node:path";
import { existsSync } from "node:fs";
import type { KgNode, KgEdge } from "../schema.ts";

const LANG = "typescript";

// Symbol patterns (multiline, each captures: (prefix, name))
const PATTERNS: [RegExp, KgNode["kind"]][] = [
	[/^export\s+(?:async\s+)?function\s+(\w+)/gm,     "function"],
	[/^export\s+(?:abstract\s+)?class\s+(\w+)/gm,     "class"],
	[/^export\s+(?:type|interface)\s+(\w+)/gm,         "type"],
	[/^export\s+const\s+(\w+)\s*=\s*(?:async\s*)?\(/gm, "function"],
	[/^export\s+default\s+(?:async\s+)?function\s*(\w+)/gm, "function"],
	[/^export\s+const\s+(\w+)\s*=/gm,                 "const"],
	// Non-exported top-level declarations (lower priority)
	[/^(?:async\s+)?function\s+(\w+)\s*\(/gm,         "function"],
	[/^class\s+(\w+)/gm,                               "class"],
];

const IMPORT_RE = /(?:import\s+(?:[\s\S]*?)\s+from\s+['"]([^'"]+)['"]|require\s*\(\s*['"]([^'"]+)['"]\s*\))/g;

const TS_EXTS = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"];

function resolveImport(fromFile: string, specifier: string, projectRoot: string): string | null {
	if (!specifier.startsWith(".")) return null; // external package
	const base = join(dirname(fromFile), specifier);
	// Try exact path first
	for (const ext of ["", ...TS_EXTS]) {
		const candidate = base + ext;
		if (existsSync(join(projectRoot, candidate))) return candidate.replace(/\\/g, "/");
	}
	// Try index
	for (const ext of TS_EXTS) {
		const candidate = join(base, `index${ext}`);
		if (existsSync(join(projectRoot, candidate))) return candidate.replace(/\\/g, "/");
	}
	return null;
}

export function extract(
	relPath: string,
	content: string,
	projectRoot: string,
): { nodes: KgNode[]; edges: KgEdge[] } {
	const nodes: KgNode[] = [];
	const edges: KgEdge[] = [];
	const moduleId = `${LANG}:${relPath}:__module__`;

	const lines = content.split("\n");
	const lineOf = (idx: number) => content.slice(0, idx).split("\n").length;

	const seen = new Set<string>();

	for (const [re, kind] of PATTERNS) {
		re.lastIndex = 0;
		let m: RegExpExecArray | null;
		while ((m = re.exec(content)) !== null) {
			const name = m[1]!;
			const id = `${LANG}:${relPath}:${name}`;
			if (seen.has(id)) continue;
			seen.add(id);
			nodes.push({ id, kind, name, file: relPath, line: lineOf(m.index), language: LANG });
			edges.push({ source: moduleId, target: id, kind: "contains", weight: 1 });
		}
	}

	// Import edges
	IMPORT_RE.lastIndex = 0;
	let im: RegExpExecArray | null;
	while ((im = IMPORT_RE.exec(content)) !== null) {
		const specifier = im[1] ?? im[2];
		if (!specifier) continue;
		const resolved = resolveImport(relPath, specifier, projectRoot);
		if (!resolved) continue;
		const targetId = `${LANG}:${resolved}:__module__`;
		edges.push({ source: moduleId, target: targetId, kind: "import", weight: 1 });
	}

	void lines;
	return { nodes, edges };
}
