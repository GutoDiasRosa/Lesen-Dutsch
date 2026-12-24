import type { DictationAttempt } from "@lesen/shared";
import { describe, expect, it } from "vitest";
import { nextOpen, resultTitle, roundAccuracy } from "./dictation.ts";
import { mergeAttempt } from "./practiceQueries.ts";

const attempt = (sentenceIndex: number, accuracy: number): DictationAttempt => ({
  sentenceIndex,
  answer: "",
  accuracy,
  revealed: false,
  createdAt: "2026-12-24T12:00:00.000Z",
});

describe("nextOpen", () => {
  it("acha a próxima frase não conferida dando a volta", () => {
    expect(nextOpen(4, new Set([0, 1]))).toBe(2);
    expect(nextOpen(4, new Set([1, 3]), 3)).toBe(0);
    expect(nextOpen(3, new Set([0, 1, 2]))).toBeNull();
  });
});

describe("roundAccuracy e resultTitle", () => {
  it("faz a média e escolhe o título", () => {
    expect(roundAccuracy([attempt(0, 100), attempt(1, 0), attempt(2, 50)])).toBe(50);
    expect(roundAccuracy([])).toBe(0);
    expect(resultTitle(100)).toBe("Perfekt! 100%");
    expect(resultTitle(85)).toBe("Fast! 85%");
    expect(resultTitle(40)).toBe("40% de acerto");
  });
});

describe("mergeAttempt", () => {
  const roundId = "11111111-1111-4111-8111-111111111111";
  const other = "22222222-2222-4222-8222-222222222222";

  it("acrescenta na rodada atual em ordem e não duplica a frase", () => {
    const round = { roundId, attempts: [attempt(2, 50)] };
    const merged = mergeAttempt(round, { roundId, attempt: attempt(0, 100), counted: true });
    expect(merged.attempts.map((a) => a.sentenceIndex)).toEqual([0, 2]);
    const again = mergeAttempt(merged, { roundId, attempt: attempt(0, 100), counted: false });
    expect(again.attempts).toHaveLength(2);
  });

  it("rodada nova substitui a anterior", () => {
    const round = { roundId, attempts: [attempt(0, 100)] };
    expect(mergeAttempt(round, { roundId: other, attempt: attempt(1, 0), counted: true })).toEqual({
      roundId: other,
      attempts: [attempt(1, 0)],
    });
  });
});
