/** Dispatcher: routes each file to the right extractor. */

import { readFileSync } from "node:fs";
import { extname, basename } from "node:path";
import type { KgNode, KgEdge } from "./schema.ts";
import type { DetectedFile } from "./detect.ts";
import { MAX_FILE_BYTES } from "./language.ts";
import * as tsExtractor   from "./extractors/typescript.ts";
import * as pyExtractor   from "./extractors/python.ts";
import * as rustExtractor from "./extractors/rust.ts";
import * as mdExtractor   from "./extractors/markdown.ts";

export interface ExtractResult {
	moduleNode: KgNode;
	symbols: KgNode[];
	edges: KgEdge[];
}

function readSafe(abs: string, maxBytes: number): string | null {
	try {
		const buf = readFileSync(abs);
		if (buf.length > maxBytes) return null;
		return buf.toString("utf-8");
	} catch {
		return null;
	}
}

export function extractAll(
	files: DetectedFile[],
	projectRoot: string,
): ExtractResult[] {
	// Build wikilink map for markdown files: basename (no ext, lower) → relPath
	const mdMap = new Map<string, string>();
	for (const f of files) {
		if (f.language === "markdown") {
			const key = basename(f.rel, extname(f.rel)).toLowerCase();
			mdMap.set(key, f.rel);
		}
	}

	const results: ExtractResult[] = [];

	for (const file of files) {
		const moduleId = `${file.language}:${file.rel}:__module__`;
		const moduleNode: KgNode = {
			id: moduleId,
			kind: "module",
			name: file.rel,
			file: file.rel,
			line: 1,
			language: file.language,
		};

		if (file.size > MAX_FILE_BYTES) {
			// Too large — add module node only, no symbols
			results.push({ moduleNode, symbols: [], edges: [] });
			continue;
		}

		const content = readSafe(file.abs, MAX_FILE_BYTES);
		if (!content) {
			results.push({ moduleNode, symbols: [], edges: [] });
			continue;
		}

		try {
			let extracted: { nodes: KgNode[]; edges: KgEdge[] };
			switch (file.language) {
				case "typescript":
					extracted = tsExtractor.extract(file.rel, content, projectRoot);
					break;
				case "python":
					extracted = pyExtractor.extract(file.rel, content, projectRoot);
					break;
				case "rust":
					extracted = rustExtractor.extract(file.rel, content, projectRoot);
					break;
				case "markdown":
					extracted = mdExtractor.extract(file.rel, content, projectRoot, mdMap);
					break;
				default:
					extracted = { nodes: [], edges: [] };
			}
			results.push({ moduleNode, symbols: extracted.nodes, edges: extracted.edges });
		} catch {
			results.push({ moduleNode, symbols: [], edges: [] });
		}
	}

	return results;
}
