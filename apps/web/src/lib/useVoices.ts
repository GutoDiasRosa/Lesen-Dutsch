import { useSyncExternalStore } from "react";
import { germanVoices, speechSupported } from "./speech.ts";

export interface Voices {
  /** Vozes alemãs disponíveis no navegador. */
  german: SpeechSynthesisVoice[];
  /** Verdadeiro quando o navegador já listou vozes, alemãs ou não. */
  loaded: boolean;
}

const read = (): Voices => ({
  german: germanVoices(),
  loaded: speechSupported() && window.speechSynthesis.getVoices().length > 0,
});

// A lista chega depois do carregamento da página (evento voiceschanged) e pode mudar.
let voices = read();

function refresh() {
  const next = read();
  const same =
    next.loaded === voices.loaded &&
    next.german.length === voices.german.length &&
    next.german.every((v, i) => v.voiceURI === voices.german[i]?.voiceURI);
  if (!same) voices = next;
  return !same;
}

function subscribe(notify: () => void) {
  if (!speechSupported()) return () => {};
  const onChange = () => {
    if (refresh()) notify();
  };
  window.speechSynthesis.addEventListener("voiceschanged", onChange);
  // Alguns navegadores carregam as vozes antes de alguém escutar o evento.
  queueMicrotask(onChange);
  return () => window.speechSynthesis.removeEventListener("voiceschanged", onChange);
}

export function useVoices() {
  return useSyncExternalStore(subscribe, () => voices);
}
