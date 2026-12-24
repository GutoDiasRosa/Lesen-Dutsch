import {
  dictationAttemptRequestSchema,
  gradeDictation,
  type DictationAttempt,
  type DictationAttemptResult,
  type DictationRound,
  type Question,
  type Stats,
} from "@lesen/shared";
import { and, avg, count, desc, eq, isNotNull, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "./client.ts";
import { toQuestion } from "./repo.ts";
import { dictationAttempts, questions, texts } from "./schema.ts";

type AttemptRow = typeof dictationAttempts.$inferSelect;
type AttemptRequest = z.output<typeof dictationAttemptRequestSchema>;

const toAttempt = (row: AttemptRow): DictationAttempt => ({
  sentenceIndex: row.sentenceIndex,
  answer: row.answer,
  accuracy: row.accuracy,
  revealed: row.revealed,
  createdAt: row.createdAt.toISOString(),
});

// ---------- perguntas ----------

export type AnswerOutcome = Question | "not_found" | "invalid_option";

/** Grava a alternativa escolhida. Só a primeira resposta vale: responder de novo não muda nada. */
export async function answerQuestion(
  db: Db,
  userId: string,
  questionId: string,
  picked: number,
  now: Date,
): Promise<AnswerOutcome> {
  const where = and(eq(questions.id, questionId), eq(questions.userId, userId));
  const [row] = await db.select().from(questions).where(where);
  if (!row) return "not_found";
  if (picked >= row.options.length) return "invalid_option";
  if (row.picked !== null) return toQuestion(row);

  const [updated] = await db
    .update(questions)
    .set({ picked, answeredAt: now })
    // A condição evita que dois cliques seguidos gravem respostas diferentes.
    .where(and(where, sql`${questions.picked} IS NULL`))
    .returning();
  if (updated) return toQuestion(updated);
  const [winner] = await db.select().from(questions).where(where);
  return toQuestion(winner!);
}

// ---------- ditado ----------

/** A rodada mais recente do texto: a da última frase conferida. */
export async function latestRound(db: Db, userId: string, textId: string): Promise<DictationRound> {
  const [last] = await db
    .select({ roundId: dictationAttempts.roundId })
    .from(dictationAttempts)
    .where(and(eq(dictationAttempts.userId, userId), eq(dictationAttempts.textId, textId)))
    .orderBy(desc(dictationAttempts.createdAt))
    .limit(1);
  if (!last) return { roundId: null, attempts: [] };
  const rows = await db
    .select()
    .from(dictationAttempts)
    .where(and(eq(dictationAttempts.userId, userId), eq(dictationAttempts.roundId, last.roundId)))
    .orderBy(dictationAttempts.sentenceIndex);
  return { roundId: last.roundId, attempts: rows.map(toAttempt) };
}

export type AttemptOutcome =
  DictationAttemptResult | "not_found" | "invalid_sentence" | "round_conflict";

/**
 * Confere uma frase. A primeira conferência da frase na rodada é a que vale: repetir o pedido
 * (recarregar a página, clicar duas vezes) devolve a tentativa gravada sem contar de novo.
 */
export async function recordAttempt(
  db: Db,
  userId: string,
  req: AttemptRequest,
): Promise<AttemptOutcome> {
  const [text] = await db
    .select({ sentences: texts.sentences })
    .from(texts)
    .where(and(eq(texts.id, req.textId), eq(texts.userId, userId)));
  if (!text) return "not_found";
  const sentence = text.sentences[req.sentenceIndex];
  if (!sentence) return "invalid_sentence";

  // Uma rodada pertence a um texto e a um usuário.
  const [other] = await db
    .select({ userId: dictationAttempts.userId, textId: dictationAttempts.textId })
    .from(dictationAttempts)
    .where(eq(dictationAttempts.roundId, req.roundId))
    .limit(1);
  if (other && (other.userId !== userId || other.textId !== req.textId)) return "round_conflict";

  const accuracy = req.revealed
    ? 0
    : gradeDictation(sentence.de, req.answer, {
        lenientUmlauts: req.lenientUmlauts,
        caseSensitive: req.caseSensitive,
      }).accuracy;
  const inserted = await db
    .insert(dictationAttempts)
    .values({
      userId,
      textId: req.textId,
      roundId: req.roundId,
      sentenceIndex: req.sentenceIndex,
      answer: req.revealed ? "" : req.answer.trim(),
      accuracy,
      revealed: req.revealed,
    })
    .onConflictDoNothing({ target: [dictationAttempts.roundId, dictationAttempts.sentenceIndex] })
    .returning();
  if (inserted[0]) return { roundId: req.roundId, attempt: toAttempt(inserted[0]), counted: true };

  const [kept] = await db
    .select()
    .from(dictationAttempts)
    .where(
      and(
        eq(dictationAttempts.roundId, req.roundId),
        eq(dictationAttempts.sentenceIndex, req.sentenceIndex),
      ),
    );
  if (!kept || kept.userId !== userId) return "round_conflict";
  return { roundId: req.roundId, attempt: toAttempt(kept), counted: false };
}

// ---------- placar ----------

export async function getStats(db: Db, userId: string): Promise<Stats> {
  const [dictation] = await db
    .select({ attempts: count(), accuracy: avg(dictationAttempts.accuracy) })
    .from(dictationAttempts)
    .where(eq(dictationAttempts.userId, userId));
  const [answered] = await db
    .select({
      answered: count(),
      right: sql<number>`count(*) FILTER (WHERE ${questions.picked} = ${questions.answer})`.mapWith(
        Number,
      ),
    })
    .from(questions)
    .where(and(eq(questions.userId, userId), isNotNull(questions.picked)));
  const attempts = dictation?.attempts ?? 0;
  return {
    dictation: {
      attempts,
      accuracy:
        attempts && dictation?.accuracy != null ? Math.round(Number(dictation.accuracy)) : null,
    },
    questions: { answered: answered?.answered ?? 0, right: answered?.right ?? 0 },
  };
}
