/**
 * Project registration logic.
 *
 * When the user runs `/dm-init` in a Claude Code project, we:
 *   1. Create `projects/<slug>/` directory tree.
 *   2. Read the project's CLAUDE.md (or create a stub).
 *   3. Insert a "## deep-mind" section pointing at the vault.
 *   4. Backup CLAUDE.md to `projects/<slug>/CLAUDE.original.md`.
 *   5. Compress CLAUDE.md → `projects/<slug>/CLAUDE.compressed.md`
 *      (deferred — happens on user request via /dm-compress, not automatic
 *      on /dm-init to keep the init fast).
 *   6. Append a wikilink in `brain/Proyectos.md`.
 */

import { existsSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { join, basename } from "node:path";
import { ensureDir } from "./fs-utils.ts";
import { withFrontmatter, type Frontmatter } from "./frontmatter.ts";
import {
	vaultPaths,
	projectPaths,
	slugifyProject,
	type VaultPaths,
	type ProjectPaths,
} from "./paths.ts";

export const DM_SECTION_MARKER_START = "<!-- deep-mind:start -->";
export const DM_SECTION_MARKER_END = "<!-- deep-mind:end -->";

export function buildClaudeMdSection(
	slug: string,
	vault: VaultPaths,
	project: ProjectPaths,
): string {
	return [
		DM_SECTION_MARKER_START,
		"## deep-mind",
		"",
		"Este proyecto está registrado en el segundo cerebro **deep-mind**.",
		"",
		`- Vault: \`${vault.root}\``,
		`- Proyecto en vault: \`${project.root}\``,
		`- Slug: \`${slug}\``,
		"",
		"### Comportamiento esperado del agente",
		"",
		"- En SessionStart recibes contexto pre-cargado: Brújula, últimas 3 sesiones (wenyan), decisiones y gotchas recientes.",
		"- Antes de hacer Glob/Grep ciegos, considera `/dm-search <pregunta>` para consultar el cerebro.",
		"- Cuando el usuario tome una **decisión**, mencione una **gotcha**, identifique un **patrón** o cierre un **win**, propón promoverlo a `notes/` antes de cerrar la sesión.",
		"- Al cerrar sesión (\"wrap up\", \"cerrar\") invoca `/dm-wrap`. El hook Stop también lo dispara automáticamente.",
		"",
		"### Comandos relevantes",
		"",
		"- `/dm-status` — estado actual del vault y la sesión.",
		"- `/dm-search <q>` — búsqueda semántica (BM25) en el vault.",
		"- `/dm-recall <otro-proyecto>` — trae contexto de otro proyecto.",
		"- `/dm-compress <archivo>` — compresión wenyan manual.",
		"",
		DM_SECTION_MARKER_END,
	].join("\n");
}

export function ensureClaudeMdSection(
	projectCwd: string,
	slug: string,
	vault: VaultPaths,
	project: ProjectPaths,
): { created: boolean; updated: boolean; path: string } {
	const claudeMd = join(projectCwd, "CLAUDE.md");
	const section = buildClaudeMdSection(slug, vault, project);

	if (!existsSync(claudeMd)) {
		const stub = [
			"# CLAUDE.md",
			"",
			"Instrucciones para el agente en este proyecto. Edita libremente.",
			"",
			section,
			"",
		].join("\n");
		writeFileSync(claudeMd, stub, "utf-8");
		return { created: true, updated: false, path: claudeMd };
	}

	const current = readFileSync(claudeMd, "utf-8");
	if (current.includes(DM_SECTION_MARKER_START)) {
		// Replace existing section in place (idempotent re-init).
		const before = current.split(DM_SECTION_MARKER_START)[0]!;
		const afterPart = current.split(DM_SECTION_MARKER_END)[1] ?? "";
		const updated = before + section + afterPart;
		if (updated !== current) {
			writeFileSync(claudeMd, updated, "utf-8");
			return { created: false, updated: true, path: claudeMd };
		}
		return { created: false, updated: false, path: claudeMd };
	}

	// Append section.
	const sep = current.endsWith("\n") ? "\n" : "\n\n";
	writeFileSync(claudeMd, current + sep + section + "\n", "utf-8");
	return { created: false, updated: true, path: claudeMd };
}

export function ensureProjectTree(project: ProjectPaths): void {
	ensureDir(project.root);
	ensureDir(project.sessionsActive);
	ensureDir(project.sessionsArchive);
	ensureDir(project.notes);
	ensureDir(project.notesDecisions);
	ensureDir(project.notesGotchas);
	ensureDir(project.notesPatterns);
	ensureDir(project.transcripts);
	ensureDir(join(project.root, "knowledge-graph"));

	// Project index — named after the slug so Obsidian graph nodes show the
	// project name and [[slug]] wikilinks resolve here automatically.
	const s = project.slug;
	const readme = join(project.root, `${s}.md`);
	if (!existsSync(readme)) {
		const today = new Date().toISOString().slice(0, 10);
		const fm: Frontmatter = {
			date: today,
			slug: project.slug,
			type: "project",
			tags: ["project"],
		};
		const dv = "```dataview";
		const dvEnd = "```";
		const body = [
			"",
			`# ${s}`,
			"",
			`> [!abstract]+ Proyecto · \`${s}\``,
			`> **Iniciado:** ${today}`,
			"> **Stack:** —",
			"> **Estado:** activo",
			"",
			"## Descripción",
			"",
			"_Edita esta sección con una descripción breve del proyecto._",
			"",
			"## Goals",
			"",
			"- [ ] (define tus objetivos aquí)",
			"",
			"---",
			"",
			"## Sesiones recientes",
			"",
			dv,
			"TABLE date, duration_min, compressed AS wenyan",
			`FROM "projects/${s}/sessions"`,
			"WHERE type = \"session\"",
			"SORT date DESC",
			"LIMIT 10",
			dvEnd,
			"",
			"## Decisiones",
			"",
			`> [!tip] Decisiones registradas en \`notes/decisions/\``,
			"",
			dv,
			"LIST",
			`FROM "projects/${s}/notes/decisions"`,
			"SORT date DESC",
			dvEnd,
			"",
			"## Gotchas",
			"",
			`> [!warning] Errores y lecciones registradas en \`notes/gotchas/\``,
			"",
			dv,
			"LIST",
			`FROM "projects/${s}/notes/gotchas"`,
			"SORT date DESC",
			dvEnd,
			"",
			"## Patrones",
			"",
			`> [!example] Patrones recurrentes en \`notes/patterns/\``,
			"",
			dv,
			"LIST",
			`FROM "projects/${s}/notes/patterns"`,
			"SORT date DESC",
			dvEnd,
			"",
			"## Knowledge Graph",
			"",
			`> [!info] Grafo de conocimiento del codebase`,
			"> Generado por `/dm-init` (knowledge graph TS standalone).",
			"> Navega por comunidades desde el índice, o explora el reporte completo.",
			"",
			`- [[knowledge-graph/obsidian/index|Índice del grafo]] — comunidades y nodos centrales`,
			`- [[knowledge-graph/GRAPH|Reporte completo]] — métricas, nodos centrales, huérfanos`,
			`- [[CLAUDE-CONTEXT|Contexto wenyan del agente]] — resumen ultra-comprimido`,
			"",
			"---",
			"",
			"## Estructura del vault",
			"",
			`> [!note]- Ver estructura`,
			`> - \`sessions/active/\` — sesión en curso (cruda, wenyan-full)`,
			`> - \`sessions/archive/YYYY/MM/\` — sesiones cerradas (comprimidas)`,
			`> - \`notes/decisions/\` — decisiones promovidas`,
			`> - \`notes/gotchas/\` — errores y lecciones`,
			`> - \`notes/patterns/\` — patrones recurrentes`,
			`> - \`knowledge-graph/\` — grafo de código generado por /dm-init`,
			`> - \`transcripts/\` — backups crudos (rotados)`,
			"",
		].join("\n");
		writeFileSync(readme, withFrontmatter(fm, body), "utf-8");
	}
}

export function appendProjectToBrain(
	vault: VaultPaths,
	slug: string,
	projectCwd: string,
): void {
	// Prefer new Spanish name; fall back to legacy English name.
	const projectsMd = existsSync(vault.proyectosPath)
		? vault.proyectosPath
		: join(vault.brain, "Projects.md");
	if (!existsSync(projectsMd)) return;
	const current = readFileSync(projectsMd, "utf-8");
	const linkLine = `- [[${slug}]] — \`${projectCwd}\``;
	if (current.includes(linkLine)) return;

	// Insert under "## Activos".
	if (current.includes("## Activos")) {
		const updated = current.replace(
			/## Activos\n([\s\S]*?)(?=\n## |$)/,
			(match, listBody) => {
				const cleaned = listBody.replace(/^- \(vacío.*\)$/m, "").trimEnd();
				return `## Activos\n${cleaned}\n${linkLine}\n`;
			},
		);
		writeFileSync(projectsMd, updated, "utf-8");
	} else {
		appendFileSync(projectsMd, `\n${linkLine}\n`, "utf-8");
	}
}

export type InitResult = {
	slug: string;
	vaultPath: string;
	projectPath: string;
	claudeMd: { created: boolean; updated: boolean; path: string };
};

export function initProject(opts?: {
	cwd?: string;
	vault?: VaultPaths;
}): InitResult {
	const cwd = opts?.cwd ?? process.env["CLAUDE_PROJECT_DIR"] ?? process.cwd();
	const vault = opts?.vault ?? vaultPaths();
	const slug = slugifyProject(basename(cwd));
	const project = projectPaths(vault, slug);

	ensureProjectTree(project);
	appendProjectToBrain(vault, slug, cwd);
	const claudeMd = ensureClaudeMdSection(cwd, slug, vault, project);

	return {
		slug,
		vaultPath: vault.root,
		projectPath: project.root,
		claudeMd,
	};
}
