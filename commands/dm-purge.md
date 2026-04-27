---
description: Borra sesiones contaminadas por la recursión del compresor, o elimina completamente un proyecto del vault con --drop.
allowed-tools: Bash
argument-hint: [--dry-run] [--all] [--drop] [--project <slug>]
---

# /dm-purge

Dos modos de operación:

## Modo default — limpiar sesiones contaminadas

Borra archivos de sesión que son **basura recursiva** (sesiones que contienen prompts del compresor, no contenido real). Se detectan por marcadores como `=== TEXTO A COMPRIMIR ===`, `Eres un compresor de memoria`, etc.

## Modo `--drop` — eliminar proyecto completo del vault

Borra el proyecto entero de Obsidian de manera irreversible:

- Elimina `~/.deep-mind/projects/<slug>/` completo (sesiones, notas, knowledge graph, transcripts).
- Elimina la entrada del proyecto en `brain/Proyectos.md`.
- Limpia el flag de sesión activa si pertenece a ese proyecto.

## Flags

- `--dry-run` — solo lista qué se borraría, no toca nada. Funciona con ambos modos.
- `--drop` — elimina el proyecto completo del vault (ver arriba).
- `--all` — en modo default, borra **todas** las sesiones del proyecto (incluso las legítimas).
- `--project <slug>` — operar sobre otro proyecto. Default: el actual.

## Uso

```bash
node --experimental-strip-types "${CLAUDE_PLUGIN_ROOT}/scripts/dm-cli.ts" purge $ARGUMENTS
```

## Comportamiento del agente

- Si el usuario no pasó argumentos → ejecuta primero `--dry-run` y muestra qué se borraría. Pídele confirmación antes del borrado real.
- Si el usuario pasó `--drop` → muestra siempre un `--dry-run` primero con el listado de lo que se va a eliminar, y **pide confirmación explícita** antes de ejecutar, ya que la operación es irreversible.
- Si el usuario pasó `--drop --dry-run` → solo muestra el listado, no pide confirmación.
