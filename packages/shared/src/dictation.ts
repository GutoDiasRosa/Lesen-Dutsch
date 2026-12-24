import { z } from "zod";

// ---------- correção ----------

export interface DictationOptions {
  /** "Aceitar sem trema": a ou ae por ä (o/oe, u/ue) e ss por ß. */
  lenientUmlauts?: boolean;
  /** "Cobrar maiúsculas". */
  caseSensitive?: boolean;
}

/** Uma palavra da correção, na ordem da frase. */
export type DiffWord =
  | { kind: "ok"; word: string }
  /** Palavra trocada: conta um erro só. */
  | { kind: "wrong"; word: string; expected: string }
  | { kind: "extra"; word: string }
  | { kind: "missing"; word: string };

export interface DictationGrade {
  /** De 0 a 100. */
  accuracy: number;
  words: DiffWord[];
  errors: number;
}

interface Word {
  raw: string;
  key: string;
}

/** Tira pontuação e aspas; mantém letras, números e apóstrofo do meio da palavra. */
const clean = (w: string) =>
  w
    .replace(/[’‘`´]/g, "'")
    .replace(/[^\p{L}\p{N}']/gu, "")
    .replace(/^'+|'+$/g, "");

const words = (text: string): Word[] =>
  text
    .split(/\s+/)
    .map((raw) => ({ raw, key: clean(raw) }))
    .filter((w) => w.key);

const UMLAUT_AE: Record<string, string> = {
  ä: "ae",
  ö: "oe",
  ü: "ue",
  Ä: "Ae",
  Ö: "Oe",
  Ü: "Ue",
  ß: "ss",
  ẞ: "SS",
};
const UMLAUT_A: Record<string, string> = {
  ...UMLAUT_AE,
  ä: "a",
  ö: "o",
  ü: "u",
  Ä: "A",
  Ö: "O",
  Ü: "U",
};
const replaceUmlauts = (s: string, map: Record<string, string>) =>
  s.replace(/[äöüÄÖÜßẞ]/g, (c) => map[c] ?? c);

function sameWord(expected: string, typed: string, options: DictationOptions) {
  const base = (s: string) => (options.caseSensitive ? s : s.toLowerCase());
  const a = base(expected);
  const b = base(typed);
  if (a === b) return true;
  if (!options.lenientUmlauts) return false;
  return (
    replaceUmlauts(a, UMLAUT_AE) === replaceUmlauts(b, UMLAUT_AE) ||
    replaceUmlauts(a, UMLAUT_A) === replaceUmlauts(b, UMLAUT_A)
  );
}

/**
 * Compara a resposta com a frase palavra por palavra (distância de edição). Trocar uma palavra
 * vale um erro, como faltar ou sobrar uma. A nota é a parte da frase que ficou certa.
 */
export function gradeDictation(
  reference: string,
  answer: string,
  options: DictationOptions = {},
): DictationGrade {
  const ref = words(reference);
  const hyp = words(answer);
  const m = ref.length;
  const n = hyp.length;
  const same = (i: number, j: number) => sameWord(ref[i]!.key, hyp[j]!.key, options);

  // d[i][j] = erros para alinhar ref[i..] com hyp[j..].
  const d = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m; i >= 0; i--) {
    for (let j = n; j >= 0; j--) {
      if (i === m) d[i]![j] = n - j;
      else if (j === n) d[i]![j] = m - i;
      else
        d[i]![j] = Math.min(
          d[i + 1]![j + 1]! + (same(i, j) ? 0 : 1),
          d[i + 1]![j]! + 1,
          d[i]![j + 1]! + 1,
        );
    }
  }

  const out: DiffWord[] = [];
  let i = 0;
  let j = 0;
  while (i < m || j < n) {
    const here = d[i]![j]!;
    if (i < m && j < n && same(i, j) && here === d[i + 1]![j + 1]) {
      out.push({ kind: "ok", word: hyp[j]!.raw });
      i++;
      j++;
    } else if (i < m && j < n && here === d[i + 1]![j + 1]! + 1) {
      out.push({ kind: "wrong", word: hyp[j]!.raw, expected: ref[i]!.raw });
      i++;
      j++;
    } else if (j < n && here === d[i]![j + 1]! + 1) {
      out.push({ kind: "extra", word: hyp[j]!.raw });
      j++;
    } else {
      out.push({ kind: "missing", word: ref[i]!.raw });
      i++;
    }
  }

  const errors = d[0]![0]!;
  const accuracy = m ? Math.round((100 * Math.max(0, m - errors)) / m) : 0;
  return { accuracy, words: out, errors };
}

// ---------- API ----------

const ANSWER_MAX_LENGTH = 2000;

export const dictationAttemptRequestSchema = z
  .object({
    textId: z.uuid(),
    /** Cada "Refazer o ditado" gera um novo no navegador. */
    roundId: z.uuid(),
    sentenceIndex: z.number().int().nonnegative(),
    answer: z.string().max(ANSWER_MAX_LENGTH).default(""),
    /** "Mostrar resposta" antes de conferir: vale 0%. */
    revealed: z.boolean().default(false),
    lenientUmlauts: z.boolean().default(false),
    caseSensitive: z.boolean().default(false),
  })
  .refine((a) => a.revealed || a.answer.trim() !== "", {
    message: "escreva a frase ou peça a resposta",
    path: ["answer"],
  });
export type DictationAttemptRequest = z.input<typeof dictationAttemptRequestSchema>;

export const dictationAttemptSchema = z.object({
  sentenceIndex: z.number().int().nonnegative(),
  answer: z.string(),
  accuracy: z.number().int().min(0).max(100),
  revealed: z.boolean(),
  createdAt: z.iso.datetime(),
});
export type DictationAttempt = z.infer<typeof dictationAttemptSchema>;

/** A rodada mais recente do texto. Sem tentativa ainda, `roundId` é nulo. */
export const dictationRoundSchema = z.object({
  roundId: z.uuid().nullable(),
  attempts: z.array(dictationAttemptSchema),
});
export type DictationRound = z.infer<typeof dictationRoundSchema>;

export const dictationAttemptResultSchema = z.object({
  roundId: z.uuid(),
  attempt: dictationAttemptSchema,
  /** Falso quando a frase já tinha sido conferida nesta rodada: vale a primeira. */
  counted: z.boolean(),
});
export type DictationAttemptResult = z.infer<typeof dictationAttemptResultSchema>;

export const answerQuestionRequestSchema = z.object({ picked: z.number().int().nonnegative() });

export const statsSchema = z.object({
  dictation: z.object({
    attempts: z.number().int().nonnegative(),
    /** Média das frases conferidas; nula sem nenhuma. */
    accuracy: z.number().int().min(0).max(100).nullable(),
  }),
  questions: z.object({
    answered: z.number().int().nonnegative(),
    right: z.number().int().nonnegative(),
  }),
});
export type Stats = z.infer<typeof statsSchema>;
