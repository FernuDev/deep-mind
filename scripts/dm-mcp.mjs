#!/usr/bin/env node
/**
 * Local MCP server for deep-mind — pure JSON-RPC 2.0 over stdio,
 * NO SDK dependency. Implements the minimal surface MCP clients need:
 *
 *   - initialize
 *   - tools/list
 *   - tools/call  (delegates to handlers below)
 *   - notifications/initialized (no-op ack)
 *   - shutdown   (no-op, exit cleanly when stdin closes)
 *
 * Tools exposed:
 *   - dm__query           : BM25 search the vault
 *   - dm__get             : read a vault note by path or rel-path
 *   - dm__list_brain      : list `brain/` files with descriptions
 *   - dm__recent_sessions : N most recent archived sessions of a project
 *   - dm__list_projects   : list projects registered in the vault
 *
 * Distributed as `.mjs` so it works even if the hook layer evolves —
 * MCP clients spawn this directly and stay on plain ESM.
 */

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, isAbsolute } from "node:path";
import { homedir } from "node:os";
import { createInterface } from "node:readline";

// ---- Helpers (subset of lib/, inlined to keep this file self-contained) ----

const DEFAULT_VAULT_DIRNAME = ".deep-mind";

function expandHome(p) {
	if (p.startsWith("~/") || p === "~") return join(homedir(), p.slice(1));
	return p;
}

function resolveVaultRoot() {
	const envv = process.env.DEEP_MIND_VAULT;
	if (envv && envv.trim()) return expandHome(envv.trim());
	const defaultRoot = join(homedir(), DEFAULT_VAULT_DIRNAME);
	const cfg = join(defaultRoot, ".deep-mind", "config.json");
	if (existsSync(cfg)) {
		try {
			const data = JSON.parse(readFileSync(cfg, "utf-8"));
			if (data && typeof data.vault_path === "string" && data.vault_path.trim()) {
				return expandHome(data.vault_path.trim());
			}
		} catch { /* noop */ }
	}
	return defaultRoot;
}

function vaultPaths() {
	const root = resolveVaultRoot();
	return {
		root,
		brain: join(root, "brain"),
		projects: join(root, "projects"),
		people: join(root, "people"),
		org: join(root, "org"),
		reference: join(root, "reference"),
		meta: join(root, ".deep-mind"),
		indexPath: join(root, ".deep-mind", "index.json"),
	};
}

function listMdRecursive(dir, maxDepth = 6) {
	const out = [];
	function walk(current, depth) {
		if (depth > maxDepth) return;
		let entries;
		try { entries = readdirSync(current, { withFileTypes: true }); }
		catch { return; }
		for (const e of entries) {
			const full = join(current, e.name);
			if (e.isDirectory()) walk(full, depth + 1);
			else if (e.isFile() && e.name.endsWith(".md")) out.push(full);
		}
	}
	if (existsSync(dir)) walk(dir, 0);
	return out.sort();
}

function parseFrontmatter(text) {
	if (!text) return {};
	const lines = text.split(/\r?\n/);
	if (lines[0]?.trim() !== "---") return {};
	let end = -1;
	for (let i = 1; i < lines.length; i++) {
		if (lines[i]?.trim() === "---") { end = i; break; }
	}
	if (end < 0) return {};
	const out = {};
	for (const ln of lines.slice(1, end)) {
		const l = ln.replace(/^\s+/, "");
		if (!l || l.startsWith("#")) continue;
		const idx = l.indexOf(":");
		if (idx < 0) continue;
		const k = l.slice(0, idx).trim();
		const v = l.slice(idx + 1).trim();
		out[k] = v;
	}
	return out;
}

function splitBody(text) {
	const lines = text.split(/\r?\n/);
	if (lines[0]?.trim() !== "---") return text;
	for (let i = 1; i < lines.length; i++) {
		if (lines[i]?.trim() === "---") return lines.slice(i + 1).join("\n");
	}
	return text;
}

// ---- BM25 search (loads pre-built index) ----

function loadIndex(vault) {
	if (!existsSync(vault.indexPath)) return null;
	try { return JSON.parse(readFileSync(vault.indexPath, "utf-8")); }
	catch { return null; }
}

const STOPWORDS = new Set([
	"the","a","an","of","to","in","on","and","or","but","is","are","was",
	"were","be","been","being","as","at","by","for","from","into","with",
	"this","that","these","those","it","its","if","then","else","so","do",
	"el","la","los","las","un","una","unos","unas","de","del","al","y","o",
	"pero","que","si","no","es","son","ser","en","con","por","para","como",
	"su","sus","este","esta","ese","esa","lo","le","se",
]);
const CJK_RE = /[　-〿぀-ゟ゠-ヿ㐀-䶿一-鿿가-힯豈-﫿＀-￯]/;

function tokenize(text) {
	if (!text) return [];
	const out = [];
	const parts = String(text).toLowerCase().split(/[\s\-_/\\.,;:!?"'()\[\]{}<>=+*&%$#@~`|^\n\r\t]+/);
	for (const p of parts) {
		if (!p) continue;
		if (CJK_RE.test(p)) {
			for (const ch of p) if (CJK_RE.test(ch)) out.push(ch);
			continue;
		}
		if (p.length < 2) continue;
		if (STOPWORDS.has(p)) continue;
		if (/^\d+$/.test(p)) continue;
		out.push(p);
	}
	return out;
}

function bm25Search(idx, query, topK = 10) {
	const terms = tokenize(query);
	if (terms.length === 0 || idx.docs.length === 0) return [];
	const N = idx.docs.length;
	const scores = new Float64Array(N);
	const K1 = 1.5, B = 0.75;
	for (const t of terms) {
		const postings = idx.postings[t];
		if (!postings) continue;
		const df = postings.length;
		const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
		for (const [docIdx, tf] of postings) {
			const docLen = idx.docs[docIdx].tokenCount;
			const norm = 1 - B + B * (docLen / Math.max(idx.avgLen, 1));
			scores[docIdx] += idf * ((tf * (K1 + 1)) / (tf + K1 * norm));
		}
	}
	const hits = [];
	for (let i = 0; i < N; i++) if (scores[i] > 0) hits.push({ doc: idx.docs[i], score: scores[i] });
	hits.sort((a, b) => b.score - a.score);
	return hits.slice(0, topK);
}

// ---- Tool implementations ----

function toolQuery({ query, top_k = 10 }) {
	const vault = vaultPaths();
	const idx = loadIndex(vault);
	if (!idx) {
		return {
			content: [{ type: "text", text: "Índice BM25 no construido. Corre `/dm-search` o reabre Claude Code para que el SessionStart hook lo cree." }],
		};
	}
	if (!query || typeof query !== "string") {
		return { content: [{ type: "text", text: "Falta `query`." }], isError: true };
	}
	const hits = bm25Search(idx, query, Math.max(1, Math.min(50, Number(top_k) || 10)));
	if (hits.length === 0) {
		return { content: [{ type: "text", text: `Sin resultados para "${query}".` }] };
	}
	const lines = [`Top ${hits.length} resultados para "${query}":`, ""];
	for (const h of hits) {
		lines.push(`- score=${h.score.toFixed(2)} · \`${h.doc.rel}\``);
		if (h.doc.excerpt) lines.push(`  ${h.doc.excerpt}`);
	}
	return { content: [{ type: "text", text: lines.join("\n") }] };
}

function toolGet({ path }) {
	const vault = vaultPaths();
	if (!path || typeof path !== "string") {
		return { content: [{ type: "text", text: "Falta `path`." }], isError: true };
	}
	const abs = isAbsolute(path) ? path : join(vault.root, path);
	if (!existsSync(abs)) {
		return { content: [{ type: "text", text: `No existe: ${path}` }], isError: true };
	}
	// Refuse paths outside the vault.
	const rel = relative(vault.root, abs);
	if (rel.startsWith("..") || isAbsolute(rel)) {
		return { content: [{ type: "text", text: "Ruta fuera del vault — rechazado." }], isError: true };
	}
	try {
		const text = readFileSync(abs, "utf-8");
		return { content: [{ type: "text", text }] };
	} catch (e) {
		return { content: [{ type: "text", text: `Error: ${e.message}` }], isError: true };
	}
}

function toolListBrain() {
	const vault = vaultPaths();
	if (!existsSync(vault.brain)) return { content: [{ type: "text", text: "brain/ no existe (vault no inicializado)." }] };
	const files = readdirSync(vault.brain).filter((f) => f.endsWith(".md")).sort();
	const lines = [];
	for (const f of files) {
		try {
			const fm = parseFrontmatter(readFileSync(join(vault.brain, f), "utf-8"));
			lines.push(`- ${f}${fm.description ? ` — ${fm.description}` : ""}`);
		} catch {
			lines.push(`- ${f}`);
		}
	}
	return { content: [{ type: "text", text: lines.join("\n") || "(brain/ vacío)" }] };
}

function toolRecentSessions({ project, n = 5 }) {
	const vault = vaultPaths();
	if (!project) return { content: [{ type: "text", text: "Falta `project`." }], isError: true };
	const archive = join(vault.projects, String(project), "sessions", "archive");
	if (!existsSync(archive)) return { content: [{ type: "text", text: `Sin archivo para proyecto "${project}".` }] };
	const files = listMdRecursive(archive)
		.map((p) => { try { return { p, mtime: statSync(p).mtimeMs }; } catch { return { p, mtime: 0 }; } })
		.sort((a, b) => b.mtime - a.mtime)
		.slice(0, Math.max(1, Math.min(20, Number(n) || 5)));
	if (files.length === 0) return { content: [{ type: "text", text: `Sin sesiones archivadas para "${project}".` }] };
	const blocks = [];
	for (const { p } of files) {
		try {
			const text = readFileSync(p, "utf-8");
			const fm = parseFrontmatter(text);
			const body = splitBody(text).trim();
			const head = `## ${fm.date || "?"} · ${p.split(/[\\/]/).pop()}${fm.compressed === "true" ? " [wenyan]" : ""}`;
			blocks.push(`${head}\n\n${body}`);
		} catch { /* skip */ }
	}
	return { content: [{ type: "text", text: blocks.join("\n\n---\n\n") }] };
}

function toolListProjects() {
	const vault = vaultPaths();
	if (!existsSync(vault.projects)) return { content: [{ type: "text", text: "Sin proyectos registrados." }] };
	const dirs = readdirSync(vault.projects, { withFileTypes: true })
		.filter((d) => d.isDirectory())
		.map((d) => d.name)
		.sort();
	if (dirs.length === 0) return { content: [{ type: "text", text: "Sin proyectos registrados. Corre `/dm-init` en uno." }] };
	return { content: [{ type: "text", text: dirs.map((d) => `- ${d}`).join("\n") }] };
}

const TOOL_REGISTRY = {
	dm__query: {
		description: "Búsqueda BM25 en el vault. Devuelve top-K con score y excerpt.",
		inputSchema: {
			type: "object",
			properties: {
				query: { type: "string", description: "Pregunta o keywords." },
				top_k: { type: "integer", description: "Cantidad de resultados (default 10).", default: 10 },
			},
			required: ["query"],
		},
		handler: toolQuery,
	},
	dm__get: {
		description: "Lee una nota del vault por path absoluto o relativo a la raíz del vault. Refusa paths fuera del vault.",
		inputSchema: {
			type: "object",
			properties: { path: { type: "string", description: "Path absoluto o relativo." } },
			required: ["path"],
		},
		handler: toolGet,
	},
	dm__list_brain: {
		description: "Lista archivos de `brain/` con sus descripciones (frontmatter).",
		inputSchema: { type: "object", properties: {} },
		handler: toolListBrain,
	},
	dm__recent_sessions: {
		description: "Devuelve las N sesiones archivadas más recientes de un proyecto (típicamente comprimidas en wenyan).",
		inputSchema: {
			type: "object",
			properties: {
				project: { type: "string", description: "Slug del proyecto." },
				n: { type: "integer", default: 5 },
			},
			required: ["project"],
		},
		handler: toolRecentSessions,
	},
	dm__list_projects: {
		description: "Lista proyectos registrados en el vault.",
		inputSchema: { type: "object", properties: {} },
		handler: toolListProjects,
	},
};

// ---- JSON-RPC plumbing ----

function send(message) {
	process.stdout.write(JSON.stringify(message) + "\n");
}

function reply(id, result) {
	send({ jsonrpc: "2.0", id, result });
}

function replyError(id, code, message) {
	send({ jsonrpc: "2.0", id, error: { code, message } });
}

function handleRequest(req) {
	const { id, method, params } = req;
	switch (method) {
		case "initialize": {
			reply(id, {
				protocolVersion: "2024-11-05",
				capabilities: { tools: {} },
				serverInfo: { name: "deep-mind", version: "0.1.0" },
			});
			return;
		}
		case "notifications/initialized":
			// No response for notifications.
			return;
		case "tools/list": {
			const tools = Object.entries(TOOL_REGISTRY).map(([name, def]) => ({
				name,
				description: def.description,
				inputSchema: def.inputSchema,
			}));
			reply(id, { tools });
			return;
		}
		case "tools/call": {
			const { name, arguments: args } = params || {};
			const tool = TOOL_REGISTRY[name];
			if (!tool) {
				replyError(id, -32601, `Tool desconocido: ${name}`);
				return;
			}
			try {
				const result = tool.handler(args || {});
				reply(id, result);
			} catch (e) {
				reply(id, {
					content: [{ type: "text", text: `Error: ${e.message}` }],
					isError: true,
				});
			}
			return;
		}
		case "shutdown":
			reply(id, null);
			process.exit(0);
		case "ping":
			reply(id, {});
			return;
		default:
			if (id !== undefined) replyError(id, -32601, `Método no soportado: ${method}`);
	}
}

const rl = createInterface({ input: process.stdin });
rl.on("line", (line) => {
	const trimmed = line.trim();
	if (!trimmed) return;
	let req;
	try { req = JSON.parse(trimmed); }
	catch { return; }
	if (req && typeof req === "object") handleRequest(req);
});
rl.on("close", () => process.exit(0));
