/** Undirected weighted graph for community detection + directed edge store. */

import type { KgEdge, KgNode } from "./schema.ts";

export class Graph {
	readonly nodes = new Map<string, KgNode>();
	/** Undirected adjacency: adj[a][b] = accumulated weight */
	readonly adj = new Map<string, Map<string, number>>();
	readonly directedEdges: KgEdge[] = [];

	addNode(n: KgNode): void {
		if (!this.nodes.has(n.id)) {
			this.nodes.set(n.id, n);
			this.adj.set(n.id, new Map());
		}
	}

	addEdge(src: string, dst: string, kind: KgEdge["kind"], w = 1): void {
		// Ignore self-loops and edges to unknown nodes.
		if (src === dst) return;
		if (!this.nodes.has(src) || !this.nodes.has(dst)) return;

		this.directedEdges.push({ source: src, target: dst, kind, weight: w });

		// Undirected adjacency for Louvain.
		const fw = (this.adj.get(src)?.get(dst) ?? 0) + w;
		this.adj.get(src)!.set(dst, fw);
		this.adj.get(dst)!.set(src, fw);
	}

	degree(id: string): number {
		const neighbors = this.adj.get(id);
		if (!neighbors) return 0;
		let sum = 0;
		for (const w of neighbors.values()) sum += w;
		return sum;
	}

	totalEdgeWeight(): number {
		// Each undirected edge counted once.
		let sum = 0;
		for (const [id, neighbors] of this.adj) {
			for (const [nbr, w] of neighbors) {
				if (id < nbr) sum += w; // lexicographic dedup
			}
		}
		return sum;
	}
}
