import type { DictationAttempt } from "@lesen/shared";

/** Primeira frase ainda não conferida, a partir de `from` e dando a volta; nula se acabou. */
export function nextOpen(count: number, done: Set<number>, from = 0): number | null {
  for (let k = 0; k < count; k++) {
    const i = (from + k) % count;
    if (!done.has(i)) return i;
  }
  return null;
}

/** Média da rodada, de 0 a 100. */
export function roundAccuracy(attempts: DictationAttempt[]) {
  if (!attempts.length) return 0;
  return Math.round(attempts.reduce((sum, a) => sum + a.accuracy, 0) / attempts.length);
}

export function resultTitle(accuracy: number) {
  if (accuracy === 100) return "Perfekt! 100%";
  if (accuracy >= 80) return `Fast! ${accuracy}%`;
  return `${accuracy}% de acerto`;
}
