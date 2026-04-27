import { test } from "node:test";
import assert from "node:assert/strict";
import { Graph } from "../../lib/kg/graph.ts";
import { detectCommunities } from "../../lib/kg/louvain.ts";

function makeNode(id: string) {
	return { id, kind: "function" as const, name: id, file: "f.ts", line: 1, language: "typescript" };
}

test("louvain — two disconnected cliques produce 2 communities", () => {
	// No bridge: two completely disconnected triangles must be in separate communities.
	const g = new Graph();
	for (const id of ["a1", "a2", "a3"]) g.addNode(makeNode(id));
	for (const id of ["b1", "b2", "b3"]) g.addNode(makeNode(id));
	g.addEdge("a1", "a2", "import"); g.addEdge("a1", "a3", "import"); g.addEdge("a2", "a3", "import");
	g.addEdge("b1", "b2", "import"); g.addEdge("b1", "b3", "import"); g.addEdge("b2", "b3", "import");

	const comMap = detectCommunities(g);
	const comA = comMap.get("a1")!;
	const comB = comMap.get("b1")!;

	assert.notEqual(comA, comB, "disconnected cliques must be in different communities");
	// All A nodes same community
	assert.equal(comMap.get("a2"), comA);
	assert.equal(comMap.get("a3"), comA);
	// All B nodes same community
	assert.equal(comMap.get("b2"), comB);
	assert.equal(comMap.get("b3"), comB);
});

test("louvain — weakly-bridged cliques produce at least 2 distinct communities", () => {
	// Two dense triangles connected by a single bridge — partition must not collapse to 1 community.
	const g = new Graph();
	for (const id of ["a1", "a2", "a3", "b1", "b2", "b3"]) g.addNode(makeNode(id));
	g.addEdge("a1", "a2", "import"); g.addEdge("a1", "a3", "import"); g.addEdge("a2", "a3", "import");
	g.addEdge("b1", "b2", "import"); g.addEdge("b1", "b3", "import"); g.addEdge("b2", "b3", "import");
	g.addEdge("a1", "b1", "import");

	const comMap = detectCommunities(g);
	const uniqueComs = new Set(comMap.values());
	assert.ok(uniqueComs.size >= 2, `expected ≥2 communities, got ${uniqueComs.size}`);
});

test("louvain — empty graph returns empty map", () => {
	const g = new Graph();
	const comMap = detectCommunities(g);
	assert.equal(comMap.size, 0);
});

test("louvain — single node gets a community", () => {
	const g = new Graph();
	g.addNode(makeNode("solo"));
	const comMap = detectCommunities(g);
	assert.equal(comMap.size, 1);
	assert.ok(comMap.has("solo"));
});

test("louvain — deterministic output across runs", () => {
	const g = new Graph();
	for (const id of ["x1", "x2", "x3", "y1", "y2", "y3"]) g.addNode(makeNode(id));
	g.addEdge("x1", "x2", "import"); g.addEdge("x2", "x3", "import"); g.addEdge("x1", "x3", "import");
	g.addEdge("y1", "y2", "import"); g.addEdge("y2", "y3", "import"); g.addEdge("y1", "y3", "import");
	g.addEdge("x1", "y1", "import");

	const r1 = detectCommunities(g);
	const r2 = detectCommunities(g);
	for (const id of ["x1", "x2", "x3", "y1", "y2", "y3"]) {
		assert.equal(r1.get(id), r2.get(id), `community for ${id} should be deterministic`);
	}
});
