/**
 * Signal patterns for the prompt classifier.
 *
 * Data-driven, multilingual (EN/ES/JA/KO/ZH). Each signal carries a hint
 * that gets surfaced to Claude as `additionalContext` when matched, so
 * it knows to consider routing the user's message to a vault note.
 *
 * False positives are cheap (Claude ignores irrelevant hints). False
 * negatives lose valuable knowledge. We err toward more matches.
 */

export type Signal = {
	readonly name: string;
	readonly hint: string;
	readonly patterns: readonly string[];
};

export const SIGNALS: readonly Signal[] = [
	{
		name: "DECISION",
		hint: "DECISION detectada — considera promover a `notes/decisions/` y registrar en `brain/Decisiones.md` al cerrar la sesión.",
		patterns: [
			// EN
			"decided", "decision", "we chose", "agreed to", "let's go with",
			"the call is", "we're going with", "going with", "settled on",
			// ES
			"decidí", "decidi", "decidimos", "decisión", "decision",
			"acordamos", "acordado", "vamos con", "elegimos", "optamos por",
			// JA
			"決定した", "決めた", "合意した",
			// KO
			"결정했어", "결정했습니다", "합의했어",
			// ZH
			"决定了", "我们决定", "确定了", "同意",
		],
	},
	{
		name: "GOTCHA",
		hint: "GOTCHA detectada — considera crear nota en `notes/gotchas/` y actualizar `brain/Tropiezos.md`.",
		patterns: [
			// EN
			"gotcha", "footgun", "watch out", "careful with", "beware",
			"surprised me", "unexpected", "edge case",
			"silently fails", "broke prod",
			// ES
			"trampa", "ojo con", "cuidado con", "me sorprendió", "edge case",
			"caso raro", "falla silenciosa", "rompió prod", "rompio prod",
			"inesperado",
			// JA
			"罠", "注意",
			// KO
			"주의", "함정",
			// ZH
			"坑", "注意", "陷阱",
		],
	},
	{
		name: "PATTERN",
		hint: "PATTERN detectado — considera promover a `notes/patterns/` y `brain/Patrones.md`.",
		patterns: [
			// EN
			"pattern", "always", "every time", "recurring",
			"the standard way", "convention is",
			// ES
			"patrón", "patron", "siempre", "cada vez", "recurrente",
			"convención es", "convencion es", "la forma estándar",
			// JA
			"パターン",
			// KO
			"패턴",
			// ZH
			"模式", "约定",
		],
	},
	{
		name: "ARCHITECTURE",
		hint: "ARCHITECTURE — considera escribir nota en `reference/` o un Decision Record.",
		patterns: [
			// EN
			"architecture", "system design", "rfc", "tech spec",
			"trade-off", "tradeoff", "design doc", "adr",
			// ES
			"arquitectura", "diseño del sistema", "diseno del sistema",
			"rfc", "compensación", "compensacion", "diseño",
			// JA
			"アーキテクチャ", "システム設計",
			// KO
			"아키텍처", "시스템 설계",
			// ZH
			"架构", "系统设计", "技术规范",
		],
	},
	{
		name: "BLOCKER",
		hint: "BLOCKER detectado — considera registrar en la sesión activa con `[BLOCKER]` para retomar mañana.",
		patterns: [
			// EN
			"blocked on", "blocker", "stuck on", "can't proceed",
			"waiting on", "need help with",
			// ES
			"bloqueado en", "bloqueador", "atascado en", "no puedo avanzar",
			"esperando a", "necesito ayuda con",
			// JA
			"ブロック",
			// KO
			"막혔어",
			// ZH
			"卡住", "阻塞",
		],
	},
	{
		name: "WIN",
		hint: "WIN detectada — considera capturarla para review/brag más adelante.",
		patterns: [
			// EN
			"shipped", "launched", "deployed", "released", "merged",
			"completed", "achieved", "won", "praised", "kudos", "great feedback",
			// ES
			"lanzado", "lanzamos", "desplegado", "desplegamos",
			"liberado", "completado", "completamos", "logrado", "logramos",
			"felicitaciones", "elogios", "buen feedback",
			// JA
			"リリースした", "達成した", "褒められた",
			// KO
			"배포했어", "출시했어", "달성했어", "칭찬받았어",
			// ZH
			"发布了", "上线了", "完成了", "表扬", "认可",
		],
	},
	{
		name: "REFACTOR",
		hint: "REFACTOR — si el cambio es estructural, considera capturar la motivación en `notes/decisions/`.",
		patterns: [
			// EN
			"refactor", "rewrite", "extract", "split into", "merge into",
			"clean up", "tech debt", "technical debt",
			// ES
			"refactorizar", "refactor", "reescribir", "extraer",
			"dividir en", "fusionar", "limpieza", "deuda técnica", "deuda tecnica",
			// JA
			"リファクタリング", "技術的負債",
			// KO
			"리팩토링", "기술 부채",
			// ZH
			"重构", "技术债",
		],
	},
];
