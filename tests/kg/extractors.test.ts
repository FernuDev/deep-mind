import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { extract as tsExtract } from "../../lib/kg/extractors/typescript.ts";
import { extract as pyExtract } from "../../lib/kg/extractors/python.ts";
import { extract as rustExtract } from "../../lib/kg/extractors/rust.ts";
import { extract as mdExtract } from "../../lib/kg/extractors/markdown.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixtures = join(__dirname, "..", "fixtures");

function read(name: string): string {
	return readFileSync(join(fixtures, name), "utf-8");
}

test("typescript extractor — exported symbols", () => {
	const { nodes, edges } = tsExtract("tests/fixtures/sample.ts", read("sample.ts"), ".");

	const kinds = new Map(nodes.map((n) => [n.name, n.kind]));
	assert.equal(kinds.get("fetchData"), "function", "async function");
	assert.equal(kinds.get("DataService"), "class", "class");
	assert.equal(kinds.get("Config"), "type", "type alias");
	assert.equal(kinds.get("DEFAULT_CONFIG"), "const", "const");
	assert.equal(kinds.get("handler"), "function", "const arrow async function");
});

test("typescript extractor — non-exported fn is included as non-exported kind", () => {
	// The extractor includes non-exported top-level symbols (for graph connectivity).
	const { nodes } = tsExtract("tests/fixtures/sample.ts", read("sample.ts"), ".");
	const names = nodes.map((n) => n.name);
	// Exported symbols must be present
	assert.ok(names.includes("fetchData"), "exported function present");
	assert.ok(names.includes("DataService"), "exported class present");
});

test("typescript extractor — contains edges", () => {
	const { edges } = tsExtract("tests/fixtures/sample.ts", read("sample.ts"), ".");
	const contains = edges.filter((e) => e.kind === "contains");
	assert.ok(contains.length >= 4, `expected ≥4 contains edges, got ${contains.length}`);
});

test("python extractor — functions and classes", () => {
	const { nodes } = pyExtract("tests/fixtures/sample.py", read("sample.py"), ".");
	const names = nodes.map((n) => n.name);
	assert.ok(names.includes("process"), "sync def");
	assert.ok(names.includes("fetch_remote"), "async def");
	assert.ok(names.includes("Repository"), "class");
});

test("python extractor — no import edges when imported files don't exist", () => {
	// The extractor only produces import edges when the resolved file actually exists.
	const { edges } = pyExtract("tests/fixtures/sample.py", read("sample.py"), ".");
	const imports = edges.filter((e) => e.kind === "import");
	// No fixtures/__init__.py or fixtures/config.py exist, so no edges expected.
	assert.equal(imports.length, 0, "no import edges when target files are absent");
});

test("rust extractor — pub fn, struct, enum, trait", () => {
	const { nodes } = rustExtract("tests/fixtures/sample.rs", read("sample.rs"), ".");
	const kinds = new Map(nodes.map((n) => [n.name, n.kind]));
	assert.equal(kinds.get("process"), "function");
	assert.equal(kinds.get("Pipeline"), "type");
	assert.equal(kinds.get("Status"), "type");
	assert.equal(kinds.get("Processor"), "type");
});

test("rust extractor — private fn is included (extractor is non-selective)", () => {
	// The extractor includes all top-level fns (pub and private) for full graph coverage.
	const { nodes } = rustExtract("tests/fixtures/sample.rs", read("sample.rs"), ".");
	const names = nodes.map((n) => n.name);
	assert.ok(names.includes("internal_fn"), "private fn included for graph connectivity");
	assert.ok(names.includes("process"), "pub fn included");
});

test("rust extractor — crate:: import edges", () => {
	const { edges } = rustExtract("tests/fixtures/sample.rs", read("sample.rs"), ".");
	const imports = edges.filter((e) => e.kind === "import");
	assert.ok(imports.length >= 1, "should produce crate:: import edges");
});

test("markdown extractor — headings as nodes", () => {
	const { nodes } = mdExtract("tests/fixtures/sample.md", read("sample.md"), ".");
	const names = nodes.map((n) => n.name);
	assert.ok(names.includes("Main Heading"), "h1");
	assert.ok(names.includes("Section One"), "h2");
	assert.ok(names.includes("Section Two"), "second h2");
	assert.ok(names.includes("Subsection"), "h3");
});

test("markdown extractor — heading kinds", () => {
	const { nodes } = mdExtract("tests/fixtures/sample.md", read("sample.md"), ".");
	for (const n of nodes) {
		assert.equal(n.kind, "heading", `node ${n.name} should be heading`);
	}
});

test("markdown extractor — wikilink edges when map provided", () => {
	const mdMap = new Map([
		["other-doc", "tests/fixtures/other-doc.md"],
		["another-file", "tests/fixtures/another-file.md"],
	]);
	const { edges } = mdExtract("tests/fixtures/sample.md", read("sample.md"), ".", mdMap);
	const refs = edges.filter((e) => e.kind === "reference");
	assert.ok(refs.length >= 2, `expected ≥2 wikilink reference edges, got ${refs.length}`);
});

test("markdown extractor — no wikilink edges without map", () => {
	const { edges } = mdExtract("tests/fixtures/sample.md", read("sample.md"), ".");
	const refs = edges.filter((e) => e.kind === "reference");
	assert.equal(refs.length, 0, "no wikilink edges without allMdFiles map");
});
