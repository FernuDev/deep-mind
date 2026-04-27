/** Rust extractor. */

import type { KgNode, KgEdge } from "../schema.ts";

const LANG = "rust";

const FN_RE     = /(?:pub\s+(?:async\s+)?)?fn\s+(\w+)\s*[<(]/gm;
const TYPE_RE   = /(?:pub\s+)?(?:struct|enum|trait)\s+(\w+)\s*[<{(]/gm;
const USE_RE    = /^use\s+crate::([\w:]+)/gm;

export function extract(
	relPath: string,
	content: string,
	_projectRoot: string,
): { nodes: KgNode[]; edges: KgEdge[] } {
	const nodes: KgNode[] = [];
	const edges: KgEdge[] = [];
	const moduleId = `${LANG}:${relPath}:__module__`;
	const lineOf = (idx: number) => content.slice(0, idx).split("\n").length;

	FN_RE.lastIndex = 0;
	let m: RegExpExecArray | null;
	while ((m = FN_RE.exec(content)) !== null) {
		const name = m[1]!;
		const id = `${LANG}:${relPath}:${name}`;
		nodes.push({ id, kind: "function", name, file: relPath, line: lineOf(m.index), language: LANG });
		edges.push({ source: moduleId, target: id, kind: "contains", weight: 1 });
	}

	TYPE_RE.lastIndex = 0;
	while ((m = TYPE_RE.exec(content)) !== null) {
		const name = m[1]!;
		const id = `${LANG}:${relPath}:${name}`;
		nodes.push({ id, kind: "type", name, file: relPath, line: lineOf(m.index), language: LANG });
		edges.push({ source: moduleId, target: id, kind: "contains", weight: 1 });
	}

	// Intra-crate imports become edges between module nodes.
	// Convert "crate::foo::bar" to a best-effort file path "src/foo/bar.rs".
	USE_RE.lastIndex = 0;
	while ((m = USE_RE.exec(content)) !== null) {
		const parts = m[1]!.split("::");
		const targetFile = `src/${parts.join("/")}.rs`;
		const targetId = `${LANG}:${targetFile}:__module__`;
		edges.push({ source: moduleId, target: targetId, kind: "import", weight: 1 });
	}

	return { nodes, edges };
}
