/** Centrality metrics. v1: degree only. */

import type { Graph } from "./graph.ts";
import type { KgNode } from "./schema.ts";

export function degreeRanking(graph: Graph, top = 10): KgNode[] {
	return [...graph.nodes.values()]
		.map((n) => ({ ...n, degree: graph.degree(n.id) }))
		.sort((a, b) => (b.degree ?? 0) - (a.degree ?? 0))
		.slice(0, top);
}

// Betweenness: deferred to v2
export function betweenness(_graph: Graph): Map<string, number> {
	return new Map();
}
