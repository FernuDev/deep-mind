# Changelog

All notable changes to **deep-mind** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.1] - 2026-04-27

### Fixed
- **Recursión catastrófica del compresor.** Los workers que llamaban a `claude --print` lanzaban sesiones hijas que también activaban el plugin, generando una cadena infinita de sesiones donde cada nueva contenía el prompt del compresor como "input del usuario". Fix en dos capas: `lib/llm.ts` ahora pasa `DEEP_MIND_INTERNAL=1` al child; los 5 hooks salen silencio si esa env var está set.
- **`Stop` hook ya no emite `hookSpecificOutput`** — el schema de Claude Code lo rechazaba para `Stop`. El nudge a Claude vive ahora solo en `/dm-wrap.md` y la sección `## deep-mind` de CLAUDE.md.
- **Defensa en profundidad**: `lib/compress.ts` detecta archivos cuyo contenido parece prompt recursivo y los rechaza antes de llamar al LLM.

### Added
- `/dm-purge` — comando para limpiar sesiones contaminadas por la recursión. Soporta `--dry-run`, `--all`, `--project <slug>`.

## [Unreleased]

### Added
- Initial plugin scaffolding (manifest, marketplace, package).
- Five lifecycle hooks: SessionStart, UserPromptSubmit, PostToolUse, PreCompact, Stop.
- Wenyan compression engine (lite/full/ultra) with `.original` backup and validator.
- Multilingual prompt classifier (EN/ES/JA/KO/ZH).
- BM25 in-process index, JSON-backed (no SQLite, no external deps).
- Local MCP server (JSON-RPC stdio, no SDK) exposing `dm__query`, `dm__get`, `dm__list_brain`, `dm__recent_sessions`, `dm__list_projects`.
- Eight slash commands: `/dm-init`, `/dm-status`, `/dm-search`, `/dm-compress`, `/dm-decompress`, `/dm-wrap`, `/dm-recall`, `/dm-vault`.
- Vault wizard on first run.
- Templates: Session, Decision, Gotcha, Pattern, Project.

### Security
- Sensitive-path denylist refuses to compress files matching credential patterns.
- `safeWriteFlag` with `O_NOFOLLOW` and atomic rename for predictable user-owned paths.
