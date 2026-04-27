/** Python extractor. */

import { dirname, join } from "node:path";
import { existsSync } from "node:fs";
import type { KgNode, KgEdge } from "../schema.ts";

const LANG = "python";

const FUNC_RE  = /^(?:async\s+)?def\s+(\w+)\s*\(/gm;
const CLASS_RE = /^class\s+(\w+)\s*[:(]/gm;
// Relative imports: "from .foo import bar" or "from ..foo import bar"
const REL_IMPORT_RE = /^from\s+(\.+[\w.]*)\s+import/gm;

function resolveRelImport(fromFile: string, specifier: string, projectRoot: string): string | null {
	// Count leading dots
	const dots = specifier.match(/^\.+/)?.[0].length ?? 1;
	const modPath = specifier.slice(dots).replace(/\./g, "/");
	let base = dirname(fromFile);
	for (let i = 1; i < dots; i++) base = dirname(base);
	const candidates = modPath
		? [
				`${join(base, modPath)}.py`.replace(/\\/g, "/"),
				`${join(base, modPath, "__init__.py")}`.replace(/\\/g, "/"),
		  ]
		: [`${join(base, "__init__.py")}`.replace(/\\/g, "/")];
	for (const c of candidates) {
		if (existsSync(join(projectRoot, c))) return c;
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
	const lineOf = (idx: number) => content.slice(0, idx).split("\n").length;

	FUNC_RE.lastIndex = 0;
	let m: RegExpExecArray | null;
	while ((m = FUNC_RE.exec(content)) !== null) {
		const name = m[1]!;
		const id = `${LANG}:${relPath}:${name}`;
		nodes.push({ id, kind: "function", name, file: relPath, line: lineOf(m.index), language: LANG });
		edges.push({ source: moduleId, target: id, kind: "contains", weight: 1 });
	}

	CLASS_RE.lastIndex = 0;
	while ((m = CLASS_RE.exec(content)) !== null) {
		const name = m[1]!;
		const id = `${LANG}:${relPath}:${name}`;
		nodes.push({ id, kind: "class", name, file: relPath, line: lineOf(m.index), language: LANG });
		edges.push({ source: moduleId, target: id, kind: "contains", weight: 1 });
	}

	REL_IMPORT_RE.lastIndex = 0;
	while ((m = REL_IMPORT_RE.exec(content)) !== null) {
		const resolved = resolveRelImport(relPath, m[1]!, projectRoot);
		if (resolved) {
			edges.push({ source: moduleId, target: `${LANG}:${resolved}:__module__`, kind: "import", weight: 1 });
		}
	}

	return { nodes, edges };
}
