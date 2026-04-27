/** Types shared across the KG module. */

export type NodeKind = "function" | "class" | "type" | "const" | "module" | "heading";

export interface KgNode {
	id: string;       // "<lang>:<relpath>:<name>" — stable across runs
	kind: NodeKind;
	name: string;
	file: string;     // relative to project root
	line: number;
	language: string;
	community?: number;
	degree?: number;
}

export interface KgEdge {
	source: string;
	target: string;
	kind: "import" | "reference" | "contains";
	weight: number;
}

export interface KgCommunity {
	id: number;
	label: string;      // name of highest-degree node in community
	size: number;
	cohesion: number;   // internal_edges / (internal_edges + external_edges)
	members: string[];  // NodeIds
	topNodes: KgNode[];
	files: string[];    // unique files of members
}

export interface KgStats {
	files: number;
	nodes: number;
	edges: number;
	communities: number;
	significantCommunities: number; // size >= 3 && cohesion >= 0.15
	isolated: number;
	languages: string[];
}

export interface KgResult {
	ok: boolean;
	partial?: boolean;
	reason?: string;
	stats: KgStats;
	nodes: KgNode[];
	edges: KgEdge[];
	communities: KgCommunity[];
	godNodes: KgNode[];  // top 10 by degree
}

export function emptyStats(): KgStats {
	return {
		files: 0, nodes: 0, edges: 0,
		communities: 0, significantCommunities: 0,
		isolated: 0, languages: [],
	};
}

export function emptyResult(reason?: string): KgResult {
	return {
		ok: reason ? false : true, reason,
		stats: emptyStats(),
		nodes: [], edges: [], communities: [], godNodes: [],
	};
}

export interface KgOptions {
	cwd: string;       // project root
	out: string;       // output dir (e.g. <projectPath>/knowledge-graph)
	slug: string;
	maxFiles?: number; // default 10_000
	today?: string;    // YYYY-MM-DD override
}
