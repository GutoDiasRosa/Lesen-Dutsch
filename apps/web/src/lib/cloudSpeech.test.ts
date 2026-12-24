import { describe, expect, it, vi } from "vitest";
import {
  audioCache,
  CloudEngine,
  cloudVoiceFor,
  cloudVoicePref,
  type AudioLike,
} from "./cloudSpeech.ts";
import { Reader, type SpeechEngine, type SpeechRequest } from "./speech.ts";

const flush = () => new Promise((r) => setTimeout(r, 0));

function fakeAudio() {
  const audio: AudioLike & { played: string[] } = {
    src: "",
    playbackRate: 1,
    preservesPitch: false,
    onplaying: null,
    onended: null,
    onerror: null,
    played: [],
    play: vi.fn(async function (this: void) {
      audio.played.push(audio.src);
    }),
    pause: vi.fn(),
  };
  /** Simula o navegador: começa a tocar e termina. */
  const finish = () => {
    audio.onplaying?.(new Event("playing"));
    audio.onended?.(new Event("ended"));
  };
  return { audio, finish };
}

function fakeFallback() {
  const spoken: SpeechRequest[] = [];
  const engine: SpeechEngine = { speak: (r) => spoken.push(r), cancel: vi.fn() };
  return { engine, spoken };
}

function setup(load = vi.fn(async (text: string) => `blob:${text}`)) {
  const { audio, finish } = fakeAudio();
  const fallback = fakeFallback();
  const engine = new CloudEngine({
    audio,
    load,
    voice: () => "de-DE-Chirp3-HD-Kore",
    fallback: fallback.engine,
  });
  const seen: (number | null)[] = [];
  const reader = new Reader(engine, (i) => seen.push(i));
  return { audio, finish, fallback, load, reader, seen };
}

const sentences = ["Eins.", "Zwei.", "Drei."];
const opts = { rate: 0.8, voice: null };

describe("cloudVoiceFor", () => {
  it("usa a voz do servidor por padrão e respeita a voz do aparelho escolhida", () => {
    expect(cloudVoiceFor("", true)).toBe("de-DE-Chirp3-HD-Kore");
    expect(cloudVoiceFor(cloudVoicePref("de-DE-Chirp3-HD-Charon"), true)).toBe(
      "de-DE-Chirp3-HD-Charon",
    );
    expect(cloudVoiceFor("Microsoft Katja - German", true)).toBeNull();
    expect(cloudVoiceFor("google:voz-que-saiu", true)).toBe("de-DE-Chirp3-HD-Kore");
    expect(cloudVoiceFor("", false)).toBeNull();
    expect(cloudVoiceFor(cloudVoicePref("de-DE-Chirp3-HD-Charon"), false)).toBeNull();
  });
});

describe("CloudEngine", () => {
  it("toca as frases em ordem, na velocidade pedida, e destaca cada uma", async () => {
    const { audio, finish, reader, seen, load } = setup();
    reader.read(sentences, 0, opts);
    await flush();
    expect(audio.src).toBe("blob:Eins.");
    expect(audio.playbackRate).toBe(0.8);
    expect(audio.preservesPitch).toBe(true);
    expect(load).toHaveBeenCalledWith("Zwei.", "de-DE-Chirp3-HD-Kore"); // já busca a próxima

    finish();
    expect(seen.at(-1)).toBe(0);
    await flush();
    expect(audio.src).toBe("blob:Zwei.");
    finish();
    await flush();
    finish();
    await flush();
    expect(seen.filter((i) => i !== null)).toEqual([0, 1, 2]);
    expect(seen.at(-1)).toBeNull();
  });

  it("libera o áudio do iPhone tocando silêncio dentro do toque", () => {
    const { audio, reader } = setup();
    reader.say("Hallo", opts);
    expect(audio.played[0]).toMatch(/^data:audio\/wav/);
  });

  it("parar no meio ignora o áudio que ainda estava chegando", async () => {
    let resolve: (url: string) => void = () => {};
    const load = vi.fn(() => new Promise<string>((r) => (resolve = r)));
    const { audio, reader, seen } = setup(load);
    reader.read(sentences, 0, opts);
    reader.stop();
    resolve("blob:Eins.");
    await flush();
    expect(audio.src).not.toBe("blob:Eins.");
    expect(seen.at(-1)).toBeNull();
  });

  it("sem áudio do servidor, aquela fala sai pela voz do aparelho e a fila segue", async () => {
    const load = vi.fn(async (text: string) => {
      if (text === "Eins.") throw new Error("503");
      return `blob:${text}`;
    });
    const { audio, fallback, reader } = setup(load);
    reader.read(sentences, 0, opts);
    await flush();
    expect(fallback.spoken.map((r) => r.text)).toEqual(["Eins."]);
    fallback.spoken[0]!.onEnd();
    await flush();
    expect(audio.src).toBe("blob:Zwei.");
  });

  it("sem voz do servidor, usa só a voz do aparelho", async () => {
    const { audio } = fakeAudio();
    const fallback = fakeFallback();
    const load = vi.fn();
    const engine = new CloudEngine({ audio, load, voice: () => null, fallback: fallback.engine });
    engine.speak({ text: "Hallo", rate: 1, voice: null, onStart: () => {}, onEnd: () => {} });
    await flush();
    expect(load).not.toHaveBeenCalled();
    expect(fallback.spoken).toHaveLength(1);
  });
});

describe("audioCache", () => {
  it("busca cada trecho uma vez, não guarda falha e solta os mais antigos", async () => {
    const revoke = vi.fn();
    let fail = true;
    const fetchAudio = vi.fn(async (text: string) => {
      if (text === "Oops" && fail) throw new Error("rede");
      return `blob:${text}`;
    });
    const load = audioCache(fetchAudio, revoke);
    await load("Hallo", "de-DE-Chirp3-HD-Kore");
    await load("Hallo", "de-DE-Chirp3-HD-Kore");
    expect(fetchAudio).toHaveBeenCalledTimes(1);

    await expect(load("Oops", "de-DE-Chirp3-HD-Kore")).rejects.toThrow();
    fail = false;
    expect(await load("Oops", "de-DE-Chirp3-HD-Kore")).toBe("blob:Oops");

    for (let i = 0; i < 300; i++) await load(`Wort ${i}`, "de-DE-Chirp3-HD-Kore");
    await flush();
    expect(revoke).toHaveBeenCalledWith("blob:Hallo");
  });
});
