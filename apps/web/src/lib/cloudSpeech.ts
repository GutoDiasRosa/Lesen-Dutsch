import { DEFAULT_TTS_VOICE, isTtsVoice, type TtsVoiceId } from "@lesen/shared";
import type { SpeechEngine, SpeechRequest } from "./speech.ts";

/** Prefixo da preferência de voz para as vozes do servidor; o resto é voiceURI do aparelho. */
export const CLOUD_PREFIX = "google:";

export const cloudVoicePref = (id: TtsVoiceId) => `${CLOUD_PREFIX}${id}`;

/**
 * Voz do servidor a usar, ou nula para a voz do aparelho. Preferência vazia (nunca escolheu)
 * usa a voz do servidor quando ela está ligada; uma voz do aparelho escolhida continua valendo.
 */
export function cloudVoiceFor(pref: string, enabled: boolean): TtsVoiceId | null {
  if (!enabled) return null;
  if (pref === "") return DEFAULT_TTS_VOICE;
  if (!pref.startsWith(CLOUD_PREFIX)) return null;
  const id = pref.slice(CLOUD_PREFIX.length);
  return isTtsVoice(id) ? id : DEFAULT_TTS_VOICE;
}

/** O mínimo de um HTMLAudioElement que o motor usa; os testes trocam por um falso. */
export interface AudioLike {
  src: string;
  playbackRate: number;
  preservesPitch: boolean;
  onplaying: ((event: Event) => void) | null;
  onended: ((event: Event) => void) | null;
  onerror: ((event: Event | string) => void) | null;
  play(): Promise<void>;
  pause(): void;
}

/** Busca o MP3 e devolve uma URL tocável (object URL). */
export type FetchAudio = (text: string, voice: TtsVoiceId) => Promise<string>;

const CACHE_SIZE = 300;

/** Guarda as URLs já buscadas na sessão, para reler e trocar de aba sem baixar de novo. */
export function audioCache(fetchAudio: FetchAudio, revoke: (url: string) => void = () => {}) {
  const entries = new Map<string, Promise<string>>();
  return (text: string, voice: TtsVoiceId) => {
    const key = `${voice}\n${text}`;
    const hit = entries.get(key);
    if (hit) {
      // Reinsere para ficar entre as mais recentes.
      entries.delete(key);
      entries.set(key, hit);
      return hit;
    }
    const load = fetchAudio(text, voice);
    entries.set(key, load);
    load.catch(() => entries.delete(key)); // falha não fica guardada
    if (entries.size > CACHE_SIZE) {
      const [oldestKey, oldest] = entries.entries().next().value!;
      entries.delete(oldestKey);
      oldest.then(revoke, () => {});
    }
    return load;
  };
}

// WAV vazio: tocar algo dentro do toque libera o áudio no iPhone para os play() seguintes.
const SILENCE =
  "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=";

interface Deps {
  audio: AudioLike;
  load: FetchAudio;
  /** Voz do servidor agora; nula usa o motor do aparelho. */
  voice: () => TtsVoiceId | null;
  /** Voz do aparelho, para quando o servidor não tem voz ou falha. */
  fallback: SpeechEngine | null;
}

/**
 * Toca o áudio do servidor frase a frase, com a mesma fila do speechSynthesis: `speak`
 * enfileira, `cancel` esvazia. Busca a próxima frase enquanto a atual toca. Se o áudio
 * não vier, aquela fala sai pela voz do aparelho.
 */
export class CloudEngine implements SpeechEngine {
  private queue: SpeechRequest[] = [];
  private busy = false;
  private generation = 0;
  private unlocked = false;

  constructor(private readonly deps: Deps) {}

  speak(request: SpeechRequest) {
    this.unlock();
    this.queue.push(request);
    if (!this.busy) void this.next();
  }

  cancel() {
    this.generation++;
    this.queue = [];
    this.busy = false;
    const { audio } = this.deps;
    audio.onplaying = audio.onended = audio.onerror = null;
    audio.pause();
    this.deps.fallback?.cancel();
  }

  private unlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    this.deps.audio.src = SILENCE;
    this.deps.audio.play().catch(() => {});
  }

  private async next(): Promise<void> {
    const request = this.queue.shift();
    if (!request) {
      this.busy = false;
      return;
    }
    this.busy = true;
    const generation = this.generation;
    const voice = this.deps.voice();
    if (!voice) return this.viaFallback(request, generation);

    let url: string;
    try {
      url = await this.deps.load(request.text, voice);
    } catch {
      if (generation === this.generation) this.viaFallback(request, generation);
      return;
    }
    if (generation !== this.generation) return;

    // Busca a próxima enquanto esta toca (aqui a fila já recebeu todas as frases).
    const upcoming = this.queue[0];
    if (upcoming) this.deps.load(upcoming.text, voice).catch(() => {});

    const { audio } = this.deps;
    let started = false;
    audio.onplaying = () => {
      if (started || generation !== this.generation) return;
      started = true;
      request.onStart();
    };
    const done = () => {
      if (generation !== this.generation) return;
      audio.onplaying = audio.onended = audio.onerror = null;
      request.onEnd();
      void this.next();
    };
    audio.onended = done;
    audio.onerror = done;
    audio.src = url;
    audio.playbackRate = request.rate;
    audio.preservesPitch = true; // devagar sem voz grossa
    audio.play().catch(() => {
      if (generation !== this.generation) return;
      audio.onplaying = audio.onended = audio.onerror = null;
      this.viaFallback(request, generation);
    });
  }

  private viaFallback(request: SpeechRequest, generation: number) {
    const { fallback } = this.deps;
    const finish = () => {
      request.onEnd();
      if (generation === this.generation) void this.next();
    };
    if (!fallback) {
      finish();
      return;
    }
    fallback.speak({ ...request, onEnd: finish });
  }
}
