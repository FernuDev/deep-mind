# deep-mind

> Memoria persistente y ultra-comprimida para agentes de IA. Cero dependencias externas. Plug-and-play.

**deep-mind** es un plugin de Claude Code que le da a tu agente un **segundo cerebro** en forma de vault Obsidian. Cada sesión queda registrada, comprimida en **wenyan** (文言文 — chino clásico, la lengua escrita más densa por token de la historia), y sintetizada al cerrar para alimentar la siguiente sesión.

```
Sesión 1 (cruda)         → ~3,000 tokens
Sesión 1 (wenyan-full)   → ~400 tokens   (87% menos)
Sesión 1 (extracto brain)→ decisiones, gotchas y patterns como notas vivas
```

## Filosofía

> *Procedural code owns the environment. The agent owns content.*

Los hooks deterministas hacen lo aburrido (clasificar, indexar, comprimir, archivar). El agente hace lo que requiere juicio (escribir notas, decidir qué promover al `brain/`).

## Instalación

```bash
claude plugin marketplace add fernudev/deep-mind
claude plugin install deep-mind@deep-mind
```

La primera vez que abras Claude Code después de instalar, deep-mind correrá un wizard que te pregunta:

- ¿Ruta del vault? *(default: `~/.deep-mind/`)*
- ¿Modo de compresión por defecto? *(default: `wenyan-lite` para memoria caliente, `wenyan-full` para archivo)*

Y crea la estructura inicial.

## Estructura del vault

```
~/.deep-mind/
├── brain/                  Memoria viva, cross-proyecto
│   ├── North Star.md       Goals + foco actual
│   ├── Projects.md         MOC de proyectos
│   ├── Decisiones.md       Log central
│   ├── Patrones.md
│   ├── Gotchas.md
│   ├── Memorias.md
│   └── Skills.md
│
├── projects/<slug>/        Uno por proyecto registrado
│   ├── CLAUDE.compressed.md
│   ├── CLAUDE.original.md
│   ├── sessions/
│   │   ├── active/         Sesión en curso (cruda)
│   │   └── archive/YYYY/MM/  Sesiones cerradas (wenyan-full)
│   ├── notes/              Decisiones, gotchas, patterns durables
│   └── transcripts/        Backups crudos de PreCompact (rotados)
│
├── templates/              Plantillas con frontmatter
└── .deep-mind/
    ├── vault-manifest.json
    ├── config.json
    └── index.json          Índice BM25
```

## Comandos

| Comando | Qué hace |
|---|---|
| `/dm-init` | Registra el proyecto actual en el vault |
| `/dm-status` | Estado del vault, sesión activa, tamaño del índice |
| `/dm-search <q>` | Búsqueda BM25 en el vault |
| `/dm-compress <archivo>` | Comprime a wenyan |
| `/dm-decompress <archivo>` | Restaura desde `.original` |
| `/dm-wrap` | Cierra sesión manualmente (mismo flujo que el hook Stop) |
| `/dm-recall <proyecto>` | Carga las últimas N sesiones de otro proyecto |
| `/dm-vault open` | Abre el vault en Obsidian (si está instalado) |

## Cómo funciona el ciclo de vida

1. **SessionStart** — inyecta North Star, últimas 3 sesiones (wenyan-full), decisiones recientes y gotchas. ~1.5K tokens.
2. **UserPromptSubmit** — registra el prompt en la sesión activa, clasifica (decision/gotcha/pattern/architecture/blocker/win/refactor) en EN/ES/JA/KO/ZH.
3. **PostToolUse** — valida frontmatter de notas escritas en el vault, refresca el índice.
4. **PreCompact** — backup del transcript completo, dispara compresión async de la sesión activa.
5. **Stop** — sugiere a Claude promover decisiones/gotchas al `brain/`, comprime la sesión a wenyan-full y la archiva.

## Niveles de compresión

| Nivel | Reducción típica | Cuándo |
|---|---|---|
| `wenyan-lite` | ~50% | Memoria caliente que el usuario también lee (CLAUDE.md, brain/) |
| `wenyan-full` | ~75-85% | Archivos de sesión, notas de baja consulta |
| `wenyan-ultra` | ~90% | Memoria fría, referencia ocasional |

Todo archivo comprimido tiene su `.original.md` adyacente. **Sin pérdida**.

## Auto-contenido

Para el **usuario que instala** deep-mind, no requiere nada más allá de Claude Code y Node 22.6+. **Sin npm install, sin Python, sin SQLite, sin SDKs en runtime**.

- **Compresión**: usa `claude --print` (CLI ya instalado), o `fetch` directo a la API de Anthropic si `ANTHROPIC_API_KEY` está presente.
- **Búsqueda**: BM25 puro en TypeScript, índice JSON.
- **MCP server**: implementación manual del protocolo JSON-RPC stdio.

### Para desarrolladores

Si vas a editar el código del plugin con type checking en tu IDE, opcionalmente:

```bash
npm install     # instala @types/node y typescript (devDeps)
npm run typecheck
```

Las `devDependencies` **no afectan a quien instala el plugin** — solo dan tipos al editor mientras desarrollas.

## Licencia

MIT — ver [LICENSE](LICENSE).
