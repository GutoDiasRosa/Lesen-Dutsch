import { LEVELS, type Sentence } from "@lesen/shared";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const levelEnum = pgEnum("level", LEVELS);
export const vocabStatusEnum = pgEnum("vocab_status", ["learning", "known"]);

export const users = pgTable("users", {
  id: uuid().primaryKey().defaultRandom(),
  createdAt: createdAt(),
});

export const texts = pgTable(
  "texts",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    level: levelEnum().notNull(),
    topic: text(),
    title: text().notNull(),
    titlePt: text("title_pt").notNull().default(""),
    sentences: jsonb().$type<Sentence[]>().notNull(),
    isSample: boolean("is_sample").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    index("texts_user_created_idx").on(t.userId, t.createdAt),
    uniqueIndex("texts_one_sample_per_user")
      .on(t.userId)
      .where(sql`${t.isSample}`),
  ],
);

export const questions = pgTable(
  "questions",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    textId: uuid("text_id")
      .notNull()
      .references(() => texts.id, { onDelete: "cascade" }),
    question: text().notNull(),
    questionPt: text("question_pt").notNull().default(""),
    options: jsonb().$type<string[]>().notNull(),
    answer: smallint().notNull(),
    explainDe: text("explain_de").notNull().default(""),
    explainPt: text("explain_pt").notNull().default(""),
    picked: smallint(),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("questions_text_idx").on(t.textId, t.createdAt),
    index("questions_user_created_idx").on(t.userId, t.createdAt),
    check("questions_answer_check", sql`${t.answer} >= 0`),
    check("questions_picked_check", sql`${t.picked} IS NULL OR ${t.picked} >= 0`),
  ],
);

/** Uma linha por palavra marcada. `lemma_key` é a forma de dicionário em minúsculas. */
export const vocabulary = pgTable(
  "vocabulary",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    lemmaKey: text("lemma_key").notNull(),
    lemma: text().notNull(),
    gloss: text().notNull().default(""),
    note: text().notNull().default(""),
    status: vocabStatusEnum().notNull(),
    contextDe: text("context_de"),
    contextPt: text("context_pt"),
    contextWord: text("context_word"),
    /** Degrau da revisão espaçada; nulo enquanto a palavra nunca foi revisada. */
    step: smallint(),
    dueOn: date("due_on"),
    reps: integer().notNull().default(0),
    lapses: integer().notNull().default(0),
    /** Quando foi marcada (ou remarcada) no texto. Revisar não mexe aqui. */
    markedAt: timestamp("marked_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.lemmaKey] }),
    index("vocabulary_user_status_due_idx").on(t.userId, t.status, t.dueOn),
    check("vocabulary_lemma_key_lower", sql`${t.lemmaKey} = lower(${t.lemmaKey})`),
  ],
);

export const dictationAttempts = pgTable(
  "dictation_attempts",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    textId: uuid("text_id")
      .notNull()
      .references(() => texts.id, { onDelete: "cascade" }),
    /** Cada "Refazer o ditado" começa uma rodada nova. */
    roundId: uuid("round_id").notNull(),
    sentenceIndex: smallint("sentence_index").notNull(),
    answer: text().notNull().default(""),
    accuracy: smallint().notNull(),
    /** "Mostrar resposta" sem tentar: vale 0%. */
    revealed: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    // Só a primeira conferência de cada frase conta na rodada.
    uniqueIndex("dictation_round_sentence_uq").on(t.roundId, t.sentenceIndex),
    index("dictation_user_text_idx").on(t.userId, t.textId),
    check("dictation_accuracy_check", sql`${t.accuracy} BETWEEN 0 AND 100`),
  ],
);

const bytea = customType<{ data: Buffer; driverData: Buffer | Uint8Array }>({
  dataType: () => "bytea",
  // O pg devolve Buffer; o PGlite dos testes, Uint8Array.
  fromDriver: (value) => Buffer.from(value),
});

/**
 * Áudio gerado pelo Google, guardado pelo conteúdo: a mesma frase na mesma voz é gerada uma vez
 * só, para qualquer texto. `user_id` diz quem pediu primeiro e serve ao limite por hora.
 */
export const ttsAudio = pgTable(
  "tts_audio",
  {
    key: text().primaryKey(),
    voice: text().notNull(),
    text: text().notNull(),
    audio: bytea().notNull(),
    chars: integer().notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [index("tts_audio_user_created_idx").on(t.userId, t.createdAt)],
);
