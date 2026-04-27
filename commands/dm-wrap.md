---
description: Cierra la sesión activa manualmente. Comprime a wenyan-full y archiva en sessions/archive/. Equivalente al hook Stop pero on-demand.
allowed-tools: Bash
---

# /dm-wrap

Cierra la sesión deep-mind activa **ahora**, sin esperar al hook Stop:

1. Marca la sesión como cerrada (frontmatter `compressed: true`, `closed_at`, `duration_min`).
2. Comprime a `wenyan-full` (configurable).
3. Mueve a `projects/<slug>/sessions/archive/YYYY/MM/<id>.md`.
4. Limpia el flag de sesión activa.
5. Aplica retention (default últimos 50 archivos).

**Antes de llamar al comando**, propón al usuario promover decisiones, gotchas, patterns o wins notables a `notes/`. El usuario aprueba o rechaza, y luego ejecutas el comando.

## Uso

```bash
node --experimental-strip-types "${CLAUDE_PLUGIN_ROOT}/scripts/dm-cli.ts" wrap
```
