import { z } from "zod";

// ---------- palavras ----------

export const VOCAB_STATUSES = ["known", "learning"] as const;
export const vocabStatusSchema = z.enum(VOCAB_STATUSES);
export type VocabStatus = z.infer<typeof vocabStatusSchema>;

export const LEMMA_MAX_LENGTH = 200;
const GLOSS_MAX_LENGTH = 500;
const CONTEXT_MAX_LENGTH = 2000;

/** Chave de uma palavra: a forma de dicionário, sem espaços nas pontas e em minúsculas. */
export const lemmaKey = (lemma: string) => lemma.trim().toLowerCase();

export const vocabContextSchema = z.object({
  /** Frase em alemão onde a palavra foi marcada. */
  de: z.string().max(CONTEXT_MAX_LENGTH),
  pt: z.string().max(CONTEXT_MAX_LENGTH),
  /** Trecho da frase que se destaca no flashcard. */
  word: z.string().max(LEMMA_MAX_LENGTH),
});
export type VocabContext = z.infer<typeof vocabContextSchema>;

export const vocabWordSchema = z.object({
  lemmaKey: z.string(),
  lemma: z.string(),
  gloss: z.string(),
  note: z.string(),
  status: vocabStatusSchema,
  context: vocabContextSchema.nullable(),
  /** Degrau em REVIEW_STEPS; nulo enquanto a palavra nunca foi revisada. */
  step: z.number().int().nullable(),
  /** Dia em que a revisão vence, no fuso do navegador; nulo = vence já. */
  dueOn: z.iso.date().nullable(),
  reps: z.number().int().nonnegative(),
  lapses: z.number().int().nonnegative(),
  markedAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type VocabWord = z.infer<typeof vocabWordSchema>;

export const vocabListSchema = z.object({ items: z.array(vocabWordSchema) });
export type VocabList = z.infer<typeof vocabListSchema>;

// ---------- pedidos ----------

const lemmaSchema = z.string().trim().min(1).max(LEMMA_MAX_LENGTH);

export const markWordRequestSchema = z.object({
  lemma: lemmaSchema,
  gloss: z.string().trim().max(GLOSS_MAX_LENGTH).default(""),
  note: z.string().trim().max(GLOSS_MAX_LENGTH).default(""),
  status: vocabStatusSchema,
  /**
   * Partícula de verbo separável: a chave é a do verbo, e uma tradução já salva para ele
   * nunca é sobrescrita (bug 3).
   */
  particle: z.boolean().default(false),
  context: vocabContextSchema.nullable().optional(),
});
export type MarkWordRequest = z.input<typeof markWordRequestSchema>;

export const REVIEW_GRADES = ["again", "hard", "easy"] as const;
export const reviewGradeSchema = z.enum(REVIEW_GRADES);
export type ReviewGrade = z.infer<typeof reviewGradeSchema>;

export const reviewRequestSchema = z.object({
  grade: reviewGradeSchema,
  /** Data de hoje no fuso do navegador: a revisão vence por dia do calendário. */
  today: z.iso.date(),
});
export type ReviewRequest = z.infer<typeof reviewRequestSchema>;

export const IMPORT_MAX_WORDS = 5000;

export const importWordSchema = z.object({
  lemma: lemmaSchema,
  gloss: z.string().max(GLOSS_MAX_LENGTH).default(""),
  note: z.string().max(GLOSS_MAX_LENGTH).default(""),
  status: vocabStatusSchema,
  context: vocabContextSchema.nullable().default(null),
  step: z.number().int().nullable().default(null),
  dueOn: z.iso.date().nullable().default(null),
  reps: z.number().int().nonnegative().default(0),
  lapses: z.number().int().nonnegative().default(0),
  markedAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type ImportWord = z.input<typeof importWordSchema>;

export const importRequestSchema = z.object({
  items: z.array(importWordSchema).max(IMPORT_MAX_WORDS),
});

export const importResultSchema = z.object({
  inserted: z.number().int().nonnegative(),
  updated: z.number().int().nonnegative(),
  unchanged: z.number().int().nonnegative(),
});
export type ImportResult = z.infer<typeof importResultSchema>;

/** Arquivo de backup do vocabulário, o mesmo que a importação aceita. */
export const VOCAB_FILE_FORMAT = "lesen-vocab";
export const vocabFileSchema = z.object({
  format: z.literal(VOCAB_FILE_FORMAT),
  version: z.literal(1),
  exportedAt: z.iso.datetime(),
  items: z.array(z.unknown()),
});

// ---------- revisão espaçada ----------

/** Dias até a próxima revisão em cada degrau. */
export const REVIEW_STEPS = [1, 3, 7, 15, 30, 60] as const;
/** A partir deste degrau, "Fácil" oferece mover a palavra para "Já sei" (15 dias). */
export const GRADUATE_STEP = 3;

const LAST_STEP = REVIEW_STEPS.length - 1;

/**
 * Próximo degrau. "Errei" volta ao começo e "Difícil" segura no primeiro dia; "Fácil" sobe um
 * degrau, e de uma palavra nova ou que acabou de errar vai direto para 3 dias.
 */
export function nextStep(step: number | null, grade: ReviewGrade): number {
  if (grade === "again") return 0;
  const base = step ?? -1;
  if (grade === "hard") return Math.max(base, 0);
  return Math.min(base < 1 ? 1 : base + 1, LAST_STEP);
}

/** Soma dias a uma data AAAA-MM-DD, sem depender do fuso. */
export function addDays(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Dias inteiros de `from` até `to` (datas AAAA-MM-DD). */
export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 864e5);
}

export interface Scheduled {
  step: number;
  dueOn: string;
  lapsed: boolean;
}

/** Resultado de uma avaliação. "Errei" deixa a palavra vencida hoje, para rever na rodada. */
export function schedule(step: number | null, grade: ReviewGrade, today: string): Scheduled {
  const next = nextStep(step, grade);
  if (grade === "again") return { step: next, dueOn: today, lapsed: true };
  return { step: next, dueOn: addDays(today, REVIEW_STEPS[next] ?? 1), lapsed: false };
}

export const isDue = (word: Pick<VocabWord, "status" | "dueOn">, today: string) =>
  word.status === "learning" && (word.dueOn === null || word.dueOn <= today);
