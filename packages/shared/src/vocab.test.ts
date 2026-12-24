import { describe, expect, it } from "vitest";
import { addDays, daysBetween, isDue, lemmaKey, nextStep, schedule } from "./vocab.ts";

describe("nextStep", () => {
  it("palavra nova: Difícil leva a 1 dia, Fácil a 3 dias", () => {
    expect(nextStep(null, "hard")).toBe(0);
    expect(nextStep(null, "easy")).toBe(1);
  });

  it("depois de Errei, Fácil leva a 3 dias", () => {
    const afterAgain = nextStep(4, "again");
    expect(afterAgain).toBe(0);
    expect(nextStep(afterAgain, "easy")).toBe(1);
  });

  it("Fácil sobe um degrau e para no último", () => {
    expect(nextStep(1, "easy")).toBe(2);
    expect(nextStep(5, "easy")).toBe(5);
  });

  it("Difícil não desce de degrau", () => {
    expect(nextStep(3, "hard")).toBe(3);
  });
});

describe("schedule", () => {
  it("Errei deixa a palavra vencida hoje e conta um lapso", () => {
    expect(schedule(2, "again", "2026-12-24")).toEqual({
      step: 0,
      dueOn: "2026-12-24",
      lapsed: true,
    });
  });

  it("vence por dia do calendário, atravessando mês e ano", () => {
    expect(schedule(null, "easy", "2026-12-30").dueOn).toBe("2027-01-02");
    expect(schedule(2, "easy", "2026-02-25").dueOn).toBe("2026-03-12");
  });
});

describe("datas", () => {
  it("soma e conta dias sem depender do fuso", () => {
    expect(addDays("2026-03-28", 2)).toBe("2026-03-30");
    expect(daysBetween("2026-12-24", "2027-01-03")).toBe(10);
  });
});

describe("isDue", () => {
  it("só palavras em aprendizado vencem, e nunca revisada vence já", () => {
    expect(isDue({ status: "learning", dueOn: null }, "2026-12-24")).toBe(true);
    expect(isDue({ status: "learning", dueOn: "2026-12-24" }, "2026-12-24")).toBe(true);
    expect(isDue({ status: "learning", dueOn: "2026-12-25" }, "2026-12-24")).toBe(false);
    expect(isDue({ status: "known", dueOn: null }, "2026-12-24")).toBe(false);
  });
});

describe("lemmaKey", () => {
  it("ignora espaços e maiúsculas, mantendo trema e ß", () => {
    expect(lemmaKey("  Die Straße ")).toBe("die straße");
    expect(lemmaKey("ÜBEN")).toBe("üben");
  });
});
