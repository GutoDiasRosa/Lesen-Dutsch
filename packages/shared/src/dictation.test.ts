import { describe, expect, it } from "vitest";
import { gradeDictation } from "./dictation.ts";

const ref = "Lena trinkt einen Kaffee.";

describe("gradeDictation", () => {
  it("frase igual vale 100%, sem ligar para pontuação nem maiúsculas", () => {
    expect(gradeDictation(ref, "lena trinkt einen kaffee")).toMatchObject({
      accuracy: 100,
      errors: 0,
    });
  });

  it("palavra trocada conta um erro só", () => {
    const r = gradeDictation(ref, "Lena trinkt einen Tee.");
    expect(r.errors).toBe(1);
    expect(r.accuracy).toBe(75);
    expect(r.words.at(-1)).toEqual({ kind: "wrong", word: "Tee.", expected: "Kaffee." });
  });

  it("marca o que faltou e o que sobrou", () => {
    const r = gradeDictation(ref, "Lena trinkt heute Kaffee");
    expect(r.words.map((w) => w.kind)).toEqual(["ok", "ok", "wrong", "ok"]);
    const missing = gradeDictation(ref, "Lena trinkt Kaffee");
    expect(missing.words.map((w) => w.kind)).toEqual(["ok", "ok", "missing", "ok"]);
    expect(missing.accuracy).toBe(75);
    const extra = gradeDictation(ref, "Lena trinkt gern einen Kaffee");
    expect(extra.words.map((w) => w.kind)).toEqual(["ok", "ok", "extra", "ok", "ok"]);
  });

  it("Aceitar sem trema aceita a e ae por ä, e ss por ß", () => {
    const s = "Das Mädchen grüßt.";
    expect(gradeDictation(s, "Das Madchen grusst").accuracy).toBe(33);
    const lenient = { lenientUmlauts: true };
    expect(gradeDictation(s, "Das Madchen grusst", lenient).accuracy).toBe(100);
    expect(gradeDictation(s, "Das Maedchen gruesst", lenient).accuracy).toBe(100);
    expect(gradeDictation(s, "Das Mädchen grüßt", lenient).accuracy).toBe(100);
  });

  it("Cobrar maiúsculas conta substantivo em minúscula como erro", () => {
    expect(gradeDictation(ref, "Lena trinkt einen kaffee", { caseSensitive: true }).accuracy).toBe(
      75,
    );
  });

  it("resposta muito longa não passa de 0%", () => {
    expect(gradeDictation("Ja.", "nein nein nein nein").accuracy).toBe(0);
  });

  it("mantém o apóstrofo dentro da palavra", () => {
    expect(gradeDictation("Wie geht's?", "wie geht’s").accuracy).toBe(100);
  });
});
