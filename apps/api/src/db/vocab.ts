import {
  importWordSchema,
  lemmaKey,
  markWordRequestSchema,
  schedule,
  type ImportResult,
  type ReviewGrade,
  type VocabWord,
} from "@lesen/shared";
import { and, asc, eq, inArray } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "./client.ts";
import { vocabulary } from "./schema.ts";

type Row = typeof vocabulary.$inferSelect;
type Values = typeof vocabulary.$inferInsert;
type MarkWord = z.output<typeof markWordRequestSchema>;
type ImportWord = z.output<typeof importWordSchema>;

export const toVocabWord = (row: Row): VocabWord => ({
  lemmaKey: row.lemmaKey,
  lemma: row.lemma,
  gloss: row.gloss,
  note: row.note,
  status: row.status,
  context:
    row.contextDe === null
      ? null
      : { de: row.contextDe, pt: row.contextPt ?? "", word: row.contextWord ?? "" },
  step: row.step,
  dueOn: row.dueOn,
  reps: row.reps,
  lapses: row.lapses,
  markedAt: row.markedAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

const contextColumns = (context: MarkWord["context"]) =>
  context
    ? { contextDe: context.de, contextPt: context.pt, contextWord: context.word }
    : { contextDe: null, contextPt: null, contextWord: null };

const byKey = (userId: string, key: string) =>
  and(eq(vocabulary.userId, userId), eq(vocabulary.lemmaKey, key));

export async function listVocab(db: Db, userId: string) {
  const rows = await db
    .select()
    .from(vocabulary)
    .where(eq(vocabulary.userId, userId))
    .orderBy(asc(vocabulary.lemmaKey));
  return rows.map(toVocabWord);
}

async function findRow(db: Db, userId: string, key: string) {
  const [row] = await db.select().from(vocabulary).where(byKey(userId, key));
  return row;
}

/**
 * Marca a palavra como "Já sei" ou "Estou aprendendo". Remarcar em aprendizado mantém o
 * progresso da revisão; mudar de lista recomeça.
 */
export async function markWord(db: Db, userId: string, word: MarkWord, now: Date) {
  const key = lemmaKey(word.lemma);
  const old = await findRow(db, userId, key);

  // A partícula nunca troca a tradução nem a nota que o verbo já tem (bug 3).
  const keepText = word.particle && !!old;
  const keepProgress = old?.status === "learning" && word.status === "learning";
  const values: Values = {
    userId,
    lemmaKey: key,
    lemma: keepText ? old.lemma : word.lemma,
    gloss: (keepText && old.gloss) || word.gloss || old?.gloss || "",
    note: (keepText && old.note) || word.note || old?.note || "",
    status: word.status,
    ...(word.context
      ? contextColumns(word.context)
      : {
          contextDe: old?.contextDe ?? null,
          contextPt: old?.contextPt ?? null,
          contextWord: old?.contextWord ?? null,
        }),
    step: keepProgress ? old.step : null,
    dueOn: keepProgress ? old.dueOn : null,
    reps: keepProgress ? old.reps : 0,
    lapses: keepProgress ? old.lapses : 0,
    markedAt: now,
    updatedAt: now,
  };
  const [row] = await db
    .insert(vocabulary)
    .values(values)
    .onConflictDoUpdate({ target: [vocabulary.userId, vocabulary.lemmaKey], set: values })
    .returning();
  return toVocabWord(row!);
}

export async function unmarkWord(db: Db, userId: string, key: string) {
  const rows = await db
    .delete(vocabulary)
    .where(byKey(userId, key))
    .returning({ key: vocabulary.lemmaKey });
  return rows.length > 0;
}

export type ReviewOutcome = VocabWord | "not_found" | "not_learning";

export async function reviewWord(
  db: Db,
  userId: string,
  key: string,
  grade: ReviewGrade,
  today: string,
  now: Date,
): Promise<ReviewOutcome> {
  const old = await findRow(db, userId, key);
  if (!old) return "not_found";
  // Uma palavra que foi para "Já sei" no meio da rodada não é mais avaliada (bug 6).
  if (old.status !== "learning") return "not_learning";

  const next = schedule(old.step, grade, today);
  const [row] = await db
    .update(vocabulary)
    .set({
      step: next.step,
      dueOn: next.dueOn,
      reps: old.reps + 1,
      lapses: old.lapses + (next.lapsed ? 1 : 0),
      updatedAt: now,
    })
    .where(byKey(userId, key))
    .returning();
  return toVocabWord(row!);
}

// ---------- importação ----------

const importValues = (userId: string, word: ImportWord): Values => ({
  userId,
  lemmaKey: lemmaKey(word.lemma),
  lemma: word.lemma,
  gloss: word.gloss,
  note: word.note,
  status: word.status,
  ...contextColumns(word.context),
  step: word.step,
  dueOn: word.dueOn,
  reps: word.reps,
  lapses: word.lapses,
  markedAt: new Date(word.markedAt),
  updatedAt: new Date(word.updatedAt),
});

const sameValues = (a: Values, b: Row) =>
  (Object.keys(a) as (keyof Values)[]).every((field) => {
    const x = a[field];
    const y = b[field];
    return x instanceof Date && y instanceof Date ? x.getTime() === y.getTime() : x === y;
  });

/**
 * Junta o arquivo ao vocabulário salvo, palavra por palavra. Vale a versão alterada por
 * último (`updatedAt`); a outra só preenche tradução, nota e frase que faltem. Assim importar
 * o mesmo arquivo de novo não muda nada, e um backup antigo não desfaz revisões mais novas.
 */
export async function importWords(
  db: Db,
  userId: string,
  words: ImportWord[],
): Promise<ImportResult> {
  // Dentro do arquivo, a mesma palavra repetida fica só com a versão mais nova.
  const incoming = new Map<string, Values>();
  for (const word of words) {
    const values = importValues(userId, word);
    const seen = incoming.get(values.lemmaKey);
    if (!seen || values.updatedAt! > seen.updatedAt!) incoming.set(values.lemmaKey, values);
  }
  const result: ImportResult = { inserted: 0, updated: 0, unchanged: 0 };
  if (!incoming.size) return result;

  await db.transaction(async (tx) => {
    const keys = [...incoming.keys()];
    const existing = new Map<string, Row>();
    for (let i = 0; i < keys.length; i += 500) {
      const rows = await tx
        .select()
        .from(vocabulary)
        .where(
          and(eq(vocabulary.userId, userId), inArray(vocabulary.lemmaKey, keys.slice(i, i + 500))),
        );
      rows.forEach((row) => existing.set(row.lemmaKey, row));
    }

    for (const [key, values] of incoming) {
      const old = existing.get(key);
      if (!old) {
        await tx.insert(vocabulary).values(values);
        result.inserted++;
        continue;
      }
      const newer = values.updatedAt! > old.updatedAt;
      const winner: Values = newer ? values : { ...old };
      const other = newer ? old : values;
      const merged: Values = {
        ...winner,
        gloss: winner.gloss || other.gloss || "",
        note: winner.note || other.note || "",
        ...(winner.contextDe == null
          ? {
              contextDe: other.contextDe ?? null,
              contextPt: other.contextPt ?? null,
              contextWord: other.contextWord ?? null,
            }
          : {}),
      };
      if (sameValues(merged, old)) {
        result.unchanged++;
        continue;
      }
      await tx.update(vocabulary).set(merged).where(byKey(userId, key));
      result.updated++;
    }
  });
  return result;
}
