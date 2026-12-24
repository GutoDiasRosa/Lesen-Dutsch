import type { Level, Question, Sentence, TextDetail, TextSummary } from "@lesen/shared";
import { and, asc, count, desc, eq, gt, gte, lte, min, sql } from "drizzle-orm";
import type { Db } from "./client.ts";
import { SAMPLE_TEXT } from "./sample.ts";
import { questions, texts, vocabulary } from "./schema.ts";

/** Quantas palavras em aprendizado entram no prompt do texto. */
export const PROMPT_WORDS_LIMIT = 20;

export async function ensureSampleText(db: Db, userId: string) {
  // O índice único parcial garante um único texto de exemplo por usuário.
  await db
    .insert(texts)
    .values({ userId, isSample: true, ...SAMPLE_TEXT })
    .onConflictDoNothing();
}

// ---------- textos ----------

type TextRow = typeof texts.$inferSelect;
type QuestionRow = typeof questions.$inferSelect;

const toSummary = (row: TextRow, questionCount: number): TextSummary => ({
  id: row.id,
  title: row.title,
  titlePt: row.titlePt,
  level: row.level,
  topic: row.topic,
  isSample: row.isSample,
  sentenceCount: row.sentences.length,
  questionCount,
  createdAt: row.createdAt.toISOString(),
});

export const toQuestion = (row: QuestionRow): Question => ({
  id: row.id,
  textId: row.textId,
  question: row.question,
  questionPt: row.questionPt,
  options: row.options,
  answer: row.answer,
  explainDe: row.explainDe,
  explainPt: row.explainPt,
  picked: row.picked,
  createdAt: row.createdAt.toISOString(),
});

export async function listTexts(db: Db, userId: string) {
  const questionCounts = db
    .select({ textId: questions.textId, n: count().as("n") })
    .from(questions)
    .where(eq(questions.userId, userId))
    .groupBy(questions.textId)
    .as("qc");
  const rows = await db
    .select({ text: texts, n: questionCounts.n })
    .from(texts)
    .leftJoin(questionCounts, eq(questionCounts.textId, texts.id))
    .where(eq(texts.userId, userId))
    // O de exemplo fica por último; os gerados, do mais novo para o mais antigo.
    .orderBy(asc(texts.isSample), desc(texts.createdAt));
  const items = rows.map((r) => toSummary(r.text, r.n ?? 0));
  return { items, generatedCount: items.filter((t) => !t.isSample).length };
}

export async function findText(db: Db, userId: string, id: string): Promise<TextDetail | null> {
  const [row] = await db
    .select()
    .from(texts)
    .where(and(eq(texts.userId, userId), eq(texts.id, id)));
  if (!row) return null;
  const qs = await db
    .select()
    .from(questions)
    .where(eq(questions.textId, id))
    .orderBy(asc(questions.createdAt));
  return { ...toSummary(row, qs.length), sentences: row.sentences, questions: qs.map(toQuestion) };
}

export async function insertText(
  db: Db,
  values: {
    userId: string;
    level: Level;
    topic?: string;
    title: string;
    titlePt: string;
    sentences: Sentence[];
  },
): Promise<TextDetail> {
  const [row] = await db.insert(texts).values(values).returning();
  if (!row) throw new Error("o banco não devolveu o texto inserido");
  return { ...toSummary(row, 0), sentences: row.sentences, questions: [] };
}

export async function insertQuestion(
  db: Db,
  values: Omit<typeof questions.$inferInsert, "id" | "createdAt">,
): Promise<Question> {
  const [row] = await db.insert(questions).values(values).returning();
  if (!row) throw new Error("o banco não devolveu a pergunta inserida");
  return toQuestion(row);
}

// ---------- limites por hora ----------

const HOUR_MS = 3_600_000;

export interface Usage {
  count: number;
  /** Quando a pedida mais antiga da última hora sai da janela; nulo se não houver nenhuma. */
  oldestAt: Date | null;
}

export async function textUsageLastHour(db: Db, userId: string, now: Date): Promise<Usage> {
  const [row] = await db
    .select({ count: count(), oldestAt: min(texts.createdAt) })
    .from(texts)
    .where(
      and(
        eq(texts.userId, userId),
        eq(texts.isSample, false),
        gt(texts.createdAt, new Date(now.getTime() - HOUR_MS)),
      ),
    );
  return { count: row?.count ?? 0, oldestAt: row?.oldestAt ?? null };
}

export async function questionUsageLastHour(db: Db, userId: string, now: Date): Promise<Usage> {
  const [row] = await db
    .select({ count: count(), oldestAt: min(questions.createdAt) })
    .from(questions)
    .where(
      and(eq(questions.userId, userId), gt(questions.createdAt, new Date(now.getTime() - HOUR_MS))),
    );
  return { count: row?.count ?? 0, oldestAt: row?.oldestAt ?? null };
}

/** Segundos até liberar mais um pedido, para o cabeçalho Retry-After. */
export function secondsUntilFree(usage: Usage, now: Date) {
  if (!usage.oldestAt) return 0;
  return Math.max(1, Math.ceil((usage.oldestAt.getTime() + HOUR_MS - now.getTime()) / 1000));
}

// ---------- palavras para o prompt ----------

/**
 * Até 20 palavras em aprendizado, nesta ordem: as vencidas (mais lapses antes), depois as
 * outras com lapses, depois as mais recentes. Palavra nunca revisada conta como recente.
 * `today` é a data de hoje no fuso do aluno (AAAA-MM-DD).
 */
export async function pickPromptWords(db: Db, userId: string, today: string) {
  // due_on nulo (nunca revisada) não passa no <=, então cai no grupo das recentes.
  const group = sql<number>`CASE WHEN ${lte(vocabulary.dueOn, today)} THEN 0 WHEN ${gte(vocabulary.lapses, 1)} THEN 1 ELSE 2 END`;
  const rows = await db
    .select({ lemma: vocabulary.lemma })
    .from(vocabulary)
    .where(and(eq(vocabulary.userId, userId), eq(vocabulary.status, "learning")))
    .orderBy(
      asc(group),
      sql`CASE WHEN ${group} < 2 THEN ${vocabulary.lapses} END DESC NULLS LAST`,
      desc(vocabulary.markedAt),
      asc(vocabulary.lemmaKey),
    )
    .limit(PROMPT_WORDS_LIMIT);
  return rows.map((r) => r.lemma);
}
