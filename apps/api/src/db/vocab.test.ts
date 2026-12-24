import { importWordSchema, markWordRequestSchema, type ImportWord } from "@lesen/shared";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { OWNER_ID } from "../auth.ts";
import { createTestDb } from "../test/db.ts";
import { vocabulary } from "./schema.ts";
import { importWords, listVocab, markWord, reviewWord, unmarkWord } from "./vocab.ts";

const OTHER_ID = "00000000-0000-4000-8000-000000000002";
const { db, close } = await createTestDb(OWNER_ID, OTHER_ID);
afterAll(close);
beforeEach(async () => {
  await db.delete(vocabulary);
});

const at = (day: number) => new Date(Date.UTC(2026, 11, day, 12));
const mark = (body: Parameters<typeof markWordRequestSchema.parse>[0], day = 1) =>
  markWord(db, OWNER_ID, markWordRequestSchema.parse(body), at(day));
const imported = (items: ImportWord[]) =>
  importWords(
    db,
    OWNER_ID,
    items.map((i) => importWordSchema.parse(i)),
  );

describe("markWord", () => {
  it("bug 3: marcar a partícula não sobrescreve a tradução salva do verbo", async () => {
    await mark({
      lemma: "aufstehen",
      gloss: "levantar-se",
      note: "verbo separável",
      status: "learning",
    });
    const word = await mark({
      lemma: "aufstehen",
      gloss: "parte do verbo separável aufstehen",
      note: "partícula",
      status: "learning",
      particle: true,
    });
    expect(word.gloss).toBe("levantar-se");
    expect(word.note).toBe("verbo separável");
  });

  it("partícula de um verbo novo grava a tradução herdada do verbo", async () => {
    const word = await mark({
      lemma: "aufwachen",
      gloss: "acorda",
      status: "learning",
      particle: true,
    });
    expect(word).toMatchObject({ lemmaKey: "aufwachen", gloss: "acorda" });
  });

  it("usa a forma de dicionário em minúsculas como chave e não duplica", async () => {
    await mark({ lemma: "Der Zug", gloss: "o trem", status: "learning" });
    await mark({ lemma: "der Zug", gloss: "", status: "known" });
    const items = await listVocab(db, OWNER_ID);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ lemmaKey: "der zug", gloss: "o trem", status: "known" });
  });

  it("remarcar em aprendizado mantém o progresso; mudar de lista recomeça", async () => {
    await mark({ lemma: "kommen", gloss: "vir", status: "learning" });
    await reviewWord(db, OWNER_ID, "kommen", "easy", "2026-12-01", at(1));
    const again = await mark({ lemma: "kommen", gloss: "vir", status: "learning" }, 2);
    expect(again).toMatchObject({ step: 1, dueOn: "2026-12-04", reps: 1 });

    await mark({ lemma: "kommen", status: "known" }, 3);
    const back = await mark({ lemma: "kommen", status: "learning" }, 4);
    expect(back).toMatchObject({ step: null, dueOn: null, reps: 0, lapses: 0, gloss: "vir" });
  });

  it("guarda a frase de contexto e mantém a antiga quando a nova não vem", async () => {
    const context = { de: "Der Zug kommt.", pt: "O trem chega.", word: "kommt" };
    await mark({ lemma: "kommen", gloss: "vir", status: "learning", context });
    const word = await mark({ lemma: "kommen", gloss: "vir", status: "learning" });
    expect(word.context).toEqual(context);
  });
});

describe("unmarkWord", () => {
  it("apaga só a palavra do próprio usuário", async () => {
    await mark({ lemma: "gehen", gloss: "ir", status: "known" });
    expect(await unmarkWord(db, OTHER_ID, "gehen")).toBe(false);
    expect(await unmarkWord(db, OWNER_ID, "gehen")).toBe(true);
    expect(await listVocab(db, OWNER_ID)).toEqual([]);
  });
});

describe("reviewWord", () => {
  it("Errei conta lapso e deixa vencida hoje; Fácil depois leva a 3 dias", async () => {
    await mark({ lemma: "lesen", gloss: "ler", status: "learning" });
    const again = await reviewWord(db, OWNER_ID, "lesen", "again", "2026-12-24", at(24));
    expect(again).toMatchObject({ step: 0, dueOn: "2026-12-24", reps: 1, lapses: 1 });
    const easy = await reviewWord(db, OWNER_ID, "lesen", "easy", "2026-12-24", at(24));
    expect(easy).toMatchObject({ step: 1, dueOn: "2026-12-27", reps: 2, lapses: 1 });
  });

  it("bug 6: não avalia palavra que já está em Já sei", async () => {
    await mark({ lemma: "lesen", gloss: "ler", status: "known" });
    expect(await reviewWord(db, OWNER_ID, "lesen", "easy", "2026-12-24", at(24))).toBe(
      "not_learning",
    );
    expect(await reviewWord(db, OWNER_ID, "xyz", "easy", "2026-12-24", at(24))).toBe("not_found");
  });

  it("não mexe em marked_at, que guarda quando a palavra foi marcada", async () => {
    const marked = await mark({ lemma: "lesen", gloss: "ler", status: "learning" }, 1);
    const reviewed = await reviewWord(db, OWNER_ID, "lesen", "hard", "2026-12-24", at(24));
    expect(reviewed).toMatchObject({ markedAt: marked.markedAt, updatedAt: at(24).toISOString() });
  });
});

describe("importWords", () => {
  const backup: ImportWord[] = [
    {
      lemma: "der Bahnhof",
      gloss: "a estação",
      status: "learning",
      context: { de: "Ich bin am Bahnhof.", pt: "Estou na estação.", word: "Bahnhof" },
      step: 2,
      dueOn: "2026-12-30",
      reps: 3,
      lapses: 1,
      markedAt: at(1).toISOString(),
      updatedAt: at(10).toISOString(),
    },
    {
      lemma: "schnell",
      gloss: "rápido",
      status: "known",
      markedAt: at(2).toISOString(),
      updatedAt: at(2).toISOString(),
    },
  ];

  it("importar o mesmo arquivo duas vezes não duplica nem muda nada", async () => {
    expect(await imported(backup)).toEqual({ inserted: 2, updated: 0, unchanged: 0 });
    const first = await listVocab(db, OWNER_ID);
    expect(await imported(backup)).toEqual({ inserted: 0, updated: 0, unchanged: 2 });
    expect(await listVocab(db, OWNER_ID)).toEqual(first);
  });

  it("um backup antigo não desfaz revisões feitas depois", async () => {
    await imported(backup);
    await reviewWord(db, OWNER_ID, "der bahnhof", "easy", "2026-12-30", at(30));
    const progress = (await listVocab(db, OWNER_ID)).find((w) => w.lemmaKey === "der bahnhof");

    expect(await imported(backup)).toEqual({ inserted: 0, updated: 0, unchanged: 2 });
    const after = (await listVocab(db, OWNER_ID)).find((w) => w.lemmaKey === "der bahnhof");
    expect(after).toEqual(progress);
    expect(after).toMatchObject({ step: 3, reps: 4 });
  });

  it("um arquivo mais novo atualiza, e o lado perdedor só preenche o que falta", async () => {
    await mark({ lemma: "schnell", gloss: "", status: "learning" }, 1);
    const result = await imported([backup[1]!]);
    expect(result).toEqual({ inserted: 0, updated: 1, unchanged: 0 });
    const [word] = await listVocab(db, OWNER_ID);
    expect(word).toMatchObject({ status: "known", gloss: "rápido" });
  });

  it("mantém a versão mais nova da mesma palavra repetida no arquivo", async () => {
    const older = { ...backup[1]!, gloss: "velho", updatedAt: at(1).toISOString() };
    expect(await imported([backup[1]!, older])).toEqual({ inserted: 1, updated: 0, unchanged: 0 });
    expect((await listVocab(db, OWNER_ID))[0]?.gloss).toBe("rápido");
  });
});
