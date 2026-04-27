/**
 * Public API: generate(opts) → KgResult
 * Orchestrates: detect → extract → graph → louvain → centrality → render
 */

import { basename } from "node:path";
import type { KgOptions, KgResult, KgCommunity, KgNode } from "./schema.ts";
import { emptyResult } from "./schema.ts";
import { detectFiles } from "./detect.ts";
import { extractAll } from "./extract.ts";
import { Graph } from "./graph.ts";
import { detectCommunities } from "./louvain.ts";
import { degreeRanking } from "./centrality.ts";
import { renderAll, isSignificant } from "./render.ts";
import { DEFAULT_MAX_FILES } from "./language.ts";

export type { KgOptions, KgResult } from "./schema.ts";

function buildCommunityLabel(members: KgNode[]): string {
	// Use the most common file directory or the most connected node's name
	if (members.length === 0) return "community";
	const sorted = [...members].sort((a, b) => (b.degree ?? 0) - (a.degree ?? 0));
	const top = sorted[0]!;
	// Use directory name or file basename as label
	const parts = top.file.replace(/\\/g, "/").split("/");
	if (parts.length >= 2) {
		return parts[parts.length - 2]!;
	}
	return basename(top.file, ".ts").replace(/[._-]/g, " ") || top.name;
}

function computeCohesion(members: Set<string>, graph: Graph): number {
	if (members.size < 2) return 0;
	let internalEdges = 0;
	let totalPossible = (members.size * (members.size - 1)) / 2;
	const seen = new Set<string>();
	for (const id of members) {
		const neighbors = graph.adj.get(id);
		if (!neighbors) continue;
		for (const [nbr] of neighbors) {
			if (members.has(nbr)) {
				const key = id < nbr ? `${id}|${nbr}` : `${nbr}|${id}`;
				if (!seen.has(key)) {
					seen.add(key);
					internalEdges++;
				}
			}
		}
	}
	return totalPossible > 0 ? internalEdges / totalPossible : 0;
}

export async function generate(opts: KgOptions): Promise<KgResult> {
	const maxFiles = opts.maxFiles ?? DEFAULT_MAX_FILES;

	// 1. Detect files
	const detected = detectFiles(opts.cwd, maxFiles);
	const files = detected.files;
	if (files.length === 0) {
		return { ...emptyResult(detected.reason ?? "no files detected"), ok: !detected.ok, partial: detected.ok };
	}
	const partial = !detected.ok; // too many files — continue with what we got

	// 2. Extract: batch 50 at a time to avoid blocking event loop
	const BATCH = 50;
	const allExtracted: ReturnType<typeof extractAll> = [];
	for (let i = 0; i < files.length; i += BATCH) {
		const batch = files.slice(i, i + BATCH);
		await new Promise<void>((resolve) => {
			const results = extractAll(batch, opts.cwd);
			allExtracted.push(...results);
			resolve();
		});
	}

	// 3. Build graph
	const graph = new Graph();
	for (const { moduleNode, symbols, edges } of allExtracted) {
		graph.addNode(moduleNode);
		for (const s of symbols) graph.addNode(s);
		for (const e of edges) graph.addEdge(e.source, e.target, e.kind, e.weight);
	}

	// 4. Community detection
	const communityMap = detectCommunities(graph);

	// 5. Degree for all nodes
	for (const [id, node] of graph.nodes) {
		node.degree = graph.degree(id);
		node.community = communityMap.get(id);
	}

	// 6. Build KgCommunity objects
	const comMembers = new Map<number, KgNode[]>();
	for (const [id, cid] of communityMap) {
		const node = graph.nodes.get(id);
		if (!node) continue;
		if (!comMembers.has(cid)) comMembers.set(cid, []);
		comMembers.get(cid)!.push(node);
	}

	const communities: KgCommunity[] = [];
	for (const [cid, members] of comMembers) {
		const memberSet = new Set(members.map((n) => n.id));
		const cohesion = computeCohesion(memberSet, graph);
		const topNodes = [...members]
			.sort((a, b) => (b.degree ?? 0) - (a.degree ?? 0))
			.slice(0, 10);
		const files = [...new Set(members.map((n) => n.file))].sort();
		const label = buildCommunityLabel(members);
		communities.push({
			id: cid,
			label,
			size: members.length,
			cohesion,
			members: members.map((n) => n.id),
			topNodes,
			files,
		});
	}
	communities.sort((a, b) => b.size - a.size);

	// 7. God nodes
	const godNodes = degreeRanking(graph, 10);

	// 8. Stats
	const allNodes = [...graph.nodes.values()];
	const allEdges = graph.directedEdges;
	const langSet = new Set(allNodes.map((n) => n.language).filter(Boolean));
	const isolated = allNodes.filter((n) => (n.degree ?? 0) <= 1 && n.kind !== "module").length;
	const sigComs = communities.filter(isSignificant);

	const stats = {
		files: files.length,
		nodes: allNodes.length,
		edges: allEdges.length,
		communities: communities.length,
		significantCommunities: sigComs.length,
		isolated,
		languages: [...langSet].sort(),
	};

	const result: KgResult = {
		ok: true,
		partial: partial || undefined,
		reason: partial ? detected.reason : undefined,
		stats,
		nodes: allNodes,
		edges: allEdges,
		communities,
		godNodes,
	};

	// 9. Render to filesystem
	try {
		renderAll(result, opts.slug, opts.out, opts.today);
	} catch (err) {
		return {
			...result,
			partial: true,
			reason: `render failed: ${err instanceof Error ? err.message : String(err)}`,
		};
	}

	return result;
}
