/**
 * Atomic, symlink-safe file writes.
 *
 * Writing to predictable user-owned paths (flag files, sentinels) without
 * O_NOFOLLOW reopens the symlink-clobber attack: a local attacker replaces
 * the path with a symlink pointing at a file the user can write to (e.g.
 * `~/.bashrc`) and our hook overwrites it.
 *
 * `safeWriteFlag` refuses to write if the target itself, or its immediate
 * parent, is a symlink. Falls back to atomic temp+rename with mode 0600.
 *
 * Adapted from caveman's hooks/caveman-config.js — same threat model,
 * pure TypeScript instead of CommonJS.
 */

import {
	openSync,
	writeSync,
	closeSync,
	renameSync,
	mkdirSync,
	lstatSync,
	readFileSync,
	constants,
	type PathLike,
} from "node:fs";
import { dirname, join, basename } from "node:path";

const NOFOLLOW: number =
	(constants as unknown as { O_NOFOLLOW?: number }).O_NOFOLLOW ?? 0;

function isSymlink(p: PathLike): boolean {
	try {
		return lstatSync(p).isSymbolicLink();
	} catch {
		return false;
	}
}

/**
 * Write `content` to `path` atomically, refusing if path or its parent
 * is a symlink. Uses mode 0600 (owner read/write only).
 *
 * Silent-fails by returning false on any FS error — never throws,
 * because hooks must not block the session over a dotfile.
 */
export function safeWriteFlag(path: string, content: string): boolean {
	try {
		const parent = dirname(path);
		if (isSymlink(parent)) return false;
		if (isSymlink(path)) return false;

		mkdirSync(parent, { recursive: true });

		const tmp = join(parent, `.${basename(path)}.${process.pid}.tmp`);
		const flags =
			constants.O_WRONLY |
			constants.O_CREAT |
			constants.O_TRUNC |
			NOFOLLOW;
		const fd = openSync(tmp, flags, 0o600);
		try {
			writeSync(fd, content);
		} finally {
			closeSync(fd);
		}
		renameSync(tmp, path);
		return true;
	} catch {
		return false;
	}
}

export function safeReadFlag(path: string): string | null {
	try {
		if (isSymlink(path)) return null;
		return readFileSync(path, "utf-8");
	} catch {
		return null;
	}
}
