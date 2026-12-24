import type { Sentence, VocabWord } from "@lesen/shared";
import { describe, expect, it } from "vitest";
import {
  ankiCsv,
  ImportFileError,
  listText,
  markRequest,
  parseImportFile,
  vocabFile,
} from "./vocab.ts";

const sentence: Sentence = {
  de: "Sie steht früh auf.",
  pt: "Ela levanta cedo.",
  tokens: [
    { t: "Sie", l: "sie", g: "ela" },
    { t: "steht", l: "aufstehen", g: "levanta" },
    { t: "auf", l: "aufstehen", g: "(parte do verbo)", p: true },
  ],
};

const word = (extra: Partial<VocabWord>): VocabWord => ({
  lemmaKey: "x",
  lemma: "x",
  gloss: "",
  note: "",
  status: "learning",
  context: null,
  step: null,
  dueOn: null,
  reps: 0,
  lapses: 0,
  markedAt: "2026-12-01T12:00:00.000Z",
  updatedAt: "2026-12-01T12:00:00.000Z",
  ...extra,
});

describe("markRequest", () => {
  it("bug 3: a partícula grava a tradução do verbo, não a própria nota", () => {
    expect(markRequest(sentence.tokens[2]!, sentence, "learning")).toEqual({
      lemma: "aufstehen",
      gloss: "levanta",
      note: "",
      status: "learning",
      particle: true,
      context: { de: "Sie steht früh auf.", pt: "Ela levanta cedo.", word: "auf" },
    });
  });

  it("palavra comum usa a forma de dicionário e a própria tradução", () => {
    expect(markRequest(sentence.tokens[1]!, sentence, "known")).toMatchObject({
      lemma: "aufstehen",
      gloss: "levanta",
      particle: false,
    });
  });
});

describe("exportar", () => {
  const words = [
    word({
      lemma: "Übung",
      gloss: "exercício",
      note: "feminino",
      context: { de: 'Sie sagt: "Ja, gern."', pt: "Ela diz: sim.", word: "sagt" },
    }),
    word({ lemma: "Apfel", gloss: "maçã" }),
    word({ lemma: "schnell", gloss: "rápido", status: "known" }),
  ];

  it("CSV do Anki tem cabeçalho, só palavras em aprendizado e aspas escapadas", () => {
    expect(ankiCsv(words).split("\n")).toEqual([
      "#separator:Comma",
      "#html:false",
      "#columns:Alemão,Português,Frase,Tradução da frase,Tags",
      "#tags column:5",
      "Apfel,maçã,,,lesen aprendendo",
      'Übung,exercício (feminino),"Sie sagt: ""Ja, gern.""",Ela diz: sim.,lesen aprendendo',
    ]);
  });

  it("lista para copiar separa as duas listas", () => {
    expect(listText(words)).toBe(
      "Estou aprendendo:\nApfel — maçã\nÜbung — exercício\n\nJá sei:\nschnell — rápido",
    );
  });

  it("o backup volta igual pela importação", () => {
    const parsed = parseImportFile(vocabFile(words));
    expect(parsed.skipped).toBe(0);
    expect(parsed.items.map((i) => i.lemma)).toEqual(["Übung", "Apfel", "schnell"]);
    expect(parsed.items[0]).toMatchObject({ note: "feminino", context: words[0]!.context });
  });
});

describe("parseImportFile", () => {
  it("lê o vocabulário do protótipo, com datas em milissegundos", () => {
    const due = new Date(2026, 11, 30, 9).getTime();
    const t = Date.UTC(2026, 11, 1, 12);
    const proto = {
      kommen: {
        k: "kommen",
        l: "kommen",
        g: "vir",
        n: "",
        st: "learning",
        t,
        lv: 2,
        due,
        reps: 3,
        lapses: 1,
        cx: "Er kommt.",
        cxp: "Ele vem.",
        cw: "kommt",
      },
      gehen: { k: "gehen", l: "gehen", g: "ir", st: "learning", t, lv: -1, due },
      gut: { k: "gut", l: "gut", g: "bom", st: "known", t },
    };
    const { items, skipped } = parseImportFile(JSON.stringify(proto));
    expect(skipped).toBe(0);
    expect(items[0]).toEqual({
      lemma: "kommen",
      gloss: "vir",
      note: "",
      status: "learning",
      context: { de: "Er kommt.", pt: "Ele vem.", word: "kommt" },
      step: 2,
      dueOn: "2026-12-30",
      reps: 3,
      lapses: 1,
      markedAt: "2026-12-01T12:00:00.000Z",
      updatedAt: "2026-12-01T12:00:00.000Z",
    });
    expect(items[1]).toMatchObject({ step: 0, reps: 0 });
    expect(items[2]).toMatchObject({ status: "known", step: null, dueOn: null });
  });

  it("deixa de fora o que não entende e conta quantas", () => {
    const file = JSON.stringify([
      { k: "a", l: "a", st: "talvez" },
      { k: "b", l: "b", st: "known", g: "b" },
    ]);
    expect(parseImportFile(file)).toMatchObject({ skipped: 1, items: [{ lemma: "b" }] });
  });

  it("explica quando o arquivo não serve", () => {
    expect(() => parseImportFile("não é json")).toThrow(ImportFileError);
    expect(() => parseImportFile('{"format":"outra-coisa"}')).toThrow(ImportFileError);
    expect(() => parseImportFile('[{"x":1}]')).toThrow(ImportFileError);
  });
});
