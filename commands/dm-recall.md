---
description: Trae al contexto las últimas N sesiones archivadas (wenyan) de otro proyecto registrado.
allowed-tools: Bash
argument-hint: <project-slug> [--n N]
---

# /dm-recall

Carga las últimas **N** sesiones archivadas (en wenyan, ~500 tokens cada una) de un proyecto distinto al actual. Útil cuando trabajas en proyecto A y necesitas contexto de lo que hiciste en B.

## Uso

```bash
node --experimental-strip-types "${CLAUDE_PLUGIN_ROOT}/scripts/dm-cli.ts" recall $ARGUMENTS
```

Si el usuario no pasó slug:

> Uso: `/dm-recall <slug>` — primero corre `/dm-status` para ver los slugs disponibles.
