import {
  LEVELS,
  TEXT_LENGTHS,
  textDetailSchema,
  TOPIC_MAX_LENGTH,
  type CreateTextRequest,
  type TextDetail,
  type TextLength,
} from "@lesen/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { FormEvent } from "react";
import { apiPost } from "../lib/api.ts";
import { aiErrorMessage } from "../lib/messages.ts";
import { setPrefs, usePrefs } from "../lib/prefs.ts";
import { textKey, textsKey } from "../lib/queries.ts";
import { useSlow } from "../lib/useSlow.ts";

const LENGTH_LABELS: Record<TextLength, string> = {
  short: "Curto",
  medium: "Médio",
  long: "Longo",
};
const TOPICS = [
  "Dia a dia",
  "Viagem",
  "Trabalho",
  "Tecnologia",
  "Comida",
  "Cultura alemã",
  "Notícia leve",
  "Conversa no café",
];

/** Data de hoje no fuso do navegador, no formato AAAA-MM-DD. */
function today() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function Generator({ token }: { token: string }) {
  const prefs = usePrefs();
  const queryClient = useQueryClient();
  const generate = useMutation({
    mutationFn: (body: CreateTextRequest) => apiPost("/ai/text", body, textDetailSchema, { token }),
    onSuccess: (text: TextDetail) => {
      queryClient.setQueryData(textKey(token, text.id), text);
      void queryClient.invalidateQueries({ queryKey: textsKey(token) });
      setPrefs({ textId: text.id, tab: "read" });
    },
  });
  const slow = useSlow(generate.isPending, 20_000);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (generate.isPending) return;
    generate.mutate({
      level: prefs.level,
      length: prefs.length,
      topic: prefs.topic.trim() || undefined,
      today: today(),
    });
  }

  let status = "";
  if (generate.isPending) {
    status = slow
      ? "Ainda gerando… textos longos podem levar até um minuto."
      : "Gerando texto em alemão… isso leva uns segundos.";
  } else if (generate.isError) {
    status = aiErrorMessage(generate.error);
  } else if (generate.data) {
    status = `Pronto: texto ${generate.data.level} com ${generate.data.sentenceCount} frases.`;
  }

  return (
    <form className="gen" aria-label="Gerar texto" onSubmit={submit}>
      <div>
        <span className="lbl" id="lvl-label">
          Nível
        </span>
        <div className="seg" role="group" aria-labelledby="lvl-label">
          {LEVELS.map((level) => (
            <button
              type="button"
              key={level}
              aria-pressed={prefs.level === level}
              onClick={() => setPrefs({ level })}
            >
              {level}
            </button>
          ))}
        </div>
      </div>
      <div>
        <span className="lbl" id="len-label">
          Tamanho
        </span>
        <div className="seg" role="group" aria-labelledby="len-label">
          {(Object.keys(TEXT_LENGTHS) as TextLength[]).map((length) => (
            <button
              type="button"
              key={length}
              aria-pressed={prefs.length === length}
              aria-describedby={`len-${length}`}
              onClick={() => setPrefs({ length })}
            >
              {LENGTH_LABELS[length]}
              <span id={`len-${length}`} className="sr">
                {TEXT_LENGTHS[length]} frases
              </span>
            </button>
          ))}
        </div>
      </div>
      <div className="topic">
        <label className="lbl" htmlFor="topic">
          Tema (opcional)
        </label>
        <input
          id="topic"
          type="text"
          maxLength={TOPIC_MAX_LENGTH}
          placeholder="Ex.: uma viagem de trem para Munique"
          value={prefs.topic}
          onChange={(e) => setPrefs({ topic: e.target.value })}
        />
        <div className="chips">
          {TOPICS.map((topic) => (
            <button type="button" key={topic} onClick={() => setPrefs({ topic })}>
              {topic}
            </button>
          ))}
        </div>
      </div>
      <button className="pri" disabled={generate.isPending}>
        {generate.isPending ? "Gerando…" : "Gerar texto"}
      </button>
      <p className={`gstatus${generate.isError ? " err" : ""}`} aria-live="polite">
        {status}
      </p>
    </form>
  );
}
