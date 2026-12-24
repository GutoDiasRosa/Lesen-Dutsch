import type { Token } from "@lesen/shared";

export interface Segment {
  text: string;
  token?: Token;
  /** Posição do token na lista original da frase. */
  index?: number;
}

const WORD_CHAR = /[\p{L}\p{N}]/u;
const isWordChar = (ch: string | undefined) => ch !== undefined && WORD_CHAR.test(ch);

/** Primeira ocorrência de `needle` a partir de `from` que seja uma palavra inteira. */
function findWhole(haystack: string, needle: string, from: number) {
  for (let at = haystack.indexOf(needle, from); at >= 0; at = haystack.indexOf(needle, at + 1)) {
    if (!isWordChar(haystack[at - 1]) && !isWordChar(haystack[at + needle.length])) return at;
  }
  return -1;
}

/**
 * Divide a frase em trechos clicáveis (tokens) e texto solto, na ordem. Um token só casa
 * como palavra inteira, e quem não aparece na frase fica de fora.
 */
export function segmentSentence(de: string, tokens: Token[]): Segment[] {
  const segments: Segment[] = [];
  let pos = 0;
  tokens.forEach((token, index) => {
    const at = findWhole(de, token.t, pos);
    if (at < 0) return;
    if (at > pos) segments.push({ text: de.slice(pos, at) });
    segments.push({ text: de.slice(at, at + token.t.length), token, index });
    pos = at + token.t.length;
  });
  if (pos < de.length) segments.push({ text: de.slice(pos) });
  return segments;
}

export interface TokenInfo {
  word: string;
  /** Forma de dicionário, só quando difere do trecho. */
  lemma?: string;
  gloss: string;
  note?: string;
}

/** O que o tooltip mostra. A partícula separável herda a tradução do verbo da frase. */
export function tokenInfo(token: Token, sentenceTokens: Token[]): TokenInfo {
  const lemma = token.l && token.l.toLowerCase() !== token.t.toLowerCase() ? token.l : undefined;
  if (!token.p) return { word: token.t, lemma, gloss: token.g, note: token.n };

  const verb = sentenceTokens.find((o) => !o.p && o.l && o.l === token.l);
  return {
    word: token.t,
    lemma,
    gloss: verb?.g ?? token.g,
    note: token.n ?? (token.l ? `parte do verbo separável ${token.l}` : undefined),
  };
}
