/** Markdown / MDX extractor. Extracts headings and wikilinks. */

import { basename } from "node:path";
import type { KgNode, KgEdge } from "../schema.ts";
import { parseFrontmatter, hasFrontmatter } from "../../frontmatter.ts";

const LANG = "markdown";

const HEADING_RE  = /^(#{1,3})\s+(.+)$/gm;
const WIKILINK_RE = /\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g;

function slugHeading(text: string): string {
	return text.toLowerCase().trim().replace(/[^\w\s-]/g, "").replace(/\s+/g, "-").slice(0, 60);
}

export function extract(
	relPath: string,
	content: string,
	_projectRoot: string,
	allMdFiles?: Map<string, string>, // basename (no ext) → relPath
): { nodes: KgNode[]; edges: KgEdge[] } {
	const nodes: KgNode[] = [];
	const edges: KgEdge[] = [];
	const moduleId = `${LANG}:${relPath}:__module__`;
	const lineOf = (idx: number) => content.slice(0, idx).split("\n").length;

	// Strip frontmatter for body content
	let body = content;
	if (hasFrontmatter(content)) {
		const fm = parseFrontmatter(content);
		void fm; // frontmatter parsed but not used in extraction
		const fmEnd = content.indexOf("\n---", 3);
		if (fmEnd !== -1) body = content.slice(fmEnd + 4);
	}

	// Extract headings as nodes
	HEADING_RE.lastIndex = 0;
	let m: RegExpExecArray | null;
	while ((m = HEADING_RE.exec(body)) !== null) {
		const text = m[2]!.trim();
		const slug = slugHeading(text);
		const id = `${LANG}:${relPath}:#${slug}`;
		nodes.push({ id, kind: "heading", name: text, file: relPath, line: lineOf(m.index), language: LANG });
		edges.push({ source: moduleId, target: id, kind: "contains", weight: 1 });
	}

	// Extract wikilink edges to other md files
	if (allMdFiles) {
		WIKILINK_RE.lastIndex = 0;
		while ((m = WIKILINK_RE.exec(body)) !== null) {
			const target = m[1]!.trim();
			const targetBase = basename(target, ".md");
			const targetRel = allMdFiles.get(targetBase.toLowerCase());
			if (targetRel && targetRel !== relPath) {
				edges.push({
					source: moduleId,
					target: `${LANG}:${targetRel}:__module__`,
					kind: "reference",
					weight: 1,
				});
			}
		}
	}

	return { nodes, edges };
}
