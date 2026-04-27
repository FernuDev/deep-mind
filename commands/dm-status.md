---
description: Muestra el estado del vault deep-mind: ruta, configuración, sesión activa, índice BM25, proyectos registrados.
allowed-tools: Bash
---

# /dm-status

Reporta el estado actual de deep-mind:

- Ruta del vault y si el wizard se completó.
- Modos de compresión (default y archivo) y engine LLM activo.
- Proyecto detectado y si está registrado en el vault.
- Sesión activa (id, path, hora de inicio).
- Estado del índice BM25.
- Lista de proyectos registrados.

## Uso

Ejecuta y muestra el output al usuario sin modificarlo.

```bash
node --experimental-strip-types "${CLAUDE_PLUGIN_ROOT}/scripts/dm-cli.ts" status
```
