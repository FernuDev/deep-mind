#!/usr/bin/env node
/**
 * Internal CLI used by the slash commands. Each command is a thin
 * wrapper that calls one of these subcommands.
 *
 * Subcommands:
 *   init [--cwd <path>]                Register current project in vault
 *   status                             Vault + active session status
 *   search <query> [--top N]           BM25 search
 *   compress <file> [--mode lite|full|ultra]
 *   decompress <file>
 *   wrap                               Force-trigger Stop flow
 *   recall <project-slug> [--n N]      Pull recent sessions of another project
 *   vault-open                         obsidian:// URI for the vault
 *   refresh-index                      Force rebuild BM25 index
 *
 * Output is markdown to stdout, intended to be read by Claude (or a
 * human running the CLI directly).
 */

import { existsSync, readFileSync, statSync, readdirSync, unlinkSync, rmSync, writeFileSync } from "node:fs";
import { join, isAbsolute, resolve, basename, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { homedir } from "node:os";
import {
	vaultPaths,
	detectProject,
	projectPaths,
	slugifyProject,
	type VaultPaths,
} from "../lib/paths.ts";
import { bootstrapVault, isWizardPending, markWizardCompleted } from "../lib/bootstrap.ts";
import { initProject } from "../lib/project-init.ts";
import { loadConfig, effectiveConfig, saveConfig, type CompressionMode } from "../lib/config.ts";
import { compressFile, decompressFile, looksRecursive, backupPathFor } from "../lib/compress.ts";
import { buildIndex, saveIndex, search } from "../lib/bm25.ts";
import { readActiveSession, clearActiveSession } from "../lib/session.ts";
import { listMdRecursive, listByMtime } from "../lib/fs-utils.ts";
import { parseFrontmatter, splitFrontmatter } from "../lib/frontmatter.ts";

function out(s: string): void {
	process.stdout.write(s.endsWith("\n") ? s : s + "\n");
}

function fmtBytes(n?: number): string {
	if (!n) return "0 B";
	if (n < 1024) return `${n} B`;
	if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
	return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function pickArg(argv: readonly string[], flag: string): string | null {
	const i = argv.indexOf(flag);
	if (i < 0 || i + 1 >= argv.length) return null;
	return argv[i + 1] ?? null;
}

// ---------- subcommands ----------

async function cmdInit(argv: readonly string[]): Promise<void> {
	const cwd = pickArg(argv, "--cwd") ?? process.env["CLAUDE_PROJECT_DIR"] ?? process.cwd();
	const vault = vaultPaths();
	bootstrapVault(vault);
	const r = initProject({ cwd, vault });
	markWizardCompleted(vault);
	out(`# /dm-init

Proyecto registrado.

- **Slug:** \`${r.slug}\`
- **Vault:** \`${r.vaultPath}\`
- **Dir del proyecto en vault:** \`${r.projectPath}\`
- **CLAUDE.md:** ${r.claudeMd.created ? "creado" : r.claudeMd.updated ? "actualizado" : "ya OK"} en \`${r.claudeMd.path}\`

Próximos pasos:

- Edita \`brain/Brujula.md\` con tus goals.
- Trabaja normal — la sesión queda registrada y se comprime al cerrar.
- Para buscar: \`/dm-search <pregunta>\`.`);
}

function cmdStatus(): void {
	const vault = vaultPaths();
	const cfg = effectiveConfig(loadConfig(vault));
	const session = readActiveSession(vault);
	const project = detectProject();
	const proj = projectPaths(vault, project.slug);

	const projects = existsSync(vault.projects)
		? readdirSync(vault.projects, { withFileTypes: true })
				.filter((d) => d.isDirectory())
				.map((d) => d.name)
				.sort()
		: [];

	const indexStat = (() => {
		try { return statSync(vault.indexPath); } catch { return null; }
	})();

	out(`# /dm-status

## Vault

- **Ruta:** \`${vault.root}\`
- **Wizard completado:** ${cfg.wizard_completed ? "✓" : "✗ (corre /dm-init)"}
- **Modo default:** \`${cfg.default_mode}\` · **Modo archivo:** \`${cfg.archive_mode}\`
- **Engine LLM:** \`${cfg.engine}\` (model: \`${cfg.model}\`)

## Proyecto actual

- **Slug:** \`${project.slug}\`
- **Cwd:** \`${project.cwd}\`
- **Registrado en vault:** ${existsSync(proj.root) ? `✓ \`${proj.root}\`` : "✗ (corre /dm-init)"}

## Sesión activa

${session
	? `- **ID:** \`${session.id}\`\n- **Path:** \`${session.path}\`\n- **Iniciada:** ${session.startedAt}`
	: "- (sin sesión activa)"}

## Índice BM25

- **Estado:** ${indexStat ? `OK (${fmtBytes(indexStat.size)}, último update ${indexStat.mtime.toISOString()})` : "no construido (se creará en próximo SessionStart)"}

## Proyectos registrados

${projects.length === 0 ? "(ninguno)" : projects.map((p) => `- ${p}`).join("\n")}`);
}

async function cmdSearch(argv: readonly string[]): Promise<void> {
	const vault = vaultPaths();
	const top = parseInt(pickArg(argv, "--top") ?? "10", 10) || 10;
	// Skip flags and their values to assemble the bare query.
	const skip = new Set<number>();
	const flagPairs = ["--top"];
	for (let i = 0; i < argv.length; i++) {
		if (flagPairs.includes(argv[i]!)) {
			skip.add(i);
			skip.add(i + 1);
		} else if (argv[i]!.startsWith("--")) {
			skip.add(i);
		}
	}
	const query = argv
		.filter((_, i) => !skip.has(i))
		.join(" ")
		.trim();
	if (!query) {
		out("Uso: `/dm-search <query> [--top N]`");
		return;
	}

	let idx: ReturnType<typeof buildIndex> | null = null;
	try { idx = JSON.parse(readFileSync(vault.indexPath, "utf-8")) as ReturnType<typeof buildIndex>; }
	catch { idx = null; }
	if (!idx || idx.docs.length === 0) {
		out("Índice vacío o ausente. Construyendo...");
		const fresh = buildIndex(vault);
		saveIndex(vault, fresh);
		idx = fresh;
	}

	const hits = search(idx, query, top);
	if (hits.length === 0) {
		out(`# /dm-search\n\nSin resultados para \`${query}\`.`);
		return;
	}
	const lines = [`# /dm-search \`${query}\``, "", `${hits.length} resultados:`, ""];
	for (const h of hits) {
		lines.push(`### \`${h.doc.rel}\`  · score=${h.score.toFixed(2)}`);
		if (h.doc.excerpt) lines.push(`> ${h.doc.excerpt}`);
		lines.push("");
	}
	out(lines.join("\n"));
}

async function cmdCompress(argv: readonly string[]): Promise<void> {
	const file = argv.find((a) => !a.startsWith("--"));
	const mode = (pickArg(argv, "--mode") as CompressionMode) || undefined;
	if (!file) {
		out("Uso: `/dm-compress <archivo> [--mode wenyan-lite|wenyan-full|wenyan-ultra]`");
		return;
	}
	const vault = vaultPaths();
	const cfg = effectiveConfig(loadConfig(vault));
	const abs = isAbsolute(file) ? file : resolve(file);
	out(`Comprimiendo \`${abs}\` con modo \`${mode ?? cfg.default_mode}\`...`);
	const r = await compressFile(abs, {
		mode: mode ?? cfg.default_mode,
		engine: cfg.engine,
		model: cfg.model,
		timeoutMs: 180_000,
	});
	if (r.ok) {
		out(`# /dm-compress

✓ Comprimido. **${r.savedPercent}%** ahorrado.

- Original: ${fmtBytes(r.originalBytes)} → Comprimido: ${fmtBytes(r.compressedBytes)}
- Backup: \`${r.backupPath}\`
- Intentos LLM: ${r.attempts}`);
	} else {
		out(`# /dm-compress

✗ Falló: ${r.reason}

${r.skipped ? "" : `Intentos LLM: ${r.attempts ?? 0}`}`);
	}
}

function cmdDecompress(argv: readonly string[]): void {
	const file = argv.find((a) => !a.startsWith("--"));
	if (!file) { out("Uso: `/dm-decompress <archivo>`"); return; }
	const abs = isAbsolute(file) ? file : resolve(file);
	const r = decompressFile(abs);
	if (r.ok) out(`# /dm-decompress\n\n✓ Restaurado \`${abs}\` desde su backup \`.original\`.`);
	else out(`# /dm-decompress\n\n✗ ${r.reason}`);
}

async function cmdWrap(): Promise<void> {
	const vault = vaultPaths();
	const session = readActiveSession(vault);
	if (!session) { out("# /dm-wrap\n\nNo hay sesión activa."); return; }
	const cfg = effectiveConfig(loadConfig(vault));
	out(`# /dm-wrap

Cerrando sesión \`${session.id}\` (proyecto \`${session.projectSlug}\`)...

Compresión a \`${cfg.archive_mode}\` y archivado en background. Revisa \`projects/${session.projectSlug}/sessions/archive/\` en unos segundos.`);

	const here = dirname(fileURLToPath(import.meta.url));
	const worker = join(here, "dm-stop-worker.ts");
	const child = spawn(
		process.execPath,
		[
			"--experimental-strip-types",
			worker,
			session.id,
			session.projectSlug,
			session.path,
			cfg.archive_mode,
		],
		{ stdio: "ignore", detached: true, windowsHide: true },
	);
	child.unref();
}

function cmdRecall(argv: readonly string[]): void {
	const projectSlug = argv.find((a) => !a.startsWith("--"));
	const n = parseInt(pickArg(argv, "--n") ?? "5", 10) || 5;
	if (!projectSlug) { out("Uso: `/dm-recall <project-slug> [--n N]`"); return; }
	const vault = vaultPaths();
	const archive = join(vault.projects, slugifyProject(projectSlug), "sessions", "archive");
	if (!existsSync(archive)) {
		out(`# /dm-recall \`${projectSlug}\`\n\nNo hay archivo de sesiones para ese proyecto.`);
		return;
	}
	const files = listMdRecursive(archive)
		.map((p) => { try { return { p, mtime: statSync(p).mtimeMs }; } catch { return { p, mtime: 0 }; } })
		.sort((a, b) => b.mtime - a.mtime)
		.slice(0, n);
	if (files.length === 0) {
		out(`# /dm-recall \`${projectSlug}\`\n\nSin sesiones archivadas.`);
		return;
	}
	const blocks: string[] = [`# /dm-recall \`${projectSlug}\` (últimas ${files.length})`, ""];
	for (const { p } of files) {
		try {
			const text = readFileSync(p, "utf-8");
			const fm = parseFrontmatter(text);
			const body = splitFrontmatter(text).body.trim();
			blocks.push(`## ${fm["date"] ?? "?"} · \`${basename(p)}\`${fm["compressed"] === true ? " [wenyan]" : ""}`);
			blocks.push("");
			blocks.push(body);
			blocks.push("");
			blocks.push("---");
			blocks.push("");
		} catch { /* skip */ }
	}
	out(blocks.join("\n"));
	void listByMtime;
}

function cmdVaultOpen(): void {
	const vault = vaultPaths();
	const vaultName = basename(vault.root);
	const uri = `obsidian://open?vault=${encodeURIComponent(vaultName)}`;
	out(`# /dm-vault open

URI Obsidian: \`${uri}\`

Si Obsidian está instalado y registrado para el protocolo \`obsidian://\`, abre el link para entrar al vault.

Si nunca abriste este vault en Obsidian: abre Obsidian → "Open another vault" → "Open folder as vault" → selecciona \`${vault.root}\`.

(Variable disponible: \`HOME=${homedir()}\`)`);
}

function cmdRefreshIndex(): void {
	const vault = vaultPaths();
	const idx = buildIndex(vault);
	saveIndex(vault, idx);
	out(`# /dm-refresh-index\n\n✓ Índice reconstruido — ${idx.docs.length} documentos.`);
}

function removeProjectFromBrain(vault: VaultPaths, slug: string): boolean {
	// Prefer new Spanish name; fall back to legacy English name.
	const projectsMd = existsSync(vault.proyectosPath)
		? vault.proyectosPath
		: join(vault.brain, "Projects.md");
	if (!existsSync(projectsMd)) return false;
	const current = readFileSync(projectsMd, "utf-8");
	// Remove the line referencing this slug (wikilink format).
	const pattern = new RegExp(`^- \\[\\[${slug}\\]\\].*\\n?`, "m");
	if (!pattern.test(current)) return false;
	const updated = current.replace(pattern, "");
	writeFileSync(projectsMd, updated, "utf-8");
	return true;
}

function cmdPurge(argv: readonly string[]): void {
	const dryRun = argv.includes("--dry-run");
	const all = argv.includes("--all");
	const drop = argv.includes("--drop");
	const vault = vaultPaths();
	const project = detectProject();
	const slug = pickArg(argv, "--project") ?? project.slug;
	const proj = projectPaths(vault, slug);

	if (!existsSync(proj.root)) {
		out(`# /dm-purge\n\nProyecto \`${slug}\` no existe en el vault.`);
		return;
	}

	// --drop: remove the entire project directory from the vault.
	if (drop) {
		const lines = [
			`# /dm-purge --drop${dryRun ? " (dry-run)" : ""}`,
			"",
			`Proyecto: \`${slug}\``,
			`Directorio en vault: \`${proj.root}\``,
			"",
			"Se eliminarán **todos** los archivos del proyecto:",
			`- \`${proj.root.replace(/\\/g, "/")}\` (árbol completo)`,
			"- Entrada en `brain/Proyectos.md`",
			"- Flag de sesión activa (si aplica)",
		];

		if (dryRun) {
			lines.push("", "Re-ejecuta sin `--dry-run` para borrar.");
			out(lines.join("\n"));
			return;
		}

		try {
			rmSync(proj.root, { recursive: true, force: true });
			lines.push("", `✓ Directorio \`${proj.root}\` eliminado.`);
		} catch (e) {
			lines.push("", `✗ Error al borrar el directorio: ${String(e)}`);
			out(lines.join("\n"));
			return;
		}

		const removedFromBrain = removeProjectFromBrain(vault, slug);
		if (removedFromBrain) lines.push("✓ Entrada eliminada de `brain/Proyectos.md`.");

		// Clear active session flag if it belongs to this project.
		try {
			const flag = readFileSync(vault.sessionFlagPath, "utf-8");
			const parsed = JSON.parse(flag) as { projectSlug?: string };
			if (parsed.projectSlug === slug) {
				unlinkSync(vault.sessionFlagPath);
				lines.push("✓ Flag de sesión activa limpiado.");
			}
		} catch {
			/* noop */
		}

		lines.push("", `Proyecto \`${slug}\` eliminado del vault de manera completa.`);
		out(lines.join("\n"));
		return;
	}

	// Default behavior: purge recursive/contaminated session files.
	const candidates = [
		...listMdRecursive(proj.sessionsActive),
		...listMdRecursive(proj.sessionsArchive),
	];
	if (candidates.length === 0) {
		out(`# /dm-purge\n\nProyecto \`${slug}\` no tiene sesiones.`);
		return;
	}

	const toDelete: string[] = [];
	for (const f of candidates) {
		try {
			const content = readFileSync(f, "utf-8");
			if (all || looksRecursive(content)) toDelete.push(f);
		} catch {
			/* skip unreadable */
		}
	}

	if (toDelete.length === 0) {
		out(
			`# /dm-purge\n\nProyecto \`${slug}\`: ${candidates.length} sesiones revisadas, ninguna parece recursiva.`,
		);
		return;
	}

	const lines = [
		`# /dm-purge${dryRun ? " (dry-run)" : ""}`,
		"",
		`Proyecto: \`${slug}\``,
		`Sesiones marcadas para borrado${all ? " (--all forzado)" : " (recursivas)"}: **${toDelete.length}** de ${candidates.length}`,
		"",
	];
	for (const f of toDelete) {
		lines.push(`- ${f.replace(vault.root, "<vault>").replace(/\\/g, "/")}`);
	}

	if (dryRun) {
		lines.push("", "Re-ejecuta sin `--dry-run` para borrar.");
		out(lines.join("\n"));
		return;
	}

	let removed = 0;
	for (const f of toDelete) {
		try {
			unlinkSync(f);
			removed++;
		} catch {
			/* noop */
		}
		const backup = backupPathFor(f);
		if (existsSync(backup)) {
			try {
				unlinkSync(backup);
			} catch {
				/* noop */
			}
		}
	}

	// Also clear the active-session flag if it points at a purged file.
	try {
		const flag = readFileSync(vault.sessionFlagPath, "utf-8");
		const parsed = JSON.parse(flag) as { path?: string };
		if (parsed.path && toDelete.includes(parsed.path)) {
			unlinkSync(vault.sessionFlagPath);
			lines.push("", "Flag de sesión activa limpiado.");
		}
	} catch {
		/* noop */
	}

	lines.push("", `✓ Borrados ${removed} archivo(s) (más sus \`.original.md\` adjuntos).`);
	out(lines.join("\n"));
}

function cmdConfig(argv: readonly string[]): void {
	const vault = vaultPaths();
	const cfg = loadConfig(vault);
	if (argv.length === 0) {
		out(`# /dm-config\n\n\`\`\`json\n${JSON.stringify(cfg, null, 2)}\n\`\`\``);
		return;
	}
	const set = pickArg(argv, "--set");
	if (set) {
		const eq = set.indexOf("=");
		if (eq < 0) { out("Uso: `/dm-config --set key=value`"); return; }
		const k = set.slice(0, eq).trim();
		const v = set.slice(eq + 1).trim();
		(cfg as Record<string, unknown>)[k] = v;
		saveConfig(cfg, vault);
		out(`# /dm-config\n\n✓ \`${k}\` = \`${v}\``);
	}
}

// ---------- kg subcommand ----------

async function cmdKg(argv: readonly string[]): Promise<void> {
	const cwd = pickArg(argv, "--cwd") ?? process.env["CLAUDE_PROJECT_DIR"] ?? process.cwd();
	const maxFiles = parseInt(pickArg(argv, "--max-files") ?? "10000", 10);
	const vault = vaultPaths();
	const slug = slugifyProject(basename(cwd));
	const proj = projectPaths(vault, slug);

	const { generate } = await import("../lib/kg/index.ts");
	const result = await generate({ cwd, out: proj.knowledgeGraph, slug, maxFiles });

	if (!result.ok) {
		out(`## Knowledge Graph\n\n> ⚠ Falló: ${result.reason}`);
		return;
	}
	const partial = result.partial ? " *(parcial)*" : "";
	out(
		`## Knowledge Graph${partial}\n\n` +
		`- Archivos: ${result.stats.files} · Nodos: ${result.stats.nodes} · Aristas: ${result.stats.edges}\n` +
		`- Comunidades sig.: ${result.stats.significantCommunities} · Huérfanos: ${result.stats.isolated}\n` +
		`- \`${proj.knowledgeGraph}/GRAPH.md\` — reporte completo\n` +
		`- \`${proj.claudeContextPath}\` — wenyan para agente`,
	);
}

// ---------- dispatcher ----------

async function main(): Promise<void> {
	const [, , sub, ...rest] = process.argv;
	switch (sub) {
		case "init": return cmdInit(rest);
		case "kg": return cmdKg(rest);
		case "status": return cmdStatus();
		case "search": return cmdSearch(rest);
		case "compress": return cmdCompress(rest);
		case "decompress": return cmdDecompress(rest);
		case "wrap": return cmdWrap();
		case "recall": return cmdRecall(rest);
		case "vault-open": return cmdVaultOpen();
		case "refresh-index": return cmdRefreshIndex();
		case "config": return cmdConfig(rest);
		case "purge": return cmdPurge(rest);
		case "--help":
		case undefined:
			out(`Uso: dm-cli <subcomando> [args]\n\nSubcomandos:\n  init, kg, status, search, compress, decompress, wrap,\n  recall, vault-open, refresh-index, config, purge`);
			return;
		default:
			out(`Subcomando desconocido: ${sub}`);
			process.exit(1);
	}
}

main().then(
	() => process.exit(0),
	(err) => {
		process.stderr.write(`dm-cli error: ${err instanceof Error ? err.message : String(err)}\n`);
		process.exit(1);
	},
);
