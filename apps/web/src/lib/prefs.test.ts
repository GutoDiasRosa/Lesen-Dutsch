import { describe, expect, it } from "vitest";
import { parsePrefs } from "./prefs.ts";

const defaults = {
  level: "A2",
  length: "medium",
  topic: "",
  voice: "",
  rate: 0.9,
  showTranslation: false,
  textId: null,
  tab: "read",
  hideContext: false,
  lenientUmlauts: false,
  caseSensitive: false,
};

describe("parsePrefs", () => {
  it("usa os padrões sem nada salvo ou com JSON estragado", () => {
    expect(parsePrefs(null)).toEqual(defaults);
    expect(parsePrefs("{quebrado")).toEqual(defaults);
    expect(parsePrefs("42")).toEqual(defaults);
  });

  it("mantém a voz e a velocidade salvas", () => {
    const saved = JSON.stringify({ voice: "Google Deutsch", rate: 1.1 });
    expect(parsePrefs(saved)).toMatchObject({ voice: "Google Deutsch", rate: 1.1 });
  });

  it("troca só o campo inválido pelo padrão", () => {
    const saved = JSON.stringify({ level: "C2", rate: 9, voice: "Anna", tab: "texts" });
    expect(parsePrefs(saved)).toEqual({ ...defaults, voice: "Anna", tab: "texts" });
  });
});
