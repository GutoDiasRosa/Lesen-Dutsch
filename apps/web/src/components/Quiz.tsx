import { QUESTIONS_PER_TEXT, type Question, type TextDetail } from "@lesen/shared";
import { useState } from "react";
import { isUnauthorized } from "../lib/api.ts";
import { aiErrorMessage } from "../lib/messages.ts";
import { useAnswerQuestion, useGenerateQuestion } from "../lib/practiceQueries.ts";
import { usePrefs } from "../lib/prefs.ts";
import { pickVoice, type Reader } from "../lib/speech.ts";
import { useSlow } from "../lib/useSlow.ts";
import { useVoices } from "../lib/useVoices.ts";

const playIcon = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M6 4l14 8-14 8z" />
  </svg>
);

interface Props {
  token: string;
  text: TextDetail;
  reader: Reader | null;
}

/** Perguntas de compreensão sobre o texto aberto, até três por texto. */
export function Quiz({ token, text, reader }: Props) {
  const generate = useGenerateQuestion(token, text.id);
  const answer = useAnswerQuestion(token, text.id);
  const slow = useSlow(generate.isPending, 20_000);
  const prefs = usePrefs();
  const { german } = useVoices();
  const voice = pickVoice(german, prefs.voice);
  const [shown, setShown] = useState<Set<string>>(new Set());

  const left = QUESTIONS_PER_TEXT - text.questions.length;
  const show = (key: string) => setShown((s) => new Set(s).add(key));
  const say = (q: Question) => reader?.say(q.question, { rate: prefs.rate, voice });

  let status = "";
  if (generate.isPending) {
    status = slow ? "Gerando pergunta… pode levar até um minuto." : "Gerando pergunta…";
  } else if (generate.isError && !isUnauthorized(generate.error)) {
    status = aiErrorMessage(generate.error, "pergunta");
  }

  return (
    <section className="quiz" aria-labelledby="quiz-title">
      <div className="qhead">
        <h2 id="quiz-title">Compreensão</h2>
        <button
          className="pri"
          disabled={left <= 0 || generate.isPending}
          onClick={() => generate.mutate()}
        >
          {text.questions.length ? "Gerar outra pergunta" : "Gerar pergunta"}
        </button>
      </div>
      <p className="qcount">
        {left > 0
          ? `${text.questions.length} de ${QUESTIONS_PER_TEXT} perguntas para este texto. Ouça ou leia o texto antes de gerar.`
          : `Você usou as ${QUESTIONS_PER_TEXT} perguntas deste texto. Gere um texto novo para mais perguntas.`}
      </p>
      <p
        className={`qstatus${generate.isError ? " err" : ""}`}
        role={generate.isError ? "alert" : "status"}
      >
        {status}
      </p>

      {text.questions.map((q, i) => {
        const done = q.picked !== null;
        const right = q.picked === q.answer;
        return (
          <div key={q.id} className="q">
            <div className="qt">
              <span lang="de">
                {i + 1}. {q.question}
              </span>
              <button
                className="qsp"
                aria-label="Ouvir pergunta"
                disabled={!reader}
                onClick={() => say(q)}
              >
                {playIcon}
              </button>
            </div>
            {shown.has(`q${q.id}`) ? (
              <p className="qpt">{q.questionPt}</p>
            ) : (
              q.questionPt && (
                <button className="qtog" onClick={() => show(`q${q.id}`)}>
                  Ver tradução da pergunta
                </button>
              )
            )}
            <div className="opts" role="group" aria-label={`Alternativas da pergunta ${i + 1}`}>
              {q.options.map((option, j) => {
                const mark = done ? (j === q.answer ? "right" : j === q.picked ? "wrong" : "") : "";
                return (
                  <button
                    key={j}
                    lang="de"
                    className={mark || undefined}
                    disabled={done || answer.isPending}
                    aria-pressed={done ? j === q.picked : undefined}
                    onClick={() => answer.mutate({ id: q.id, picked: j })}
                  >
                    {option}
                    {mark === "right" && <span className="sr"> (resposta certa)</span>}
                    {mark === "wrong" && <span className="sr"> (sua resposta)</span>}
                  </button>
                );
              })}
            </div>
            {done && (
              <div className="exp" role="status">
                <b className={right ? "ok" : "err"}>{right ? "Richtig!" : "Leider falsch."}</b>
                <span lang="de">{q.explainDe}</span>
                {q.explainPt &&
                  (shown.has(`e${q.id}`) ? (
                    <p className="qpt">
                      {right ? "Correto! " : "Incorreto. "}
                      {q.explainPt}
                    </p>
                  ) : (
                    <>
                      <br />
                      <button className="qtog" onClick={() => show(`e${q.id}`)}>
                        Traduzir para português
                      </button>
                    </>
                  ))}
              </div>
            )}
          </div>
        );
      })}
      {answer.isError && !isUnauthorized(answer.error) && (
        <p className="err" role="alert">
          Não consegui salvar a resposta. Tente de novo.
        </p>
      )}
    </section>
  );
}
