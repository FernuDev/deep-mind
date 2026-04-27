---
description: Genera el URI obsidian:// para abrir el vault deep-mind en Obsidian.
allowed-tools: Bash
argument-hint: open
---

# /dm-vault

Helper para abrir el vault en Obsidian. Imprime el URI `obsidian://open?vault=...` que puedes clickear.

## Uso

Si el argumento es `open` (default), genera el URI:

```bash
node --experimental-strip-types "${CLAUDE_PLUGIN_ROOT}/scripts/dm-cli.ts" vault-open
```
