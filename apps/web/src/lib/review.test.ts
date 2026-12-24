import { describe, expect, it } from "vitest";
import { afterGrade, nextCard, remaining, startSession } from "./review.ts";

const learning = (...keys: string[]) => {
  const set = new Set(keys);
  return (key: string) => set.has(key);
};

describe("rodada de revisão", () => {
  it("começa pelo primeiro card e conta os restantes", () => {
    const s = startSession(["a", "b", "c"], learning("a", "b", "c"));
    expect(s.current).toBe("a");
    expect(remaining(s)).toBe(3);
  });

  it("Errei põe o card no fim da fila e não conta como revisado", () => {
    const isL = learning("a", "b");
    const s = afterGrade(startSession(["a", "b"], isL), "again", 0, isL);
    expect(s).toMatchObject({ current: "b", queue: ["a"], done: 0 });
  });

  it("Fácil com folga para no card e oferece mover para Já sei", () => {
    const isL = learning("a", "b");
    const s = afterGrade(startSession(["a", "b"], isL), "easy", 3, isL);
    expect(s).toMatchObject({ current: "a", graduate: "a", done: 1 });
    expect(nextCard(s, isL)).toMatchObject({ current: "b", graduate: null });
  });

  it("bug 6: pula a palavra que foi para Já sei no meio da rodada", () => {
    const s = startSession(["a", "b", "c"], learning("a", "b", "c"));
    const next = afterGrade(s, "hard", 0, learning("a", "c"));
    expect(next.current).toBe("c");
  });

  it("acaba quando não sobra palavra em aprendizado", () => {
    const s = startSession(["a"], learning("a"));
    expect(afterGrade(s, "easy", 1, learning("a"))).toMatchObject({ current: null, done: 1 });
  });
});
