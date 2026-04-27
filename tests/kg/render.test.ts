import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { renderAll } from "../../lib/kg/render.ts";
import type { KgResult } from "../../lib/kg/schema.ts";

function makeResult(): KgResult {
	return {
		ok: true,
		stats: {
			files: 10, nodes: 50, edges: 40,
			communities: 3, significantCommunities: 2,
			isolated: 5, languages: ["typescript", "markdown"],
		},
		nodes: [
			{ id: "ts:src/main.ts:main", kind: "function", name: "main", file: "src/main.ts", line: 1, language: "typescript", degree: 8 },
			{ id: "ts:src/utils.ts:helper", kind: "function", name: "helper", file: "src/utils.ts", line: 5, language: "typescript", degree: 3 },
		],
		edges: [],
		communities: [
			{
				id: 0, label: "core", size: 5, cohesion: 0.40,
				members: ["ts:src/main.ts:main"],
				topNodes: [{ id: "ts:src/main.ts:main", kind: "function", name: "main", file: "src/main.ts", line: 1, language: "typescript", degree: 8 }],
				files: ["src/main.ts", "src/app.ts"],
			},
			{
				id: 1, label: "utils", size: 4, cohesion: 0.33,
				members: ["ts:src/utils.ts:helper"],
				topNodes: [{ id: "ts:src/utils.ts:helper", kind: "function", name: "helper", file: "src/utils.ts", line: 5, language: "typescript", degree: 3 }],
				files: ["src/utils.ts"],
			},
			{
				id: 2, label: "tiny", size: 1, cohesion: 0.0,
				members: [],
				topNodes: [],
				files: ["src/stub.ts"],
			},
		],
		godNodes: [
			{ id: "ts:src/main.ts:main", kind: "function", name: "main", file: "src/main.ts", line: 1, language: "typescript", degree: 8 },
		],
	};
}

test("renderAll — CLAUDE-CONTEXT.md wenyan format", () => {
	const dir = mkdtempSync(join(tmpdir(), "kg-render-"));
	try {
		renderAll(makeResult(), "test-project", dir, "2026-04-27");
		const raw = readFileSync(join(dir, "CLAUDE-CONTEXT.md"), "utf-8");

		assert.ok(raw.includes("項：test-project"), "project marker");
		assert.ok(raw.includes("語：typescript·markdown"), "language marker");
		assert.ok(raw.includes("文：10"), "files count");
		assert.ok(raw.includes("節：50"), "nodes count");
		assert.ok(raw.includes("結：40"), "edges count");
		assert.ok(raw.includes("族：2"), "sig communities count");
		assert.ok(raw.includes("要：main"), "god node name");
		assert.ok(raw.includes("族甲："), "first community ordinal");
		assert.ok(raw.includes("孤：5節"), "isolated count");

		// Body must not exceed 15 lines
		const { body } = splitFm(raw);
		const lines = body.split("\n").filter((l) => l.trim() !== "");
		assert.ok(lines.length <= 15, `body lines ${lines.length} must be ≤15`);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("renderAll — GRAPH.md contains Spanish sections", () => {
	const dir = mkdtempSync(join(tmpdir(), "kg-render-"));
	try {
		renderAll(makeResult(), "test-project", dir, "2026-04-27");
		const raw = readFileSync(join(dir, "GRAPH.md"), "utf-8");
		assert.ok(raw.includes("## Resumen"), "Resumen section");
		assert.ok(raw.includes("## Nodos centrales"), "Nodos centrales section");
		assert.ok(raw.includes("## Comunidades significativas"), "Comunidades section");
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("renderAll — insignificant community not rendered", () => {
	const dir = mkdtempSync(join(tmpdir(), "kg-render-"));
	try {
		renderAll(makeResult(), "test-project", dir, "2026-04-27");
		const obsDir = join(dir, "obsidian");
		const files = readdirSync(obsDir).filter((f) => f.startsWith("_COMMUNITY_"));
		// Only 2 significant communities (size>=3, cohesion>=0.15); tiny (size=1) excluded
		assert.equal(files.length, 2, `expected 2 community files, got ${files.length}`);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("renderAll — graph.json schema v1", () => {
	const dir = mkdtempSync(join(tmpdir(), "kg-render-"));
	try {
		renderAll(makeResult(), "test-project", dir, "2026-04-27");
		const json = JSON.parse(readFileSync(join(dir, "graph.json"), "utf-8"));
		assert.equal(json.version, 1);
		assert.ok(Array.isArray(json.nodes));
		assert.ok(Array.isArray(json.edges));
		assert.ok(Array.isArray(json.communities));
		assert.equal(json.language, "es");
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

function splitFm(raw: string): { body: string } {
	const lines = raw.split("\n");
	if (lines[0] !== "---") return { body: raw };
	const end = lines.indexOf("---", 1);
	if (end === -1) return { body: raw };
	return { body: lines.slice(end + 1).join("\n") };
}
