import {
  importWordSchema,
  lemmaKey,
  REVIEW_STEPS,
  VOCAB_FILE_FORMAT,
  vocabFileSchema,
  type ImportWord,
  type MarkWordRequest,
  type Sentence,
  type Token,
  type VocabStatus,
  type VocabWord,
} from "@lesen/shared";
import { localDate } from "./date.ts";
import { tokenInfo } from "./segment.ts";

/** Chave da palavra de um trecho. A partícula usa a forma do verbo, então cai na mesma. */
export const tokenKey = (token: Token) => lemmaKey(token.l || token.t);

/** O que gravar ao marcar um trecho do texto. */
export function markRequest(
  token: Token,
  sentence: Sentence,
  status: VocabStatus,
): MarkWordRequest {
  const info = tokenInfo(token, sentence.tokens);
  return {
    lemma: (token.l || token.t).trim(),
    // A partícula leva a tradução do verbo da frase, nunca a própria nota (bug 3).
    gloss: info.gloss,
    // A nota automática "parte do verbo separável" só explica o tooltip; não vai para a lista.
    note: token.n ?? "",
    status,
    particle: !!token.p,
    context: { de: sentence.de, pt: sentence.pt, word: token.t },
  };
}

export const byLemma = (a: VocabWord, b: VocabWord) => a.lemma.localeCompare(b.lemma, "de");

export const daysLabel = (days: number) => (days === 1 ? "1 dia" : `${days} dias`);
export const stepLabel = (step: number) => daysLabel(REVIEW_STEPS[step] ?? 1);

// ---------- exportar ----------

/** Lista para colar em qualquer lugar, no formato do protótipo. */
export function listText(words: VocabWord[]) {
  const section = (status: VocabStatus) =>
    words
      .filter((w) => w.status === status)
      .sort(byLemma)
      .map((w) => `${w.lemma} — ${w.gloss}`)
      .join("\n") || "-";
  return `Estou aprendendo:\n${section("learning")}\n\nJá sei:\n${section("known")}`;
}

const csvField = (value: string) =>
  /[",\r\n]/.test(value) || value.startsWith("#") ? `"${value.replaceAll('"', '""')}"` : value;

/**
 * CSV das palavras em aprendizado para importar no Anki. O cabeçalho com # diz ao Anki o
 * separador e as colunas, e a última coluna vira etiqueta.
 */
export function ankiCsv(words: VocabWord[]) {
  const rows = words
    .filter((w) => w.status === "learning")
    .sort(byLemma)
    .map((w) =>
      [
        w.lemma,
        w.note ? `${w.gloss} (${w.note})` : w.gloss,
        w.context?.de ?? "",
        w.context?.pt ?? "",
        "lesen aprendendo",
      ]
        .map(csvField)
        .join(","),
    );
  return [
    "#separator:Comma",
    "#html:false",
    "#columns:Alemão,Português,Frase,Tradução da frase,Tags",
    "#tags column:5",
    ...rows,
  ].join("\n");
}

/** Backup completo, que a importação aceita de volta. */
export function vocabFile(words: VocabWord[], now = new Date()) {
  const items: ImportWord[] = words.map((w) => ({
    lemma: w.lemma,
    gloss: w.gloss,
    note: w.note,
    status: w.status,
    context: w.context,
    step: w.step,
    dueOn: w.dueOn,
    reps: w.reps,
    lapses: w.lapses,
    markedAt: w.markedAt,
    updatedAt: w.updatedAt,
  }));
  return JSON.stringify(
    { format: VOCAB_FILE_FORMAT, version: 1, exportedAt: now.toISOString(), items },
    null,
    2,
  );
}

// ---------- importar ----------

export class ImportFileError extends Error {}

export interface ParsedImport {
  items: ImportWord[];
  /** Entradas que não deu para entender e ficaram de fora. */
  skipped: number;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const count = (v: unknown) => (typeof v === "number" && v >= 0 ? Math.floor(v) : 0);
const iso = (ms: unknown) => new Date(typeof ms === "number" && ms > 0 ? ms : 0).toISOString();

/**
 * Palavra no formato do protótipo (localStorage "deutsch-vocab-v1"): datas em milissegundos,
 * degrau `lv` (-1 depois de "Errei") e vencimento `due` como instante.
 */
function fromPrototype(v: Record<string, unknown>): unknown {
  const lv = typeof v.lv === "number" ? v.lv : null;
  return {
    lemma: str(v.l) || str(v.k),
    gloss: str(v.g),
    note: str(v.n),
    status: v.st,
    context: str(v.cx) ? { de: str(v.cx), pt: str(v.cxp), word: str(v.cw) } : null,
    step: lv === null ? null : Math.min(Math.max(Math.trunc(lv), 0), REVIEW_STEPS.length - 1),
    dueOn: typeof v.due === "number" ? localDate(v.due) : null,
    reps: count(v.reps),
    lapses: count(v.lapses),
    markedAt: iso(v.t),
    updatedAt: iso(v.t),
  };
}

/** Lê um backup deste app ou o vocabulário do protótipo. */
export function parseImportFile(text: string): ParsedImport {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ImportFileError("O arquivo não é um JSON válido.");
  }

  let entries: unknown[];
  const file = vocabFileSchema.safeParse(data);
  if (file.success) entries = file.data.items;
  else if (Array.isArray(data)) entries = data;
  else if (isRecord(data) && data.format === undefined) entries = Object.values(data);
  else throw new ImportFileError("Não reconheci este arquivo como um vocabulário.");

  const items: ImportWord[] = [];
  for (const entry of entries) {
    const raw = isRecord(entry) && "st" in entry ? fromPrototype(entry) : entry;
    const word = importWordSchema.safeParse(raw);
    if (word.success) items.push(word.data);
  }
  if (entries.length && !items.length) {
    throw new ImportFileError("Nenhuma palavra do arquivo está num formato que eu conheça.");
  }
  return { items, skipped: entries.length - items.length };
}
