import { z } from "zod";

/** Vozes alemãs do Google (Chirp 3: HD) que o app oferece. A primeira é o padrão. */
export const TTS_VOICES = [
  { id: "de-DE-Chirp3-HD-Kore", label: "Kore", gender: "female" },
  { id: "de-DE-Chirp3-HD-Leda", label: "Leda", gender: "female" },
  { id: "de-DE-Chirp3-HD-Charon", label: "Charon", gender: "male" },
  { id: "de-DE-Chirp3-HD-Orus", label: "Orus", gender: "male" },
] as const;

export type TtsVoiceId = (typeof TTS_VOICES)[number]["id"];

export const DEFAULT_TTS_VOICE: TtsVoiceId = TTS_VOICES[0].id;

const voiceIds = TTS_VOICES.map((v) => v.id) as [TtsVoiceId, ...TtsVoiceId[]];

/** Uma frase, uma palavra ou uma pergunta: sobra espaço, mas não cabe um texto inteiro. */
export const TTS_TEXT_MAX_LENGTH = 600;

export const ttsRequestSchema = z.object({
  text: z.string().trim().min(1).max(TTS_TEXT_MAX_LENGTH),
  voice: z.enum(voiceIds),
});
export type TtsRequest = z.infer<typeof ttsRequestSchema>;

/** Se o servidor tem voz configurada. Sem ela, o app usa a voz do aparelho. */
export const ttsStatusSchema = z.object({ enabled: z.boolean() });
export type TtsStatus = z.infer<typeof ttsStatusSchema>;

export const isTtsVoice = (id: string): id is TtsVoiceId => voiceIds.includes(id as TtsVoiceId);
