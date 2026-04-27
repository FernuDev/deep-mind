---
description: Búsqueda BM25 en el vault deep-mind. Devuelve top-N notas con score y excerpt.
allowed-tools: Bash
argument-hint: <query> [--top N]
---

# /dm-search

Busca en todas las notas del vault (brain/, projects/*/, people/, org/, reference/) usando BM25.

**Cuándo usarlo:**
- Antes de hacer Glob/Grep ciegos en el codebase.
- Para encontrar decisiones o gotchas previas relevantes a una pregunta nueva.
- Para verificar si ya documentaste un patrón antes de re-derivarlo.

## Uso

```bash
node --experimental-strip-types "${CLAUDE_PLUGIN_ROOT}/scripts/dm-cli.ts" search $ARGUMENTS
```

Si el usuario no pasó query, dile:

> Uso: `/dm-search <pregunta>` — por ejemplo `/dm-search compresión wenyan` o `/dm-search auth middleware`.
