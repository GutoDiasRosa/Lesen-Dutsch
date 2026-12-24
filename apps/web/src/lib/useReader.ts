import { useEffect, useState } from "react";
import { apiBlob } from "./api.ts";
import { audioCache, CloudEngine, cloudVoiceFor } from "./cloudSpeech.ts";
import { getPrefs } from "./prefs.ts";
import { browserEngine, Reader, speechSupported } from "./speech.ts";
import { getToken } from "./token.ts";
import { isTtsEnabled } from "./ttsStatus.ts";

const audioSupported = () => typeof Audio !== "undefined";

// Um cache só para o app inteiro: trocar de aba não baixa o mesmo áudio de novo.
const load = audioCache(
  async (text, voice) =>
    URL.createObjectURL(await apiBlob("/tts", { text, voice }, { token: getToken() ?? "" })),
  (url) => URL.revokeObjectURL(url),
);

function createReader(onCurrent: (index: number | null) => void) {
  const fallback = speechSupported() ? browserEngine : null;
  if (!audioSupported()) return fallback ? new Reader(fallback, onCurrent) : null;
  const engine = new CloudEngine({
    audio: new Audio(),
    load,
    voice: () => cloudVoiceFor(getPrefs().voice, isTtsEnabled()),
    fallback,
  });
  return new Reader(engine, onCurrent);
}

/** Leitor em voz alta e a frase que ele está lendo agora. Para tudo ao desmontar. */
export function useReader() {
  const [current, setCurrent] = useState<number | null>(null);
  const [reader] = useState(() => createReader(setCurrent));

  useEffect(() => {
    if (!reader) return;
    // Alguns navegadores continuam falando depois de recarregar a página.
    const stop = () => reader.stop();
    window.addEventListener("pagehide", stop);
    return () => {
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, [reader]);

  return { reader, current };
}
