<div align="center">

```
██████╗ ███████╗███████╗██████╗       ███╗   ███╗██╗███╗   ██╗██████╗
██╔══██╗██╔════╝██╔════╝██╔══██╗      ████╗ ████║██║████╗  ██║██╔══██╗
██║  ██║█████╗  █████╗  ██████╔╝█████╗██╔████╔██║██║██╔██╗ ██║██║  ██║
██║  ██║██╔══╝  ██╔══╝  ██╔═══╝ ╚════╝██║╚██╔╝██║██║██║╚██╗██║██║  ██║
██████╔╝███████╗███████╗██║           ██║ ╚═╝ ██║██║██║ ╚████║██████╔╝
╚═════╝ ╚══════╝╚══════╝╚═╝           ╚═╝     ╚═╝╚═╝╚═╝  ╚═══╝╚═════╝
```

**Memoria persistente y ultra-comprimida para agentes de IA**

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node](https://img.shields.io/badge/Node-%3E%3D22.6-brightgreen?logo=node.js)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-blue?logo=typescript)](https://www.typescriptlang.org)
[![Version](https://img.shields.io/badge/version-0.1.2-purple)](CHANGELOG.md)
[![Claude Code](https://img.shields.io/badge/Claude_Code-Plugin-orange?logo=anthropic)](https://claude.ai/code)
[![Zero deps](https://img.shields.io/badge/runtime_deps-zero-success)](package.json)

</div>

---

> *Un segundo cerebro para tu agente. Cada sesión queda registrada, comprimida en escritura clásica china (**文言文**), y sintetizada para alimentar la siguiente. Sin Python. Sin SQLite. Sin SDKs.*

```
Sesión en bruto     ████████████████████████████████  ~3,000 tokens
wenyan-lite         ████████████████░░░░░░░░░░░░░░░░  ~1,500 tokens  (50% menos)
wenyan-full         ████████░░░░░░░░░░░░░░░░░░░░░░░░  ~450 tokens    (85% menos)
wenyan-ultra        ███░░░░░░░░░░░░░░░░░░░░░░░░░░░░░  ~300 tokens    (90% menos)
```

---

## ¿Por qué?

Los agentes de IA olvidan todo al cerrar la sesión. deep-mind resuelve esto con un vault Obsidian que crece con cada conversación:

- **El agente empieza cada sesión con contexto real** — goals, decisiones recientes, gotchas, últimas sesiones comprimidas.
- **El vault es tuyo, en Markdown plano.** Podés leerlo, editarlo, abrirlo en Obsidian, hacer git push.
- **Sin dependencias de runtime.** Un solo plugin, Node 22.6+, y ya.

> *"Procedural code owns the environment. The agent owns content."*

---

## Características

| | Capacidad | Detalle |
|---|---|---|
| 🧠 | **Memoria persistente** | Vault Obsidian con sesiones, notas, decisiones y gotchas indexados por BM25 |
| 文 | **Compresión wenyan** | 3 niveles (lite / full / ultra). Sin pérdida — cada archivo guarda su `.original.md` |
| 🗺️ | **Knowledge Graph** | Grafo del codebase en TypeScript puro: 4 lenguajes, Louvain, god-nodes, wenyan para el agente |
| 🔍 | **Búsqueda BM25** | Índice en-proceso, sin base de datos, busca notas y sesiones en milisegundos |
| 🔌 | **MCP Server** | Protocolo JSON-RPC stdio nativo — sin SDK, expone `dm__query`, `dm__get`, `dm__list_brain` |
| 🏷️ | **Clasificador multilingüe** | Detecta decisiones, gotchas, patrones, wins, blockers en ES/EN/JA/KO/ZH |
| 🔒 | **Seguro** | Denylist de paths sensibles, escritura atómica, defensa contra recursión de hooks |
| ⚡ | **Zero deps en runtime** | Compresión vía `claude --print` o `ANTHROPIC_API_KEY`. Sin pip, sin npm install obligatorio |

---

## Requisitos

- [Claude Code](https://claude.ai/code) ≥ 1.x
- Node.js ≥ 22.6 (viene con Claude Code)
- Nada más.

---

## Instalación

```bash
# Desde el marketplace (una sola línea)
claude plugin install deep-mind@deep-mind
```

La primera vez que abras Claude Code, deep-mind corre un wizard de configuración:

```
🧠 deep-mind — primer arranque
  ¿Ruta del vault? [~/.deep-mind]: _
  ¿Modo de compresión por defecto? [wenyan-full]: _
```

Para instalar desde fuente:

```bash
git clone https://github.com/FernuDev/deep-mind.git
# Añadir en ~/.claude/settings.json:
# "extraKnownMarketplaces": { "deep-mind": { "source": { "source": "directory", "path": "/ruta/al/repo" } } }
claude plugin install deep-mind@deep-mind
```

---

## Quick Start

```bash
# 1. Registrar el proyecto actual en el vault
/dm-init

# 2. Ver estado del vault y sesión activa
/dm-status

# 3. Buscar en la memoria
/dm-search "decisiones de arquitectura"

# 4. Generar/regenerar el knowledge graph del codebase
/dm-init   # el KG se genera automáticamente
```

Después de `/dm-init`, cada nueva sesión inyecta automáticamente:

```
### Brújula (goals)        ← brain/Brujula.md
### Brain (índice)         ← índice de notas vivas
### Codebase (wenyan)      ← knowledge graph ultra-comprimido
### Últimas 3 sesiones     ← wenyan-full, ~450 tokens c/u
### Decisiones recientes
### Gotchas recientes
```

---

## Ciclo de vida de una sesión

```mermaid
sequenceDiagram
    participant U as Usuario
    participant CC as Claude Code
    participant DM as deep-mind
    participant V as Vault

    CC->>DM: SessionStart
    DM->>V: Lee Brújula + últimas sesiones + KG wenyan
    DM-->>CC: Inyecta contexto (~2K tokens)

    loop Durante la sesión
        U->>CC: Prompt
        CC->>DM: UserPromptSubmit
        DM->>V: Registra + clasifica (decisión/gotcha/patrón...)
        CC->>DM: PostToolUse (si escribe en vault)
        DM->>V: Valida frontmatter + refresca índice BM25
    end

    CC->>DM: PreCompact
    DM->>V: Backup transcript → transcripts/

    CC->>DM: Stop
    DM->>V: Comprime sesión a wenyan-full → sessions/archive/
    DM-->>CC: Sugiere promover notas al brain/
```

---

## Estructura del vault

```
~/.deep-mind/
├── brain/                        ← Memoria viva, cross-proyecto
│   ├── Brujula.md                   Goals + foco actual (cargado en cada sesión)
│   ├── Proyectos.md                 MOC de proyectos registrados
│   ├── Decisiones.md                Log central de decisiones
│   ├── Patrones.md
│   ├── Tropiezos.md
│   ├── Habilidades.md
│   └── Memorias.md
│
├── projects/<slug>/              ← Uno por proyecto (crea /dm-init)
│   ├── <slug>.md                    Dashboard Obsidian del proyecto
│   ├── CLAUDE.md                    Contexto inyectado en Claude Code
│   ├── sessions/
│   │   ├── active/                  Sesión en curso (Markdown crudo)
│   │   └── archive/YYYY/MM/         Sesiones cerradas (wenyan-full)
│   ├── notes/
│   │   ├── decisions/               Decisiones durables (frontmatter validado)
│   │   ├── gotchas/                 Tropiezos y lecciones
│   │   └── patterns/                Patrones observados
│   ├── knowledge-graph/
│   │   ├── CLAUDE-CONTEXT.md        KG en wenyan para el agente
│   │   ├── GRAPH.md                 Reporte legible (español)
│   │   ├── graph.json               Datos crudos (nodos, aristas, comunidades)
│   │   └── obsidian/                Navegación en Obsidian
│   └── transcripts/                 Backups de PreCompact (rotados)
│
├── templates/                    ← Plantillas con frontmatter
│   ├── Sesion.md
│   ├── Decision.md
│   ├── Tropiezo.md
│   ├── Patron.md
│   └── Proyecto.md
│
└── .deep-mind/
    ├── vault-manifest.json
    ├── config.json
    └── index.json               ← Índice BM25
```

---

## Comandos

| Comando | Descripción |
|---|---|
| `/dm-init` | Registra el proyecto en el vault y genera el knowledge graph |
| `/dm-status` | Estado del vault, sesión activa, tamaño del índice BM25 |
| `/dm-search <consulta>` | Búsqueda semántica BM25 sobre todo el vault |
| `/dm-compress <archivo>` | Comprime a wenyan (guarda `.original.md`) |
| `/dm-decompress <archivo>` | Restaura desde el `.original.md` adyacente |
| `/dm-wrap` | Cierra sesión manualmente (igual que el hook Stop) |
| `/dm-recall <proyecto>` | Carga las últimas N sesiones de otro proyecto |
| `/dm-vault open` | Abre el vault en Obsidian |
| `/dm-purge` | Limpia sesiones, soporta `--dry-run`, `--drop`, `--all` |

---

## Niveles de compresión

| Nivel | Reducción | Cuándo usarlo |
|---|---|---|
| `wenyan-lite` | ~50% | Memoria caliente que el usuario también lee (`CLAUDE.md`, `brain/`) |
| `wenyan-full` | ~75–85% | Archivos de sesión, notas de baja consulta |
| `wenyan-ultra` | ~90% | Memoria fría, referencia ocasional |

El formato **wenyan-full** (文言文) usa marcadores clásicos del chino literario — la escritura con mayor densidad semántica por token de la historia. Ejemplo real de un KG generado:

```
項：deep-mind 語：markdown·typescript 文：63 節：359 結：350 族：48
要：scripts/dm-cli.ts·lib/session.ts·lib/paths.ts
族甲：kg 核·12節·凝0.17 → lib/kg/render.ts
族乙：lib 核·11節·凝0.18 → lib/bm25.ts
孤：295節 連≤1
```

---

## Knowledge Graph

`/dm-init` genera un grafo completo del codebase en TypeScript puro — sin Python, sin herramientas externas:

```
Detección de archivos → Extracción de símbolos → Grafo → Louvain → Centralidad → Render
     (4 lenguajes)       (regex, ~150 LOC c/u)   (Map)   (puro TS)   (degree)   (wenyan)
```

**Lenguajes soportados:** TypeScript · Python · Rust · Markdown

**Salidas en `knowledge-graph/`:**

| Archivo | Formato | Para quién |
|---|---|---|
| `CLAUDE-CONTEXT.md` | Wenyan-full (≤15 líneas) | Agente — inyectado en cada sesión |
| `GRAPH.md` | Markdown español | Humano — resumen legible |
| `graph.json` | JSON schema v1 | Herramientas — nodos, aristas, comunidades |
| `obsidian/` | Markdown + wikilinks | Obsidian — navegación visual |

---

## Configuración

El archivo `~/.deep-mind/.deep-mind/config.json` controla el comportamiento del plugin:

| Clave | Default | Descripción |
|---|---|---|
| `vault_path` | `~/.deep-mind` | Ruta del vault |
| `default_mode` | `wenyan-full` | Modo de compresión por defecto |
| `archive_mode` | `wenyan-full` | Modo para archivos de sesión |
| `engine` | `auto` | Motor LLM (`auto` / `anthropic`) |
| `model` | `claude-sonnet-4-6` | Modelo para compresión |
| `session_log_retention` | `50` | Sesiones máximas en archive/ por proyecto |
| `transcript_retention` | `30` | Días de retención de transcripts |
| `context_inject_max_tokens` | `2000` | Cap de tokens inyectados en SessionStart |
| `silent_classifier` | `false` | Suprimir logs del clasificador |

```bash
/dm-config --set default_mode=wenyan-ultra
/dm-config --set model=claude-opus-4-7
```

---

## Arquitectura interna

```
deep-mind/
├── hooks/                    Lifecycle hooks (Node scripts, ~invocados por Claude Code)
│   ├── session-start.ts      Inyecta contexto al inicio de sesión
│   ├── user-prompt.ts        Clasifica + registra cada prompt
│   ├── post-write.ts         Valida frontmatter + refresca BM25
│   ├── pre-compact.ts        Backup transcript antes de compactación
│   └── stop.ts               Archiva + comprime la sesión al cerrar
│
├── lib/                      Módulos reutilizables
│   ├── kg/                   Knowledge Graph (puro TS, zero deps)
│   │   ├── index.ts          API pública: generate(opts)
│   │   ├── louvain.ts        Detección de comunidades (Louvain)
│   │   ├── extractors/       TypeScript · Python · Rust · Markdown
│   │   └── render.ts         Salidas: JSON, Markdown, wenyan
│   ├── bm25.ts               Motor de búsqueda BM25
│   ├── compress.ts           Motor wenyan (lite/full/ultra)
│   ├── migrate.ts            Migración idempotente del vault
│   └── ...
│
├── scripts/
│   └── dm-cli.ts             CLI interno usado por los comandos
│
└── commands/                 Definiciones de slash commands (Markdown)
```

---

## Desarrollo

```bash
git clone https://github.com/FernuDev/deep-mind.git
cd deep-mind

# Type checking (opcional — solo para desarrollo)
npm install
npm run typecheck

# Tests
npm test
```

Los tests usan el runner nativo de Node (`--test`) — sin Jest, sin Vitest:

```
tests/
├── kg/
│   ├── extractors.test.ts    Fixtures TS/Python/Rust/Markdown
│   ├── louvain.test.ts       Dos cliques + puente → 2 comunidades
│   └── render.test.ts        Golden file: wenyan ≤15 líneas
└── migration.test.ts         Migración idempotente del vault
```

---

## Licencia

[MIT](LICENSE) © 2026 [fernudev](https://github.com/FernuDev)
