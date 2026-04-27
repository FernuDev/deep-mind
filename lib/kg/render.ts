/**
 * Render KG results to filesystem:
 *   knowledge-graph/graph.json
 *   knowledge-graph/GRAPH.md
 *   knowledge-graph/obsidian/index.md
 *   knowledge-graph/obsidian/_COMMUNITY_<slug>.md
 *   knowledge-graph/CLAUDE-CONTEXT.md  (wenyan-full format)
 */

import {
	mkdirSync,
	writeFileSync,
	existsSync,
	readdirSync,
	unlinkSync,
} from "node:fs";
import { join, basename } from "node:path";
import type { KgResult, KgCommunity, KgNode } from "./schema.ts";

const WENYAN_ORDINALS = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"];

function pad2(n: number): string {
	return n.toString().padStart(2, "0");
}

function todayStr(): string {
	const d = new Date();
	return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function slugify(label: string): string {
	return label
		.toLowerCase()
		.replace(/[^a-z0-9._-]+/g, "_")
		.replace(/^_+|_+$/g, "")
		.slice(0, 60) || "community";
}

/** Significant = worth surfacing to users / agent. */
export function isSignificant(c: KgCommunity): boolean {
	return c.size >= 3 && c.cohesion >= 0.15;
}

// ─── graph.json ──────────────────────────────────────────────────────────────

function renderGraphJson(result: KgResult, outDir: string): void {
	const payload = {
		version: 1,
		generatedAt: new Date().toISOString(),
		language: "es",
		stats: result.stats,
		nodes: result.nodes.map((n) => ({
			id: n.id, kind: n.kind, name: n.name,
			file: n.file, line: n.line, language: n.language,
			community: n.community, degree: n.degree,
		})),
		edges: result.edges.map((e) => ({
			source: e.source, target: e.target, kind: e.kind, weight: e.weight,
		})),
		communities: result.communities.map((c) => ({
			id: c.id, label: c.label, size: c.size, cohesion: +c.cohesion.toFixed(2),
			members: c.members, files: c.files,
		})),
		godNodes: result.godNodes.map((n) => ({
			id: n.id, name: n.name, file: n.file, line: n.line, degree: n.degree,
		})),
	};
	writeFileSync(join(outDir, "graph.json"), JSON.stringify(payload, null, 2), "utf-8");
}

// ─── GRAPH.md (human-readable, Spanish) ─────────────────────────────────────

function renderGraphMd(result: KgResult, slug: string, outDir: string, today: string): void {
	const { stats } = result;
	const sigComs = result.communities.filter(isSignificant);

	const lines: string[] = [
		`---`,
		`date: ${today}`,
		`type: knowledge-graph-report`,
		`project: ${slug}`,
		`language: es`,
		`tags: [knowledge-graph]`,
		`---`,
		``,
		`# Grafo de conocimiento — ${slug}`,
		``,
		`> ${stats.files} archivos · ${stats.nodes} nodos · ${stats.edges} relaciones · ${sigComs.length} comunidades significativas`,
		``,
		`## Resumen`,
		``,
		`- Lenguajes detectados: ${stats.languages.join(", ") || "—"}`,
		`- Total comunidades detectadas: ${stats.communities}`,
		`- Nodos sin conexiones (huérfanos): ${stats.isolated}`,
		`- Generado: ${today}`,
		``,
		`## Nodos centrales`,
		``,
		`*(abstracciones clave — mayor número de conexiones)*`,
		``,
	];

	for (const n of result.godNodes.slice(0, 10)) {
		lines.push(`- \`${n.name}\` · ${n.degree ?? 0} conexiones · \`${n.file}:${n.line}\``);
	}

	if (sigComs.length > 0) {
		lines.push(``, `## Comunidades significativas`, ``, `*(tamaño ≥ 3 · cohesión ≥ 0.15)*`, ``);
		for (const c of sigComs) {
			const topNames = c.topNodes.slice(0, 3).map((n) => `\`${n.name}\``).join(", ");
			const filesPreview = c.files.slice(0, 3).join(", ");
			lines.push(
				`### ${c.label} — ${c.size} nodos · cohesión ${c.cohesion.toFixed(2)}`,
				``,
				`- Archivos: ${filesPreview}${c.files.length > 3 ? ` (+${c.files.length - 3} más)` : ""}`,
				`- Nodos clave: ${topNames}`,
				`- Ver: [[obsidian/_COMMUNITY_${slugify(c.label)}|detalle]]`,
				``,
			);
		}
	}

	const filteredCount = stats.communities - sigComs.length;
	if (filteredCount > 0) {
		lines.push(
			`## Comunidades omitidas`,
			``,
			`${filteredCount} comunidades pequeñas (< 3 nodos) o baja cohesión (< 0.15) filtradas.`,
			``,
		);
	}

	if (stats.isolated > 0) {
		lines.push(`## Huérfanos`, ``, `*(nodos sin conexiones — posible código muerto o desconectado)*`, ``);
		const orphans = result.nodes.filter((n) => (n.degree ?? 0) <= 1 && n.kind !== "module").slice(0, 8);
		for (const n of orphans) {
			lines.push(`- \`${n.file}:${n.line}\` — \`${n.name}\``);
		}
		if (stats.isolated > 8) lines.push(`- …y ${stats.isolated - 8} más`);
		lines.push(``);
	}

	lines.push(
		`## Cómo usar`,
		``,
		`- \`knowledge-graph/graph.json\` — datos crudos (grep-able).`,
		`- \`knowledge-graph/obsidian/index.md\` — navegación en Obsidian.`,
		`- \`/dm-search <pregunta>\` — búsqueda BM25 en el vault.`,
	);

	writeFileSync(join(outDir, "GRAPH.md"), lines.join("\n"), "utf-8");
}

// ─── obsidian/index.md ────────────────────────────────────────────────────────

function renderObsidianIndex(result: KgResult, slug: string, obsDir: string, today: string): void {
	const sigComs = result.communities.filter(isSignificant);
	const lines: string[] = [
		`---`,
		`date: ${today}`,
		`type: knowledge-graph-index`,
		`project: ${slug}`,
		`language: es`,
		`tags: [knowledge-graph]`,
		`---`,
		``,
		`> [!info]+ Proyecto: [[${slug}]] · [[../GRAPH|Reporte completo]]`,
		``,
		`# Índice del grafo`,
		``,
		`**${result.stats.nodes} nodos · ${result.stats.edges} relaciones · ${sigComs.length} comunidades significativas**`,
		``,
		`## Nodos centrales`,
		``,
	];

	for (const n of result.godNodes.slice(0, 5)) {
		lines.push(`- [[${n.name}]] — \`${n.file}\``);
	}

	if (sigComs.length > 0) {
		lines.push(``, `## Comunidades significativas`, ``);
		for (const c of sigComs) {
			lines.push(`- [[_COMMUNITY_${slugify(c.label)}|${c.label}]] · ${c.size} nodos`);
		}
	}

	writeFileSync(join(obsDir, "index.md"), lines.join("\n"), "utf-8");
}

// ─── obsidian/_COMMUNITY_*.md ────────────────────────────────────────────────

function renderCommunityFile(c: KgCommunity, slug: string, obsDir: string, today: string): void {
	const filename = `_COMMUNITY_${slugify(c.label)}.md`;
	const lines: string[] = [
		`---`,
		`date: ${today}`,
		`type: knowledge-graph-community`,
		`project: ${slug}`,
		`community: "${c.label}"`,
		`size: ${c.size}`,
		`cohesion: ${c.cohesion.toFixed(2)}`,
		`language: es`,
		`tags: [knowledge-graph, community]`,
		`---`,
		``,
		`# ${c.label}`,
		``,
		`> ${c.size} nodos · cohesión ${c.cohesion.toFixed(2)} · proyecto [[${slug}]]`,
		``,
		`## Archivos`,
		``,
	];
	for (const f of c.files) lines.push(`- \`${f}\``);

	lines.push(``, `## Nodos`, ``, `| Nodo | Tipo | Archivo | Línea | Conexiones |`);
	lines.push(`|---|---|---|---|---|`);
	for (const n of c.topNodes) {
		lines.push(`| \`${n.name}\` | ${n.kind} | \`${n.file}\` | ${n.line} | ${n.degree ?? 0} |`);
	}
	if (c.members.length > c.topNodes.length) {
		lines.push(`| *(+${c.members.length - c.topNodes.length} nodos más)* | | | | |`);
	}

	writeFileSync(join(obsDir, filename), lines.join("\n"), "utf-8");
}

// ─── CLAUDE-CONTEXT.md (wenyan-full) ────────────────────────────────────────

function renderClaudeContext(result: KgResult, slug: string, outDir: string, today: string): void {
	const { stats } = result;
	const sigComs = result.communities.filter(isSignificant);
	const langs = stats.languages.join("·") || "—";

	const godNodeNames = result.godNodes
		.slice(0, 5)
		.map((n) => n.name)
		.join("·");

	const lines: string[] = [
		`---`,
		`date: ${today}`,
		`type: claude-context`,
		`project: ${slug}`,
		`format: wenyan-full`,
		`---`,
		`項：${slug} 語：${langs} 文：${stats.files} 節：${stats.nodes} 結：${stats.edges} 族：${sigComs.length}`,
	];

	if (godNodeNames) {
		lines.push(`要：${godNodeNames}`);
	}

	const shownComs = sigComs.slice(0, 10);
	for (let i = 0; i < shownComs.length; i++) {
		const c = shownComs[i]!;
		const ordinal = WENYAN_ORDINALS[i] ?? String(i + 1);
		const topFile = c.files[0] ?? "—";
		lines.push(`族${ordinal}：${c.label} 核·${c.size}節·凝${c.cohesion.toFixed(2)} → ${topFile}`);
	}

	if (stats.isolated > 0) {
		lines.push(`孤：${stats.isolated}節 連≤1`);
	}

	writeFileSync(join(outDir, "CLAUDE-CONTEXT.md"), lines.join("\n"), "utf-8");
}

// ─── Cleanup old graphify outputs ────────────────────────────────────────────

function cleanupLegacyOutputs(obsDir: string, rootDir: string): void {
	// Remove old GRAPH_REPORT.md (replaced by GRAPH.md)
	const reportLegacy = join(rootDir, "GRAPH_REPORT.md");
	if (existsSync(reportLegacy)) {
		try { unlinkSync(reportLegacy); } catch { /* best effort */ }
	}

	// Remove cost.json
	const costJson = join(rootDir, "cost.json");
	if (existsSync(costJson)) {
		try { unlinkSync(costJson); } catch { /* best effort */ }
	}

	// Remove per-node stub .md files from obsidian/ (not index.md or _COMMUNITY_*.md)
	if (!existsSync(obsDir)) return;
	let entries: string[];
	try { entries = readdirSync(obsDir); } catch { return; }
	for (const name of entries) {
		if (name === "index.md" || name.startsWith("_COMMUNITY_")) continue;
		if (!name.endsWith(".md")) continue;
		try { unlinkSync(join(obsDir, name)); } catch { /* best effort */ }
	}
}

// ─── Public API ──────────────────────────────────────────────────────────────

export function renderAll(result: KgResult, slug: string, outDir: string, today?: string): void {
	const dateStr = today ?? todayStr();
	const obsDir  = join(outDir, "obsidian");

	mkdirSync(outDir, { recursive: true });
	mkdirSync(obsDir, { recursive: true });

	// Clean up legacy graphify outputs first
	cleanupLegacyOutputs(obsDir, outDir);

	renderGraphJson(result, outDir);
	renderGraphMd(result, slug, outDir, dateStr);
	renderObsidianIndex(result, slug, obsDir, dateStr);

	for (const c of result.communities.filter(isSignificant)) {
		renderCommunityFile(c, slug, obsDir, dateStr);
	}

	renderClaudeContext(result, slug, outDir, dateStr);

	void basename;
}
