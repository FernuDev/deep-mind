/** Extension → language map and per-language exclusion config. */

export type LanguageDef = {
	exts: readonly string[];
	excludeDirs: readonly string[];
};

export const LANGUAGES: Record<string, LanguageDef> = {
	typescript: {
		exts: [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"],
		excludeDirs: ["node_modules", "dist", "build", ".next", ".turbo", "out", ".cache"],
	},
	python: {
		exts: [".py"],
		excludeDirs: ["__pycache__", ".venv", "venv", ".tox", "dist", "build", "site-packages"],
	},
	rust: {
		exts: [".rs"],
		excludeDirs: ["target"],
	},
	markdown: {
		exts: [".md", ".mdx"],
		excludeDirs: ["node_modules"],
	},
};

export const EXT_TO_LANG = new Map<string, string>(
	Object.entries(LANGUAGES).flatMap(([lang, def]) =>
		def.exts.map((ext) => [ext, lang] as [string, string]),
	),
);

export const ALWAYS_EXCLUDE = new Set([
	".git",
	"node_modules",
	"knowledge-graph",
	".deep-mind",
	".obsidian",
	"__pycache__",
	".venv",
	"venv",
	"target",
	"dist",
	"build",
	".next",
	".turbo",
	"out",
	"coverage",
	".nyc_output",
]);

export const MAX_FILE_BYTES = 256 * 1024;
export const DEFAULT_MAX_FILES = 10_000;
