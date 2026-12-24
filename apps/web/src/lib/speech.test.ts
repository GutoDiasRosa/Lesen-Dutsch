import { describe, expect, it } from "vitest";
import { pickVoice, Reader, type SpeechEngine, type SpeechRequest } from "./speech.ts";

/** Motor falso: guarda as falas na fila e deixa o teste disparar os eventos. */
function fakeEngine() {
  const queue: SpeechRequest[] = [];
  const cancelled: SpeechRequest[] = [];
  const engine: SpeechEngine = {
    speak: (req) => queue.push(req),
    // Como no navegador, cancelar não avisa na hora: os onEnd chegam depois.
    cancel: () => cancelled.push(...queue.splice(0)),
  };
  return { engine, queue, cancelled };
}

function setup() {
  const fake = fakeEngine();
  const seen: (number | null)[] = [];
  const reader = new Reader(fake.engine, (i) => seen.push(i));
  const current = () => seen.at(-1) ?? null;
  return { ...fake, reader, seen, current };
}

const sentences = ["Eins.", "Zwei.", "Drei.", "Vier."];
const opts = { rate: 1, voice: null };

describe("Reader", () => {
  it("destaca cada frase quando ela começa e limpa no fim", () => {
    const { reader, queue, current } = setup();
    reader.read(sentences, 2, opts);
    expect(queue.map((q) => q.text)).toEqual(["Drei.", "Vier."]);
    queue[0]!.onStart();
    expect(current()).toBe(2);
    queue[0]!.onEnd();
    queue[1]!.onStart();
    expect(current()).toBe(3);
    queue[1]!.onEnd();
    expect(current()).toBeNull();
  });

  it("lê uma frase só", () => {
    const { reader, queue } = setup();
    reader.read(sentences, 1, { ...opts, single: true });
    expect(queue.map((q) => q.text)).toEqual(["Zwei."]);
  });

  // Bug 7 do protótipo: o onend atrasado da leitura cancelada apagava o destaque da nova.
  it("ignora eventos atrasados da leitura cancelada ao trocar de frase", () => {
    const { reader, queue, cancelled, current } = setup();
    reader.read(sentences, 0, opts);
    queue[0]!.onStart();

    reader.read(sentences, 2, { ...opts, single: true });
    queue[0]!.onStart();
    expect(current()).toBe(2);

    // Agora chegam os eventos das falas canceladas.
    for (const old of cancelled) {
      old.onEnd();
      old.onStart();
    }
    expect(current()).toBe(2);

    queue[0]!.onEnd();
    expect(current()).toBeNull();
  });

  it("parar limpa o destaque e desativa os eventos pendentes", () => {
    const { reader, cancelled, current } = setup();
    reader.read(sentences, 0, opts);
    reader.stop();
    expect(current()).toBeNull();
    cancelled[0]!.onStart();
    expect(current()).toBeNull();
  });

  it("falar uma palavra solta não destaca frase nenhuma", () => {
    const { reader, queue, seen } = setup();
    reader.say("Kaffee", opts);
    queue[0]!.onStart();
    queue[0]!.onEnd();
    expect(seen.every((i) => i === null)).toBe(true);
  });
});

const voice = (voiceURI: string, extra: Partial<SpeechSynthesisVoice> = {}) =>
  ({
    voiceURI,
    name: voiceURI,
    lang: "de-DE",
    default: false,
    localService: true,
    ...extra,
  }) as SpeechSynthesisVoice;

describe("pickVoice", () => {
  const anna = voice("Anna");
  const markus = voice("Markus", { default: true });

  it("usa a voz preferida quando ela existe", () => {
    expect(pickVoice([anna, markus], "Anna")).toBe(anna);
  });

  // Bug 1 do protótipo: sem as vozes carregadas, a preferência era trocada e gravada.
  it("com a lista ainda vazia, não escolhe nada (e não mexe na preferência)", () => {
    expect(pickVoice([], "Anna")).toBeNull();
  });

  it("sem a preferida, cai na voz padrão do sistema e depois na primeira", () => {
    expect(pickVoice([anna, markus], "Petra")).toBe(markus);
    expect(pickVoice([anna], "")).toBe(anna);
  });
});
