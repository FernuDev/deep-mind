/**
 * Pure-TS Louvain community detection.
 * Two-phase modularity optimization, deterministic (stable node order).
 * Returns Map<nodeId, communityId>.
 */

import type { Graph } from "./graph.ts";

interface LouvainState {
	community: Map<string, number>;
	sigmaTot:  Map<number, number>; // sum of weighted degrees per community
	sigmaIn:   Map<number, number>; // sum of internal edge weights ×2 per community
	m2:        number;              // 2 × total edge weight
}

function initState(graph: Graph): LouvainState {
	const community = new Map<string, number>();
	const sigmaTot  = new Map<number, number>();
	const sigmaIn   = new Map<number, number>();

	let cid = 0;
	const nodeIds = [...graph.nodes.keys()].sort();
	for (const id of nodeIds) {
		community.set(id, cid);
		sigmaTot.set(cid, graph.degree(id));
		sigmaIn.set(cid, 0);
		cid++;
	}

	const m2 = 2 * graph.totalEdgeWeight();
	return { community, sigmaTot, sigmaIn, m2 };
}

function deltaQ(
	node: string,
	targetCom: number,
	graph: Graph,
	state: LouvainState,
): number {
	const { community, sigmaTot, m2 } = state;
	if (m2 === 0) return 0;

	// Sum of weights from node to nodes in targetCom
	const neighbors = graph.adj.get(node) ?? new Map<string, number>();
	let kIn = 0;
	for (const [nbr, w] of neighbors) {
		if (community.get(nbr) === targetCom) kIn += w;
	}

	const kNode = graph.degree(node);
	const stot   = sigmaTot.get(targetCom) ?? 0;
	return (kIn / m2) - (stot * kNode) / (m2 * m2);
}

function phase1(graph: Graph, state: LouvainState): boolean {
	const { community, sigmaTot, sigmaIn } = state;
	let moved = false;
	const nodeIds = [...graph.nodes.keys()].sort();

	for (const node of nodeIds) {
		const curCom = community.get(node)!;
		const kNode  = graph.degree(node);
		const neighbors = graph.adj.get(node) ?? new Map<string, number>();

		// Collect neighboring communities (excluding current)
		const neighborComs = new Set<number>();
		for (const [nbr] of neighbors) {
			const nc = community.get(nbr)!;
			if (nc !== curCom) neighborComs.add(nc);
		}
		if (neighborComs.size === 0) continue;

		// Compute gain of removing from current community
		let kInCur = 0;
		for (const [nbr, w] of neighbors) {
			if (community.get(nbr) === curCom && nbr !== node) kInCur += w;
		}

		// Remove node from current community temporarily
		sigmaTot.set(curCom, (sigmaTot.get(curCom) ?? 0) - kNode);
		sigmaIn.set(curCom,  (sigmaIn.get(curCom) ?? 0)  - 2 * kInCur);

		// Gain of returning to curCom (reference: must beat this to actually move)
		const gainStay = deltaQ(node, curCom, graph, state);

		let bestCom   = curCom;
		let bestGain  = gainStay;

		for (const nc of neighborComs) {
			const gain = deltaQ(node, nc, graph, state);
			if (gain > bestGain) { bestGain = gain; bestCom = nc; }
		}

		if (bestCom !== curCom) {
			community.set(node, bestCom);
			// Update sigmaIn for new community
			let kInNew = 0;
			for (const [nbr, w] of neighbors) {
				if (community.get(nbr) === bestCom) kInNew += w;
			}
			sigmaTot.set(bestCom, (sigmaTot.get(bestCom) ?? 0) + kNode);
			sigmaIn.set(bestCom,  (sigmaIn.get(bestCom) ?? 0)  + 2 * kInNew);
			moved = true;
		} else {
			// Restore
			sigmaTot.set(curCom, (sigmaTot.get(curCom) ?? 0) + kNode);
			sigmaIn.set(curCom,  (sigmaIn.get(curCom) ?? 0)  + 2 * kInCur);
		}
	}
	return moved;
}

export function detectCommunities(graph: Graph): Map<string, number> {
	if (graph.nodes.size === 0) return new Map();

	const state = initState(graph);
	const MAX_OUTER = 10;

	for (let outer = 0; outer < MAX_OUTER; outer++) {
		let anyMoved = false;
		// Repeat phase 1 until convergence
		for (let inner = 0; inner < 100; inner++) {
			const moved = phase1(graph, state);
			if (moved) anyMoved = true;
			else break;
		}
		if (!anyMoved) break;
	}

	// Renumber communities 0..N
	const remapped = new Map<number, number>();
	let next = 0;
	const result = new Map<string, number>();
	for (const [nodeId, cid] of state.community) {
		if (!remapped.has(cid)) remapped.set(cid, next++);
		result.set(nodeId, remapped.get(cid)!);
	}
	return result;
}
