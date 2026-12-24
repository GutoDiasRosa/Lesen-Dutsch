import {
  gradeDictation,
  type DictationAttempt,
  type DictationRound,
  type TextDetail,
} from "@lesen/shared";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { isUnauthorized } from "../lib/api.ts";
import { nextOpen, resultTitle, roundAccuracy } from "../lib/dictation.ts";
import { useDictation, useDictationAttempt, useRestartDictation } from "../lib/practiceQueries.ts";
import { setPrefs, usePrefs } from "../lib/prefs.ts";
import { useText } from "../lib/queries.ts";
import { pickVoice } from "../lib/speech.ts";
import { useReader } from "../lib/useReader.ts";
import { useVoices } from "../lib/useVoices.ts";

const playIcon = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M6 4l14 8-14 8z" />
  </svg>
);

export function DictationPane({ token, textId }: { token: string; textId: string | undefined }) {
  const text = useText(token, textId);
  const round = useDictation(token, textId);
  // Até a primeira frase conferida, a rodada só existe aqui.
  const [draftRound] = useState(() => crypto.randomUUID());

  const failed =
    (text.isError && !isUnauthorized(text.error)) ||
    (round.isError && !isUnauthorized(round.error));

  return (
    <section className="dict" role="tabpanel" id="panel-dict" aria-labelledby="tab-dict">
      <h2 className="sr">Ditado</h2>
      {failed ? (
        <div role="alert">
          <p className="err">Não consegui abrir o ditado deste texto.</p>
          <button
            onClick={() => {
              void text.refetch();
              void round.refetch();
            }}
          >
            Tentar de novo
          </button>
        </div>
      ) : !text.data || !round.data ? (
        <p role="status">Carregando o ditado…</p>
      ) : (
        <Dictation
          // Trocar de texto ou de rodada recomeça a tela.
          key={`${text.data.id}:${round.data.roundId ?? draftRound}`}
          token={token}
          text={text.data}
          round={round.data}
          roundId={round.data.roundId ?? draftRound}
        />
      )}
    </section>
  );
}

interface DictationProps {
  token: string;
  text: TextDetail;
  round: DictationRound;
  roundId: string;
}

function Dictation({ token, text, round, roundId }: DictationProps) {
  const prefs = usePrefs();
  const { reader } = useReader();
  const { german } = useVoices();
  const voice = pickVoice(german, prefs.voice);
  const submit = useDictationAttempt(token, text.id);
  const restart = useRestartDictation(token, text.id);
  const input = useRef<HTMLTextAreaElement>(null);

  const count = text.sentences.length;
  const byIndex = new Map(round.attempts.map((a) => [a.sentenceIndex, a]));
  const done = new Set(byIndex.keys());
  // Ao abrir (ou recarregar), continua da primeira frase que falta.
  const [index, setIndex] = useState<number | null>(() => nextOpen(count, done));
  const [answer, setAnswer] = useState("");

  const sentence = index === null ? undefined : text.sentences[index];
  const attempt = index === null ? undefined : byIndex.get(index);

  const say = (slow = false) => {
    if (!sentence) return;
    const rate = slow ? Math.max(0.6, prefs.rate * 0.7) : prefs.rate;
    reader?.say(sentence.de, { rate, voice });
  };

  // Ctrl+Espaço repete a frase, de qualquer lugar da aba.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.ctrlKey && e.code === "Space") {
        e.preventDefault();
        say();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  const send = (revealed: boolean) => {
    if (index === null || submit.isPending) return;
    if (!revealed && !answer.trim()) {
      input.current?.focus();
      return;
    }
    submit.mutate({
      textId: text.id,
      roundId,
      sentenceIndex: index,
      answer: revealed ? "" : answer,
      revealed,
      lenientUmlauts: prefs.lenientUmlauts,
      caseSensitive: prefs.caseSensitive,
    });
  };

  const next = () => {
    if (index === null) return;
    const open = new Set(done);
    open.add(index); // pula a atual, conferida ou não
    const to = nextOpen(count, open, index + 1);
    setAnswer("");
    if (to === null) {
      // Sem frase pendente além desta: se esta também foi conferida, a rodada acabou.
      setIndex(done.has(index) ? null : index);
      return;
    }
    setIndex(to);
    const target = text.sentences[to];
    if (target) reader?.say(target.de, { rate: prefs.rate, voice });
    input.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || e.shiftKey) return;
    e.preventDefault();
    if (attempt) next();
    else send(false);
  };

  if (index === null) {
    return (
      <Summary
        text={text}
        attempts={round.attempts}
        onRestart={() => {
          reader?.stop();
          restart();
        }}
      />
    );
  }

  return (
    <div className="stage">
      <div className="play">
        <button
          className="bigplay"
          aria-label="Ouvir frase"
          disabled={!reader}
          onClick={() => say()}
        >
          {playIcon}
        </button>
        <button disabled={!reader} onClick={() => say(true)}>
          Ouvir devagar
        </button>
        <span className="note">
          Frase {index + 1} de {count} · {done.size} conferida{done.size === 1 ? "" : "s"}
        </span>
      </div>
      <label htmlFor="answer" className="note">
        Escreva o que ouviu.
        <span className="keys"> Enter confere; Ctrl+Espaço repete.</span>
      </label>
      <textarea
        id="answer"
        ref={input}
        lang="de"
        spellCheck={false}
        autoComplete="off"
        autoCapitalize="off"
        enterKeyHint="done"
        placeholder="Schreib hier, was du hörst…"
        value={attempt ? (attempt.revealed ? "" : attempt.answer) : answer}
        readOnly={!!attempt}
        onChange={(e) => setAnswer(e.target.value)}
        onKeyDown={onKeyDown}
      />
      <div className="row">
        <button
          className="pri"
          disabled={!!attempt || submit.isPending}
          onClick={() => send(false)}
        >
          Conferir
        </button>
        <button disabled={!!attempt || submit.isPending} onClick={() => send(true)}>
          Mostrar resposta
        </button>
        <button onClick={next}>
          {attempt && done.size >= count ? "Ver resumo" : "Próxima frase"}
        </button>
      </div>
      <div className="row">
        <label className="chk">
          <input
            type="checkbox"
            checked={prefs.lenientUmlauts}
            onChange={(e) => setPrefs({ lenientUmlauts: e.target.checked })}
          />
          Aceitar sem trema (a ou ae por ä, ss por ß)
        </label>
        <label className="chk">
          <input
            type="checkbox"
            checked={prefs.caseSensitive}
            onChange={(e) => setPrefs({ caseSensitive: e.target.checked })}
          />
          Cobrar maiúsculas
        </label>
      </div>
      {submit.isError && !isUnauthorized(submit.error) && (
        <p className="err" role="alert">
          Não consegui conferir agora. Confira a conexão e tente de novo.
        </p>
      )}
      {attempt && sentence && <Result attempt={attempt} de={sentence.de} pt={sentence.pt} />}
    </div>
  );
}

function Result({ attempt, de, pt }: { attempt: DictationAttempt; de: string; pt: string }) {
  const prefs = usePrefs();
  const grade = attempt.revealed
    ? null
    : gradeDictation(de, attempt.answer, {
        lenientUmlauts: prefs.lenientUmlauts,
        caseSensitive: prefs.caseSensitive,
      });
  return (
    <div className="result" role="status">
      <h2>{attempt.revealed ? "Resposta (vale 0%)" : resultTitle(attempt.accuracy)}</h2>
      {grade && (
        <>
          <div className="words" lang="de">
            {grade.words.map((w, i) => (
              <span key={i}>
                {w.kind === "wrong" ? (
                  <>
                    <span className="w bad">{w.word}</span>{" "}
                    <span className="w miss">{w.expected}</span>
                  </>
                ) : (
                  <span
                    className={`w ${w.kind === "ok" ? "ok" : w.kind === "extra" ? "bad" : "miss"}`}
                  >
                    {w.word}
                  </span>
                )}{" "}
              </span>
            ))}
          </div>
          <p className="legend">Verde: certo · riscado: errado ou sobrando · sublinhado: faltou.</p>
        </>
      )}
      <div className="ans">
        <b>Frase correta:</b> <span lang="de">{de}</span>
        <span className="trd">{pt}</span>
      </div>
    </div>
  );
}

interface SummaryProps {
  text: TextDetail;
  attempts: DictationAttempt[];
  onRestart: () => void;
}

function Summary({ text, attempts, onRestart }: SummaryProps) {
  const accuracy = roundAccuracy(attempts);
  return (
    <div className="stage summary">
      <h2>Ditado concluído: {accuracy}%</h2>
      <p className="note">
        Média das {text.sentences.length} frases de “{text.title}”. Só a primeira conferência de
        cada frase conta.
      </p>
      <ol className="slist">
        {text.sentences.map((s, i) => {
          const a = attempts.find((x) => x.sentenceIndex === i);
          return (
            <li key={i}>
              <span lang="de">{s.de}</span>
              <b className={a && a.accuracy >= 80 ? "ok" : "err"}>
                {a ? (a.revealed ? "resposta vista · 0%" : `${a.accuracy}%`) : "–"}
              </b>
            </li>
          );
        })}
      </ol>
      <div className="row">
        <button className="pri" onClick={onRestart}>
          Refazer o ditado
        </button>
        <button onClick={() => setPrefs({ tab: "read" })}>Voltar ao texto</button>
      </div>
    </div>
  );
}
