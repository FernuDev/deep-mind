import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { migrateVaultIfNeeded } from "../lib/migrate.ts";
import type { VaultPaths } from "../lib/paths.ts";

function makeVault(root: string): VaultPaths {
	const brain = join(root, "brain");
	const templates = join(root, "templates");
	const projects = join(root, "projects");
	mkdirSync(brain, { recursive: true });
	mkdirSync(templates, { recursive: true });
	mkdirSync(projects, { recursive: true });
	return {
		root,
		brain,
		templates,
		projects,
		configPath: join(root, "config.json"),
		manifestPath: join(root, "manifest.json"),
		index: join(root, "index"),
		// Spanish paths (targets of migration)
		brujulaPath: join(brain, "Brujula.md"),
		proyectosPath: join(brain, "Proyectos.md"),
	} as unknown as VaultPaths;
}

test("migration — renames English brain seeds to Spanish", () => {
	const root = mkdtempSync(join(tmpdir(), "dm-migrate-"));
	try {
		const vault = makeVault(root);
		writeFileSync(join(vault.brain, "North Star.md"), "# North Star\n");
		writeFileSync(join(vault.brain, "Projects.md"), "# Projects\n");
		writeFileSync(join(vault.brain, "Skills.md"), "# Skills\n");
		writeFileSync(join(vault.brain, "Gotchas.md"), "# Gotchas\n");

		migrateVaultIfNeeded(vault);

		assert.ok(existsSync(join(vault.brain, "Brujula.md")), "Brujula.md created");
		assert.ok(existsSync(join(vault.brain, "Proyectos.md")), "Proyectos.md created");
		assert.ok(existsSync(join(vault.brain, "Habilidades.md")), "Habilidades.md created");
		assert.ok(existsSync(join(vault.brain, "Tropiezos.md")), "Tropiezos.md created");
		assert.ok(!existsSync(join(vault.brain, "North Star.md")), "North Star.md removed");
		assert.ok(!existsSync(join(vault.brain, "Projects.md")), "Projects.md removed");
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("migration — renames English templates to Spanish", () => {
	const root = mkdtempSync(join(tmpdir(), "dm-migrate-"));
	try {
		const vault = makeVault(root);
		writeFileSync(join(vault.templates, "Session.md"), "# Session\n");
		writeFileSync(join(vault.templates, "Gotcha.md"), "# Gotcha\n");
		writeFileSync(join(vault.templates, "Pattern.md"), "# Pattern\n");
		writeFileSync(join(vault.templates, "Project.md"), "# Project\n");

		migrateVaultIfNeeded(vault);

		assert.ok(existsSync(join(vault.templates, "Sesion.md")), "Sesion.md created");
		assert.ok(existsSync(join(vault.templates, "Tropiezo.md")), "Tropiezo.md created");
		assert.ok(existsSync(join(vault.templates, "Patron.md")), "Patron.md created");
		assert.ok(existsSync(join(vault.templates, "Proyecto.md")), "Proyecto.md created");
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("migration — idempotent on second run", () => {
	const root = mkdtempSync(join(tmpdir(), "dm-migrate-"));
	try {
		const vault = makeVault(root);
		writeFileSync(join(vault.brain, "North Star.md"), "# North Star\n");

		migrateVaultIfNeeded(vault);
		migrateVaultIfNeeded(vault); // second run — must not throw

		assert.ok(existsSync(join(vault.brain, "Brujula.md")));
		assert.ok(!existsSync(join(vault.brain, "North Star.md")));
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("migration — does not overwrite existing Spanish file", () => {
	const root = mkdtempSync(join(tmpdir(), "dm-migrate-"));
	try {
		const vault = makeVault(root);
		// Both exist — should leave Spanish file untouched
		writeFileSync(join(vault.brain, "North Star.md"), "old content");
		writeFileSync(join(vault.brain, "Brujula.md"), "new content");

		migrateVaultIfNeeded(vault);

		const content = readFileSync(join(vault.brain, "Brujula.md"), "utf-8");
		assert.equal(content, "new content", "existing Spanish file must not be overwritten");
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("migration — deletes 0-byte stray community file", () => {
	const root = mkdtempSync(join(tmpdir(), "dm-migrate-"));
	try {
		const vault = makeVault(root);
		const stray = join(root, "_COMMUNITY_EstojanApp.tsx.md");
		writeFileSync(stray, ""); // 0-byte

		migrateVaultIfNeeded(vault);

		assert.ok(!existsSync(stray), "0-byte stray file removed");
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test("migration — fixes empty vault_path in config.json", () => {
	const root = mkdtempSync(join(tmpdir(), "dm-migrate-"));
	try {
		const vault = makeVault(root);
		writeFileSync(vault.configPath, JSON.stringify({ vault_path: "", version: "1.0.0" }));

		migrateVaultIfNeeded(vault);

		const cfg = JSON.parse(readFileSync(vault.configPath, "utf-8"));
		assert.equal(cfg.vault_path, root, "vault_path fixed to vault root");
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
