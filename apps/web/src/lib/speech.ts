export interface SpeechOptions {
  rate: number;
  voice: SpeechSynthesisVoice | null;
}

export interface SpeechRequest extends SpeechOptions {
  text: string;
  onStart: () => void;
  /** Fim normal, erro ou cancelamento. */
  onEnd: () => void;
}

/** O mínimo do speechSynthesis que o leitor usa; os testes trocam por um falso. */
export interface SpeechEngine {
  speak(request: SpeechRequest): void;
  cancel(): void;
}

/**
 * Lê frases em sequência e avisa qual está sendo lida. Cada leitura ganha um número de
 * rodada: eventos de uma rodada antiga (que o navegador entrega depois do cancel) são
 * ignorados, e por isso não apagam o destaque da leitura nova.
 */
export class Reader {
  private round = 0;

  constructor(
    private readonly engine: SpeechEngine,
    private readonly onCurrent: (index: number | null) => void,
  ) {}

  read(sentences: string[], from: number, options: SpeechOptions & { single?: boolean }) {
    const round = this.restart();
    const end = options.single ? from + 1 : sentences.length;
    for (let i = from; i < end; i++) {
      this.engine.speak({
        text: sentences[i] ?? "",
        rate: options.rate,
        voice: options.voice,
        onStart: () => {
          if (round === this.round) this.onCurrent(i);
        },
        onEnd: () => {
          if (round === this.round && i === end - 1) this.onCurrent(null);
        },
      });
    }
  }

  /** Fala um trecho solto (palavra do tooltip), sem destacar frase. */
  say(text: string, options: SpeechOptions) {
    this.restart();
    this.engine.speak({ text, ...options, onStart: () => {}, onEnd: () => {} });
  }

  stop() {
    this.restart();
  }

  private restart() {
    this.round++;
    this.engine.cancel();
    this.onCurrent(null);
    return this.round;
  }
}

/**
 * Voz a usar agora. Só lê a preferência: quem grava é a escolha do usuário no seletor,
 * nunca este cálculo. Assim a voz salva sobrevive ao carregamento tardio da lista.
 */
export function pickVoice(voices: SpeechSynthesisVoice[], preferred: string) {
  return (
    voices.find((v) => v.voiceURI === preferred) ??
    voices.find((v) => v.default) ??
    voices[0] ??
    null
  );
}

export const speechSupported = () => typeof window !== "undefined" && "speechSynthesis" in window;

export const germanVoices = () =>
  speechSupported()
    ? window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("de"))
    : [];

export const browserEngine: SpeechEngine = {
  speak({ text, rate, voice, onStart, onEnd }) {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = voice?.lang ?? "de-DE";
    utterance.voice = voice;
    utterance.rate = rate;
    utterance.onstart = onStart;
    utterance.onend = onEnd;
    utterance.onerror = onEnd;
    window.speechSynthesis.speak(utterance);
  },
  cancel() {
    window.speechSynthesis.cancel();
  },
};
