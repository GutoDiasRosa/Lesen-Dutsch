import { z } from "zod";

export const meSchema = z.object({ userId: z.uuid() });
export type Me = z.infer<typeof meSchema>;

// ---------- valores fixos ----------

export const LEVELS = ["A1", "A2", "B1", "B2", "C1"] as const;
export const levelSchema = z.enum(LEVELS);
export type Level = z.infer<typeof levelSchema>;

/** Quantas frases a IA escreve para cada tamanho de texto. */
export const TEXT_LENGTHS = { short: 5, medium: 9, long: 14 } as const;
export const textLengthSchema = z.enum(["short", "medium", "long"]);
export type TextLength = z.infer<typeof textLengthSchema>;

export const TOPIC_MAX_LENGTH = 200;
export const QUESTIONS_PER_TEXT = 3;

// ---------- texto ----------

/**
 * Um trecho da frase com tradução. As chaves curtas vêm do formato que a IA gera e são
 * gravadas assim no banco: t = trecho, l = forma de dicionário, g = tradução, n = nota,
 * p = partícula de verbo separável.
 */
export const tokenSchema = z.object({
  t: z.string().min(1),
  l: z.string().optional(),
  g: z.string(),
  n: z.string().optional(),
  p: z.boolean().optional(),
});
export type Token = z.infer<typeof tokenSchema>;

export const sentenceSchema = z.object({
  de: z.string().min(1),
  pt: z.string(),
  tokens: z.array(tokenSchema),
});
export type Sentence = z.infer<typeof sentenceSchema>;

export const questionSchema = z.object({
  id: z.uuid(),
  textId: z.uuid(),
  question: z.string(),
  questionPt: z.string(),
  options: z.array(z.string()),
  answer: z.number().int().nonnegative(),
  explainDe: z.string(),
  explainPt: z.string(),
  picked: z.number().int().nonnegative().nullable(),
  createdAt: z.iso.datetime(),
});
export type Question = z.infer<typeof questionSchema>;

export const textSummarySchema = z.object({
  id: z.uuid(),
  title: z.string(),
  titlePt: z.string(),
  level: levelSchema,
  topic: z.string().nullable(),
  isSample: z.boolean(),
  sentenceCount: z.number().int().nonnegative(),
  questionCount: z.number().int().nonnegative(),
  createdAt: z.iso.datetime(),
});
export type TextSummary = z.infer<typeof textSummarySchema>;

export const textDetailSchema = textSummarySchema.extend({
  sentences: z.array(sentenceSchema),
  questions: z.array(questionSchema),
});
export type TextDetail = z.infer<typeof textDetailSchema>;

export const textListSchema = z.object({
  items: z.array(textSummarySchema),
  /** Textos gerados pela IA, sem contar o de exemplo. */
  generatedCount: z.number().int().nonnegative(),
});
export type TextList = z.infer<typeof textListSchema>;

// ---------- pedidos ----------

export const createTextRequestSchema = z.object({
  level: levelSchema,
  length: textLengthSchema,
  topic: z
    .string()
    .trim()
    .max(TOPIC_MAX_LENGTH)
    .optional()
    .transform((t) => t || undefined),
  /** Data de hoje no fuso do navegador, para saber quais palavras estão vencidas. */
  today: z.iso.date().optional(),
});
export type CreateTextRequest = z.input<typeof createTextRequestSchema>;

export const createQuestionRequestSchema = z.object({ textId: z.uuid() });
export type CreateQuestionRequest = z.infer<typeof createQuestionRequestSchema>;

// ---------- erros ----------

export const API_ERRORS = [
  "unauthorized",
  "invalid_request",
  "not_found",
  "question_limit",
  "not_learning",
  "round_conflict",
  "rate_limited",
  "ai_not_configured",
  "ai_unavailable",
  "ai_rejected",
  "ai_refused",
  "ai_invalid_output",
  "tts_not_configured",
  "tts_unavailable",
] as const;
export const apiErrorSchema = z.object({
  error: z.enum(API_ERRORS),
  message: z.string().optional(),
});
export type ApiErrorBody = z.infer<typeof apiErrorSchema>;
