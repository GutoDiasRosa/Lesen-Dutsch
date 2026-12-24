import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { OWNER_ID } from "../auth.ts";
import { createTestDb } from "../test/db.ts";
import { pickPromptWords, PROMPT_WORDS_LIMIT, secondsUntilFree } from "./repo.ts";
import { vocabulary } from "./schema.ts";

const { db, close } = await createTestDb(OWNER_ID);
afterAll(close);
beforeEach(async () => {
  await db.delete(vocabulary);
});

type Word = Partial<typeof vocabulary.$inferInsert> & { lemma: string };
const at = (day: number) => new Date(Date.UTC(2026, 11, day, 12));

async function addWords(words: Word[]) {
  await db.insert(vocabulary).values(
    words.map((w) => ({
      userId: OWNER_ID,
      lemmaKey: w.lemma.toLowerCase(),
      status: "learning" as const,
      markedAt: at(1),
      ...w,
    })),
  );
}

describe("pickPromptWords", () => {
  const today = "2026-12-24";

  it("põe as vencidas primeiro (mais lapses antes), depois as com lapses, depois as recentes", async () => {
    await addWords([
      { lemma: "recente-velha", markedAt: at(2) },
      { lemma: "nunca-revisada", markedAt: at(20) },
      { lemma: "lapsa-1", lapses: 1, dueOn: "2026-12-30" },
      { lemma: "lapsa-3", lapses: 3, dueOn: "2026-12-30" },
      { lemma: "vencida-0", dueOn: "2026-12-20", step: 1, reps: 1 },
      { lemma: "vencida-2", dueOn: "2026-12-24", lapses: 2, reps: 4 },
      { lemma: "vence-amanha", dueOn: "2026-12-25", markedAt: at(10), reps: 1 },
      { lemma: "ja-sei", status: "known", dueOn: "2026-12-01", lapses: 9 },
    ]);
    expect(await pickPromptWords(db, OWNER_ID, today)).toEqual([
      "vencida-2",
      "vencida-0",
      "lapsa-3",
      "lapsa-1",
      "nunca-revisada",
      "vence-amanha",
      "recente-velha",
    ]);
  });

  it(`devolve no máximo ${PROMPT_WORDS_LIMIT} palavras`, async () => {
    await addWords(Array.from({ length: 25 }, (_, i) => ({ lemma: `wort${i}` })));
    expect(await pickPromptWords(db, OWNER_ID, today)).toHaveLength(PROMPT_WORDS_LIMIT);
  });
});

describe("secondsUntilFree", () => {
  const now = new Date("2026-12-24T12:00:00Z");

  it("conta até o pedido mais antigo sair da janela de uma hora", () => {
    const oldestAt = new Date("2026-12-24T11:15:00Z");
    expect(secondsUntilFree({ count: 3, oldestAt }, now)).toBe(15 * 60);
  });

  it("nunca devolve menos de 1 segundo", () => {
    const oldestAt = new Date("2026-12-24T10:59:59.900Z");
    expect(secondsUntilFree({ count: 3, oldestAt }, now)).toBe(1);
  });
});
