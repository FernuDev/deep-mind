/**
 * Vault bootstrap.
 *
 * First-run wizard: creates the vault directory tree, writes default
 * brain/ seed files, copies templates, and persists config + manifest.
 * Idempotent — safe to call repeatedly. Never overwrites user content.
 */

import { existsSync, writeFileSync, copyFileSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ensureDir } from "./fs-utils.ts";
import { vaultPaths, type VaultPaths } from "./paths.ts";
import { loadConfig, saveConfig, effectiveConfig } from "./config.ts";
import { loadManifest, saveManifest, DEFAULT_MANIFEST, MANIFEST_VERSION } from "./manifest.ts";
import { migrateVaultIfNeeded } from "./migrate.ts";

const BRAIN_SEEDS: Record<string, string> = {
	"Brujula.md": `---
date: ${new Date().toISOString().slice(0, 10)}
type: brain
description: Goals y foco actual del usuario. Cargado en cada SessionStart.
---

# Brújula

> Edita este archivo con tus goals y foco actual. deep-mind lo carga en
> cada SessionStart para anclar al agente en lo que realmente importa.

## Goals (este trimestre)

- (placeholder) Define aquí tus 1–3 objetivos principales.

## Foco actual

- (placeholder) En qué proyecto estás trabajando ahora mismo.

## Contexto que el agente debe saber siempre

- (placeholder) Tu rol, tu equipo, tus restricciones, tus preferencias.
`,

	"Proyectos.md": `---
date: ${new Date().toISOString().slice(0, 10)}
type: brain
description: MOC (Map of Content) de proyectos registrados con /dm-init.
---

# Proyectos

Cada proyecto registrado aparece como wikilink. \`/dm-init\` añade entradas
automáticamente.

## Activos

- (vacío — registra un proyecto con \`/dm-init\`)

## Archivados

- (vacío)
`,

	"Decisiones.md": `---
date: ${new Date().toISOString().slice(0, 10)}
type: brain
description: Log central de decisiones cross-proyecto. Cada entrada es un wikilink a notes/decisions/<proyecto>/.
---

# Decisiones

Decisiones técnicas y de producto que merecen recordarse cross-proyecto.

## Por fecha

- (vacío)
`,

	"Patrones.md": `---
date: ${new Date().toISOString().slice(0, 10)}
type: brain
description: Patrones recurrentes observados en el trabajo del usuario.
---

# Patrones

Patrones técnicos, de proceso o de gente que se repiten y vale capturar.

- (vacío)
`,

	"Tropiezos.md": `---
date: ${new Date().toISOString().slice(0, 10)}
type: brain
description: Cosas que salieron mal y por qué. Memoria contra repetir errores.
---

# Tropiezos

- (vacío)
`,

	"Memorias.md": `---
date: ${new Date().toISOString().slice(0, 10)}
type: brain
description: Índice de topics de memoria. Apunta a otros archivos de brain/ y a notes/.
---

# Memorias

Índice de topics. No almacena contenido — apunta a otros archivos.

## Por topic

- (vacío)
`,

	"Habilidades.md": `---
date: ${new Date().toISOString().slice(0, 10)}
type: brain
description: Workflows custom y slash commands del usuario.
---

# Habilidades

Workflows personales y comandos slash custom.

- (vacío)
`,
};

const TEMPLATES: Record<string, string> = {
	"Sesion.md": `---
date: {{date}}
project: {{project}}
duration_min: 0
compressed: false
type: session
tags: []
---

# Sesión {{id}}

## Notas

`,

	"Decision.md": `---
date: {{date}}
project: {{project}}
status: proposed
type: decision
tags: []
---

# {{title}}

## Contexto

## Opciones consideradas

## Decisión

## Consecuencias
`,

	"Tropiezo.md": `---
date: {{date}}
project: {{project}}
severity: medium
type: gotcha
tags: []
---

# {{title}}

## Síntoma

## Causa raíz

## Fix

## Cómo evitarlo a futuro
`,

	"Patron.md": `---
date: {{date}}
scope: project
type: pattern
tags: []
---

# {{title}}

## Cuándo aplica

## Cómo se ve

## Por qué funciona
`,

	"Proyecto.md": `---
date: {{date}}
slug: {{slug}}
type: project
tags: []
---

# {{name}}

## Qué es

## Goals

## Stack

## Links

- Repo:
- Docs:
`,
};

export type BootstrapResult = {
	created: boolean;
	wizardPending: boolean;
	vaultPath: string;
	created_paths: string[];
};

export function bootstrapVault(
	vault: VaultPaths = vaultPaths(),
): BootstrapResult {
	const created_paths: string[] = [];
	const wasNew = !existsSync(vault.root);

	// Run one-shot migration before creating/checking seeds.
	if (existsSync(vault.root)) {
		const existingManifest = loadManifest(vault);
		if (existingManifest.version !== MANIFEST_VERSION) {
			try { migrateVaultIfNeeded(vault); } catch { /* best effort */ }
		}
	}

	// Create directory tree.
	const dirs = [
		vault.root,
		vault.brain,
		vault.projects,
		vault.people,
		vault.org,
		vault.reference,
		vault.templates,
		vault.meta,
	];
	for (const d of dirs) {
		if (!existsSync(d)) {
			ensureDir(d);
			created_paths.push(d);
		}
	}

	// Seed brain/ files (only if missing).
	for (const [name, content] of Object.entries(BRAIN_SEEDS)) {
		const p = join(vault.brain, name);
		if (!existsSync(p)) {
			writeFileSync(p, content, "utf-8");
			created_paths.push(p);
		}
	}

	// Copy templates (only if missing).
	for (const [name, content] of Object.entries(TEMPLATES)) {
		const p = join(vault.templates, name);
		if (!existsSync(p)) {
			writeFileSync(p, content, "utf-8");
			created_paths.push(p);
		}
	}

	// Manifest (always overwrite — versioned, source of truth in code).
	const manifest = loadManifest(vault);
	if (manifest.version !== DEFAULT_MANIFEST.version || !existsSync(vault.manifestPath)) {
		saveManifest(vault, DEFAULT_MANIFEST);
		if (!created_paths.includes(vault.manifestPath)) {
			created_paths.push(vault.manifestPath);
		}
	}

	// Config (preserve user fields, fill defaults).
	const cfg = loadConfig(vault);
	const wizardPending = !cfg.wizard_completed;
	if (!existsSync(vault.configPath)) {
		const initial = {
			...effectiveConfig({}),
			vault_path: vault.root,
			installed_at: new Date().toISOString(),
			wizard_completed: false,
		};
		saveConfig(initial, vault);
		created_paths.push(vault.configPath);
	}

	// Vault README so it's discoverable when opened in Obsidian.
	const readme = join(vault.root, "README.md");
	if (!existsSync(readme)) {
		writeFileSync(readme, defaultVaultReadme(), "utf-8");
		created_paths.push(readme);
	}

	return { created: wasNew, wizardPending, vaultPath: vault.root, created_paths };
}

function defaultVaultReadme(): string {
	return `---
date: ${new Date().toISOString().slice(0, 10)}
type: vault-readme
---

# deep-mind vault

Este es tu **segundo cerebro** gestionado por el plugin
[deep-mind](https://github.com/fernudev/deep-mind) para Claude Code.

## Estructura

- \`brain/\` — memoria viva cross-proyecto. Edítala libremente.
- \`projects/<slug>/\` — uno por proyecto registrado con \`/dm-init\`.
- \`templates/\` — plantillas con frontmatter.
- \`.deep-mind/\` — metadata, config e índice. No edites a mano.

## Cómo usarlo

1. Abre este directorio como **vault de Obsidian** (opcional, también funciona como markdown plano).
2. En cada proyecto donde quieras memoria persistente, corre \`/dm-init\`.
3. Trabaja normal. deep-mind registra y comprime cada sesión automáticamente.

## Comandos disponibles dentro de Claude Code

- \`/dm-status\` — estado del vault.
- \`/dm-search <q>\` — búsqueda BM25.
- \`/dm-recall <proyecto>\` — carga contexto de otro proyecto.
- \`/dm-wrap\` — cierra la sesión manualmente.
- \`/dm-vault open\` — abre este vault en Obsidian.
- \`/dm-init\` — registra el proyecto y genera el knowledge graph.
`;
}

/**
 * Returns true if the vault has been bootstrapped at least once
 * (manifest exists). Used by SessionStart to decide between wizard
 * and normal context injection.
 */
export function isBootstrapped(vault: VaultPaths = vaultPaths()): boolean {
	return existsSync(vault.manifestPath) && existsSync(vault.brain);
}

/**
 * The wizard is "pending" until the user runs `/dm-init` for the first
 * time or explicitly marks `wizard_completed = true` via configuration.
 * This lets us nudge the user once with setup instructions on first
 * SessionStart without blocking the agent.
 */
export function isWizardPending(vault: VaultPaths = vaultPaths()): boolean {
	const cfg = loadConfig(vault);
	return !cfg.wizard_completed;
}

export function markWizardCompleted(vault: VaultPaths = vaultPaths()): void {
	const cfg = loadConfig(vault);
	cfg.wizard_completed = true;
	saveConfig(cfg, vault);
}

// Helpers for /dm-status to inspect what was created.
export function listVaultBrainFiles(vault: VaultPaths): string[] {
	if (!existsSync(vault.brain)) return [];
	try {
		return readdirSync(vault.brain).filter((f) => f.endsWith(".md")).sort();
	} catch {
		return [];
	}
}

// Re-export for convenience.
export { defaultVaultReadme };

// Allow lib/bootstrap.ts to be invoked directly for manual seeding.
if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}`) {
	const r = bootstrapVault();
	process.stdout.write(JSON.stringify(r, null, 2) + "\n");
}

// Suppress unused-import warning when readFileSync isn't used directly.
void readFileSync;
