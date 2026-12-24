import { levelSchema, textLengthSchema, TOPIC_MAX_LENGTH } from "@lesen/shared";
import { useSyncExternalStore } from "react";
import { z } from "zod";

export const RATE_MIN = 0.6;
export const RATE_MAX = 1.3;

// Cada campo tem seu padrão: um valor estragado não derruba os outros.
const prefsSchema = z.object({
  level: levelSchema.catch("A2"),
  length: textLengthSchema.catch("medium"),
  topic: z.string().max(TOPIC_MAX_LENGTH).catch(""),
  /** voiceURI do aparelho, "google:<voz>" para a voz do servidor; vazio = padrão. */
  voice: z.string().catch(""),
  rate: z.number().min(RATE_MIN).max(RATE_MAX).catch(0.9),
  showTranslation: z.boolean().catch(false),
  /** Texto aberto na aba de leitura. */
  textId: z.string().nullable().catch(null),
  tab: z.enum(["read", "dict", "review", "vocab", "texts"]).catch("read"),
  /** Ditado: "Aceitar sem trema". */
  lenientUmlauts: z.boolean().catch(false),
  /** Ditado: "Cobrar maiúsculas". */
  caseSensitive: z.boolean().catch(false),
  /** Na revisão, só mostra a frase de contexto depois de virar o card. */
  hideContext: z.boolean().catch(false),
});

export type Prefs = z.infer<typeof prefsSchema>;
export type Tab = Prefs["tab"];

export function parsePrefs(raw: string | null): Prefs {
  let data: unknown = {};
  try {
    data = JSON.parse(raw ?? "{}");
  } catch {
    // JSON estragado: fica com os padrões
  }
  return prefsSchema.parse(data && typeof data === "object" ? data : {});
}

const KEY = "lesen-prefs";
const listeners = new Set<() => void>();

let prefs: Prefs = parsePrefs(null);
try {
  prefs = parsePrefs(localStorage.getItem(KEY));
} catch {
  // sem armazenamento disponível
}

/** Leitura fora do React (motor de voz). */
export const getPrefs = () => prefs;

export function setPrefs(patch: Partial<Prefs>) {
  prefs = { ...prefs, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // sem armazenamento disponível: vale só nesta sessão
  }
  listeners.forEach((notify) => notify());
}

export function usePrefs() {
  return useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => prefs,
  );
}
