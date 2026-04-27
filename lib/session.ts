/**
 * Session-id and active-session helpers.
 *
 * One session = one file under `projects/<slug>/sessions/active/`.
 * The session id is also written as a flag file inside the vault meta
 * dir so PostToolUse, PreCompact, Stop hooks all know which file to
 * append to / compress.
 */

import { existsSync, unlinkSync, appendFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { debug } from "./hook-io.ts";
import { readTextSafe, writeTextAtomic, ensureDir } from "./fs-utils.ts";
import { safeWriteFlag } from "./safe-write.ts";
import { withFrontmatter, type Frontmatter } from "./frontmatter.ts";
import type { ProjectPaths } from "./paths.ts";
import type { VaultPaths } from "./paths.ts";

export type ActiveSession = {
	readonly id: string;
	readonly projectSlug: string;
	readonly path: string;
	readonly startedAt: string;
};

/**
 * Returns the flag file path for a specific Claude Code process.
 * Using process.ppid isolates concurrent sessions (different windows)
 * and sequential sessions (same window, reuses the same PPID slot which
 * gets overwritten cleanly on each SessionStart).
 */
export function ppidFlagPath(vault: VaultPaths, ppid: number = process.ppid): string {
	return join(vault.meta, `.session-active-${ppid}`);
}

/**
 * Deletes flag files whose parent Claude Code process is no longer alive.
 * Prevents accumulation of stale flags after crashes or forced kills.
 */
export function cleanupStaleFlagFiles(vault: VaultPaths): void {
	const metaDir = vault.meta;
	if (!existsSync(metaDir)) return;
	let entries: string[];
	try {
		entries = readdirSync(metaDir);
	} catch {
		return;
	}
	for (const entry of entries) {
		if (!entry.startsWith(".session-active-")) continue;
		const pidStr = entry.slice(".session-active-".length);
		const pid = parseInt(pidStr, 10);
		if (Number.isNaN(pid) || pid <= 0) continue;
		if (pid === process.ppid) continue; // current session — leave alone
		let alive = false;
		try {
			process.kill(pid, 0); // signal 0 = check existence, no actual signal
			alive = true;
		} catch {
			alive = false;
		}
		if (!alive) {
			try {
				unlinkSync(join(metaDir, entry));
				debug(`session: removed stale flag for dead PID ${pid}`);
			} catch {
				/* best effort */
			}
		}
	}
}

function pad(n: number): string {
	return n.toString().padStart(2, "0");
}

export function makeSessionId(now: Date = new Date()): string {
	return (
		`${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
		`-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
	);
}

function sessionFlagJSON(s: ActiveSession): string {
	return JSON.stringify(s, null, 2);
}

export function writeActiveSession(
	vault: VaultPaths,
	session: ActiveSession,
	flagPath: string = vault.sessionFlagPath,
): boolean {
	return safeWriteFlag(flagPath, sessionFlagJSON(session));
}

export function readActiveSession(
	vault: VaultPaths,
	flagPath: string = vault.sessionFlagPath,
): ActiveSession | null {
	const raw = readTextSafe(flagPath);
	if (!raw) return null;
	try {
		const parsed = JSON.parse(raw) as ActiveSession;
		if (!parsed.id || !parsed.path) return null;
		return parsed;
	} catch {
		return null;
	}
}

export function clearActiveSession(
	vault: VaultPaths,
	flagPath: string = vault.sessionFlagPath,
): void {
	try {
		if (existsSync(flagPath)) unlinkSync(flagPath);
	} catch {
		/* best effort */
	}
}

export function createSessionFile(
	project: ProjectPaths,
	id: string,
	now: Date = new Date(),
): string {
	ensureDir(project.sessionsActive);
	const path = join(project.sessionsActive, `${id}.md`);
	const fm: Frontmatter = {
		date: now.toISOString().slice(0, 10),
		project: project.slug,
		duration_min: 0,
		compressed: false,
		type: "session",
		started_at: now.toISOString(),
	};
	const body = `\n# Sesión ${id}\n\nProyecto: \`${project.slug}\`\nIniciada: ${now.toISOString()}\n\n---\n\n`;
	writeTextAtomic(path, withFrontmatter(fm, body));
	return path;
}

export function appendToSession(sessionPath: string, entry: string): boolean {
	try {
		appendFileSync(sessionPath, entry, "utf-8");
		return true;
	} catch {
		return false;
	}
}

export function archivePathFor(
	project: ProjectPaths,
	id: string,
	now: Date = new Date(),
): string {
	const year = now.getFullYear().toString();
	const month = pad(now.getMonth() + 1);
	const dir = join(project.sessionsArchive, year, month);
	ensureDir(dir);
	return join(dir, `${id}.md`);
}
