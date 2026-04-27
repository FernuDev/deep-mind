---
description: Restaura un archivo desde su backup .original.md (revierte una compresión wenyan).
allowed-tools: Bash
argument-hint: <archivo>
---

# /dm-decompress

Restaura `<archivo>` desde `<archivo>.original.md`. Útil si:

- La compresión perdió matices que sí necesitas.
- Quieres editar el original a mano y re-comprimir después.

## Uso

```bash
node --experimental-strip-types "${CLAUDE_PLUGIN_ROOT}/scripts/dm-cli.ts" decompress $ARGUMENTS
```

Si el usuario no pasó archivo:

> Uso: `/dm-decompress <ruta>`
