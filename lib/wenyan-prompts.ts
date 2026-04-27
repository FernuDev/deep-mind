/**
 * Prompts en español para el compresor wenyan.
 *
 * Tres niveles + un fix prompt para reparar errores de validación
 * sin re-comprimir desde cero (cherry-pick fix).
 */

import type { CompressionMode } from "./config.ts";

const COMMON_PRESERVE = `
REGLAS ABSOLUTAS DE PRESERVACIÓN (no negociable):
- NO modifiques NADA dentro de bloques de código (\`\`\`...\`\`\`).
- NO modifiques NADA dentro de backticks inline (\`...\`).
- Preserva URLs y links exactos byte a byte.
- Preserva rutas de archivos (/src/foo.py, ./config.yaml, C:\\Users\\...).
- Preserva comandos exactos (npm install, git commit, docker build).
- Preserva nombres propios, librerías, APIs, protocolos, algoritmos.
- Preserva fechas, números, versiones, hashes.
- Preserva variables de entorno (\\$HOME, %APPDATA%, NODE_ENV).
- Preserva TODO el frontmatter YAML (---...---) sin tocar nada.
- Preserva TODOS los headings markdown (# ## ### ...) — el texto del heading no cambia.
- Preserva la jerarquía de bullets y la numeración de listas.
- Preserva la estructura de tablas (puedes comprimir el contenido de las celdas).

NO ENVUELVAS la salida en \`\`\`markdown ... \`\`\`. Devuelve markdown crudo.
`.trim();

const LITE_RULES = `
Modo: WENYAN-LITE (semi-clásico, lectura humana cómoda).
- Elimina filler: just/really/basically/actually/simply/essentially/generally,
  y sus equivalentes en español: solo/realmente/básicamente/de hecho/simplemente/esencialmente.
- Elimina cortesías: "Sure!", "Of course", "I'd recommend", "Te recomiendo", "Por supuesto".
- Elimina hedging: "it might be worth", "you could consider", "podrías considerar".
- Reemplaza redundancias: "in order to" → "to", "para que" → "para", "el motivo es porque" → "porque".
- Mantén gramática completa, artículos, sintaxis natural.
- Estilo: prosa profesional pero compacta. Reducción objetivo: ~50%.
`.trim();

const FULL_RULES = `
Modo: WENYAN-FULL (文言文 puro, máxima densidad por token).
- Aplica las reglas de WENYAN-LITE Y ADEMÁS:
- Cambia a chino clásico (文言文) en TODO el contenido prosa.
- Conserva términos técnicos en su idioma original (React, useMemo, JWT, PostgreSQL...).
- Mezcla libre de carácteres chinos clásicos + tokens técnicos en latín.
- Estructura clásica: verbo antes de objeto, sujetos omitidos, partículas 之/乃/為/其.
- Reducción objetivo: ~75-85%.
- Ejemplos:
  Original: "El componente se re-renderiza porque creas una nueva referencia de objeto en cada render. Envuelve en useMemo."
  Wenyan-full: "組件頻重繪，每繪生新對象參照故。useMemo 包之。"

  Original: "El pool de conexiones reutiliza conexiones abiertas en lugar de crear una nueva por cada request."
  Wenyan-full: "池reuse open connection。不每req新開。skip handshake overhead。"
`.trim();

const ULTRA_RULES = `
Modo: WENYAN-ULTRA (extremo, memoria fría).
- Aplica las reglas de WENYAN-FULL Y ADEMÁS:
- Abrevia todo lo posible (DB/auth/cfg/req/res/fn/impl).
- Usa flechas para causalidad (X → Y).
- Una palabra cuando una palabra basta.
- Telegráfico, sin partículas opcionales.
- Reducción objetivo: ~90%.
- Ejemplo:
  "新參照 → 重繪. useMemo."
`.trim();

export function buildCompressPrompt(
	mode: CompressionMode,
	originalText: string,
): string {
	const rules =
		mode === "wenyan-lite"
			? LITE_RULES
			: mode === "wenyan-ultra"
				? ULTRA_RULES
				: FULL_RULES;

	return [
		"Eres un compresor de memoria para un agente de IA llamado deep-mind.",
		"Tu trabajo es comprimir el texto de abajo conservando 100% de su sustancia técnica.",
		"",
		COMMON_PRESERVE,
		"",
		rules,
		"",
		"Devuelve SOLO el markdown comprimido. Nada más. Sin explicación, sin envoltura.",
		"",
		"=== TEXTO A COMPRIMIR ===",
		originalText,
		"=== FIN ===",
	].join("\n");
}

export function buildFixPrompt(
	original: string,
	compressed: string,
	errors: readonly string[],
): string {
	const errorList = errors.map((e) => `- ${e}`).join("\n");
	return [
		"Estás corrigiendo un archivo wenyan-comprimido que falló validación.",
		"",
		"REGLAS CRÍTICAS:",
		"- NO recomprimas ni reescribas el archivo entero.",
		"- SOLO arregla los errores listados, deja el resto exactamente como está.",
		"- El ORIGINAL es solo para consultar y restaurar contenido faltante.",
		"- Preserva el estilo wenyan en las secciones que no toques.",
		"",
		"ERRORES A CORREGIR:",
		errorList,
		"",
		"CÓMO ARREGLAR:",
		"- URL faltante: encuéntrala en ORIGINAL, restáurala donde corresponda en COMPRIMIDO.",
		"- Bloque de código alterado: encuentra el bloque exacto en ORIGINAL, restáuralo en COMPRIMIDO.",
		"- Heading alterado: restaura el texto exacto del heading desde ORIGINAL.",
		"- Frontmatter alterado: restaura el frontmatter exacto desde ORIGINAL.",
		"",
		"=== ORIGINAL (referencia) ===",
		original,
		"=== FIN ORIGINAL ===",
		"",
		"=== COMPRIMIDO (a corregir) ===",
		compressed,
		"=== FIN COMPRIMIDO ===",
		"",
		"Devuelve SOLO el markdown corregido. Sin explicación.",
	].join("\n");
}
