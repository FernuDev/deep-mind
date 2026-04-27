---
description: Registra el proyecto actual en el vault deep-mind y genera el knowledge graph standalone (TypeScript puro, sin Python).
allowed-tools: Bash
---

# /dm-init

Inicializa o re-inicializa la integración entre **este proyecto** y el vault de **deep-mind**.

Qué hace:

1. Crea el vault en `~/.deep-mind/` si no existe (idempotente).
2. Crea `~/.deep-mind/projects/<slug>/` con la estructura completa.
3. Genera un `README.md` rico en el vault del proyecto con callouts, dataview queries y sección de knowledge graph.
4. Inserta o actualiza la sección `## deep-mind` en el `CLAUDE.md` del proyecto.
5. Registra el proyecto en `brain/Proyectos.md`.
6. Genera el knowledge graph en TypeScript puro (sin Python, sin dependencias externas).

## Uso

### Paso 1 — Inicializar el vault y el proyecto

```bash
node --experimental-strip-types "${CLAUDE_PLUGIN_ROOT}/scripts/dm-cli.ts" init
```

Extrae el `slug` y el `projectPath` del output.

### Paso 2 — Generar knowledge graph

```bash
node --experimental-strip-types "${CLAUDE_PLUGIN_ROOT}/scripts/dm-cli.ts" kg
```

### Paso 3 — Reportar

Imprime el output del Paso 1 y el output del Paso 2. El output del Paso 2 tiene este formato:

```
## Knowledge Graph
- Archivos: X · Nodos: N · Aristas: E
- Comunidades sig.: C · Huérfanos: H
- `<projectPath>/knowledge-graph/GRAPH.md` — reporte completo
- `<projectPath>/CLAUDE-CONTEXT.md` — wenyan para agente
```

Si el knowledge graph falló, imprime el mensaje de error que el Paso 2 ya retorna.
