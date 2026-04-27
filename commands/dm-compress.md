---
description: Comprime un archivo markdown a wenyan (chino clásico). Crea backup .original adjunto. Refusa archivos sensibles.
allowed-tools: Bash
argument-hint: <archivo> [--mode wenyan-lite|wenyan-full|wenyan-ultra]
---

# /dm-compress

Comprime un archivo markdown a **wenyan** preservando código, URLs, headings, frontmatter y rutas exactas. Antes de sobrescribir, guarda el original en `<archivo>.original.md`.

Modos:

- `wenyan-lite` — ~50%, gramática completa. Ideal para CLAUDE.md y brain/.
- `wenyan-full` — ~75-85%, chino clásico. Default para archivos de sesión.
- `wenyan-ultra` — ~90%, telegráfico. Memoria fría.

Refusa archivos cuyo nombre o ruta sugieren credenciales (`.env`, `*.pem`, `~/.ssh/`, etc.).

## Uso

```bash
node --experimental-strip-types "${CLAUDE_PLUGIN_ROOT}/scripts/dm-cli.ts" compress $ARGUMENTS
```

Si el usuario no pasó archivo:

> Uso: `/dm-compress <ruta> [--mode wenyan-lite|wenyan-full|wenyan-ultra]`
