import { useEffect, useState } from "react";
import { browserEngine, Reader, speechSupported } from "./speech.ts";

/** Leitor em voz alta e a frase que ele está lendo agora. Para tudo ao desmontar. */
export function useReader() {
  const [current, setCurrent] = useState<number | null>(null);
  const [reader] = useState(() =>
    speechSupported() ? new Reader(browserEngine, setCurrent) : null,
  );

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
