import type { Sentence, Token } from "@lesen/shared";
import { z } from "zod";
import type { Complete, CompletionRequest } from "./complete.ts";
import { AiInvalidOutputError } from "./errors.ts";
import {
  buildQuestionPrompt,
  buildTextPrompt,
  QUESTION_SCHEMA,
  SYSTEM_PROMPT,
  TEXT_SCHEMA,
  type QuestionPromptInput,
  type TextPromptInput,
} from "./prompts.ts";

/** Uma tentativa e uma nova tentativa quando a resposta vem fora do formato. */
const MAX_ATTEMPTS = 2;

export interface GenerateOptions {
  /** Chamado com o motivo sempre que uma resposta é descartada e o pedido vai ser repetido. */
  onRetry?: (reason: unknown) => void;
}

// ---------- validação do que a IA devolve ----------

const optionalText = z
  .string()
  .optional()
  .transform((s) => s?.trim() || undefined);

const aiTokenSchema = z
  .object({
    t: z.string().trim().min(1),
    l: optionalText,
    g: z.string().trim(),
    n: optionalText,
    p: z.boolean().optional(),
  })
  .transform(({ t, l, g, n, p }): Token => ({
    t,
    ...(l && { l }),
    g,
    ...(n && { n }),
    ...(p && { p }),
  }));

const aiSentenceSchema = z.object({
  de: z.string().trim(),
  pt: z.string().trim(),
  tokens: z.array(aiTokenSchema),
});

const aiTextSchema = z
  .object({
    title: z.string().trim().min(1),
    title_pt: z.string().trim(),
    sentences: z.array(aiSentenceSchema),
  })
  .transform((r) => ({
    title: r.title,
    titlePt: r.title_pt,
    sentences: r.sentences.filter((s) => s.de) satisfies Sentence[],
  }))
  .refine((r) => r.sentences.length > 0, "nenhuma frase");

const aiQuestionSchema = z
  .object({
    q: z.string().trim().min(1),
    q_pt: z.string().trim(),
    options: z.array(z.string().trim().min(1)).min(2).max(4),
    // Estrito de propósito: nada de Number(), que transforma null em 0 (bug 5 do protótipo).
    answer: z.number().int().nonnegative(),
    explain_de: z.string().trim(),
    explain_pt: z.string().trim(),
  })
  .refine((r) => r.answer < r.options.length, "answer aponta para fora das alternativas")
  .transform((r) => ({
    question: r.q,
    questionPt: r.q_pt,
    options: r.options,
    answer: r.answer,
    explainDe: r.explain_de,
    explainPt: r.explain_pt,
  }));

export type GeneratedText = z.output<typeof aiTextSchema>;
export type GeneratedQuestion = z.output<typeof aiQuestionSchema>;

// ---------- geração ----------

async function completeValid<T>(
  complete: Complete,
  request: CompletionRequest,
  schema: z.ZodType<T>,
  { onRetry }: GenerateOptions,
): Promise<T> {
  let lastReason: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      return schema.parse(JSON.parse(await complete(request)));
    } catch (error) {
      const invalid =
        error instanceof SyntaxError ||
        error instanceof z.ZodError ||
        error instanceof AiInvalidOutputError;
      if (!invalid) throw error;
      lastReason = error;
      if (attempt < MAX_ATTEMPTS) onRetry?.(error);
    }
  }
  throw new AiInvalidOutputError(`resposta inválida depois de ${MAX_ATTEMPTS} tentativas`, {
    cause: lastReason,
  });
}

export function generateText(
  complete: Complete,
  input: TextPromptInput,
  options: GenerateOptions = {},
) {
  const request = {
    system: SYSTEM_PROMPT,
    prompt: buildTextPrompt(input),
    schema: TEXT_SCHEMA,
    maxTokens: 32_000,
  };
  return completeValid(complete, request, aiTextSchema, options);
}

export function generateQuestion(
  complete: Complete,
  input: QuestionPromptInput,
  options: GenerateOptions = {},
) {
  const request = {
    system: SYSTEM_PROMPT,
    prompt: buildQuestionPrompt(input),
    schema: QUESTION_SCHEMA,
    maxTokens: 8_000,
  };
  return completeValid(complete, request, aiQuestionSchema, options);
}
