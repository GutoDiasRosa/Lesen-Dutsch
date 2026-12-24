import {
  daysBetween,
  isDue,
  nextStep,
  REVIEW_STEPS,
  type ReviewGrade,
  type VocabContext,
  type VocabWord,
} from "@lesen/shared";
import { useEffect, useState } from "react";
import { ApiError, isUnauthorized } from "../lib/api.ts";
import { today } from "../lib/date.ts";
import { setPrefs, usePrefs } from "../lib/prefs.ts";
import { afterGrade, nextCard, remaining, startSession, type Session } from "../lib/review.ts";
import { segmentSentence } from "../lib/segment.ts";
import { pickVoice } from "../lib/speech.ts";
import { useReader } from "../lib/useReader.ts";
import { useVoices } from "../lib/useVoices.ts";
import { daysLabel, stepLabel } from "../lib/vocab.ts";
import { useMarkWord, useReviewWord, useVocab } from "../lib/vocabQueries.ts";

const GRADES: { grade: ReviewGrade; label: string; className?: string }[] = [
  { grade: "again", label: "Errei", className: "r1" },
  { grade: "hard", label: "Difícil" },
  { grade: "easy", label: "Fácil", className: "r3" },
];

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const playIcon = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M6 4l14 8-14 8z" />
  </svg>
);

export function ReviewPane({ token }: { token: string }) {
  const vocab = useVocab(token);
  const [session, setSession] = useState<Session | null>(null);
  const isLearning = (key: string) => vocab.byKey.get(key)?.status === "learning";

  const date = today();
  const learning = vocab.items.filter((w) => w.status === "learning");
  const due = learning
    .filter((w) => isDue(w, date))
    .sort(
      (a, b) =>
        (a.dueOn ?? "").localeCompare(b.dueOn ?? "") || a.markedAt.localeCompare(b.markedAt),
    );

  const start = () =>
    setSession(
      startSession(
        due.map((w) => w.lemmaKey),
        isLearning,
      ),
    );

  return (
    <section className="review" role="tabpanel" id="panel-review" aria-labelledby="tab-review">
      <h2>Revisar palavras</h2>
      {vocab.isPending ? (
        <p role="status">Carregando seu vocabulário…</p>
      ) : vocab.isError && !isUnauthorized(vocab.error) ? (
        <div role="alert">
          <p className="err">Não consegui carregar seu vocabulário.</p>
          <button onClick={() => void vocab.refetch()}>Tentar de novo</button>
        </div>
      ) : session?.current ? (
        <Card
          token={token}
          session={session}
          word={vocab.byKey.get(session.current)}
          onChange={setSession}
          isLearning={isLearning}
        />
      ) : (
        <Idle
          done={session?.done ?? 0}
          learning={learning}
          due={due.length}
          today={date}
          onStart={start}
        />
      )}
    </section>
  );
}

interface IdleProps {
  done: number;
  learning: VocabWord[];
  due: number;
  today: string;
  onStart: () => void;
}

function Idle({ done, learning, due, today, onStart }: IdleProps) {
  const reviewed = done ? `Você revisou ${plural(done, "palavra", "palavras")} nesta rodada. ` : "";
  if (!learning.length) {
    return (
      <div className="card">
        <div className="cg">Nenhuma palavra em aprendizado</div>
        <div className="cn">
          Clique numa palavra do texto e marque como Estou aprendendo. Ela aparece aqui para
          revisar.
        </div>
      </div>
    );
  }
  if (due) {
    return (
      <>
        <p className="rinfo">
          {plural(due, "palavra para revisar", "palavras para revisar")} agora.
        </p>
        <div className="card">
          <div className="cw">{due}</div>
          <div className="cn">{reviewed}Hora de revisar.</div>
          <button className="pri" onClick={onStart}>
            Começar revisão
          </button>
        </div>
      </>
    );
  }
  const next = learning
    .map((w) => w.dueOn)
    .filter((d): d is string => d !== null)
    .sort()[0];
  const inDays = next ? Math.max(1, daysBetween(today, next)) : 1;
  const count = learning.filter((w) => w.dueOn === next).length;
  return (
    <div className="card">
      <div className="cw">Tudo em dia</div>
      <div className="cn">
        {reviewed}Próxima revisão {inDays === 1 ? "amanhã" : `em ${daysLabel(inDays)}`}
        {count ? ` (${plural(count, "palavra", "palavras")})` : ""}.
      </div>
    </div>
  );
}

interface CardProps {
  token: string;
  session: Session;
  word: VocabWord | undefined;
  onChange: (session: Session) => void;
  isLearning: (key: string) => boolean;
}

function Card({ token, session, word, onChange, isLearning }: CardProps) {
  const prefs = usePrefs();
  const { reader } = useReader();
  const { german } = useVoices();
  const voice = pickVoice(german, prefs.voice);
  const review = useReviewWord(token);
  const { mark } = useMarkWord(token);
  const lemma = word?.lemma;
  // Saiu de "Estou aprendendo" com o card na tela (outra aba, outro aparelho): não avalia (bug 6).
  const gone = !session.graduate && word?.status !== "learning";

  const say = () => lemma && reader?.say(lemma, { rate: Math.max(0.7, prefs.rate * 0.9), voice });

  // Lê a palavra quando o card aparece.
  useEffect(() => {
    if (lemma && !session.graduate)
      reader?.say(lemma, { rate: Math.max(0.7, prefs.rate * 0.9), voice });
    // Só ao trocar de card: mudar voz ou velocidade não repete a palavra.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.current]);

  const flip = () => onChange({ ...session, flipped: true });
  const grade = (g: ReviewGrade) => {
    if (!session.current || review.isPending) return;
    review.mutate(
      { key: session.current, grade: g },
      {
        onSuccess: (updated) => onChange(afterGrade(session, g, updated.step ?? 0, isLearning)),
        onError: (error) => {
          if (error instanceof ApiError && (error.status === 409 || error.status === 404)) {
            onChange(nextCard(session, isLearning));
          }
        },
      },
    );
  };
  const graduate = () => {
    if (word) {
      mark.mutate({
        lemma: word.lemma,
        gloss: word.gloss,
        note: word.note,
        status: "known",
        context: word.context,
      });
    }
    onChange(nextCard(session, (key) => key !== word?.lemmaKey && isLearning(key)));
  };

  // Espaço ou Enter vira o card; 1, 2 e 3 avaliam.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof Element && e.target.closest("input, textarea, select, button"))
        return;
      if (session.graduate || gone) return;
      if (!session.flipped && (e.code === "Space" || e.key === "Enter")) {
        e.preventDefault();
        onChange({ ...session, flipped: true });
      } else if (session.flipped && ["1", "2", "3"].includes(e.key)) {
        e.preventDefault();
        grade(GRADES[Number(e.key) - 1]!.grade);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  if (!word || gone) {
    return (
      <div className="card">
        <div className="cg">Esta palavra saiu de Estou aprendendo</div>
        <button className="pri" onClick={() => onChange(nextCard(session, isLearning))}>
          Próxima
        </button>
      </div>
    );
  }

  const shown = session.flipped || !!session.graduate;
  return (
    <>
      <p className="rinfo">{plural(remaining(session), "restante", "restantes")} nesta rodada.</p>
      <div className="card">
        <button className="csp" aria-label="Ouvir palavra" disabled={!reader} onClick={say}>
          {playIcon}
        </button>
        <div className="cw" lang="de">
          {word.lemma}
        </div>
        {shown && (
          <>
            <div className="cg">{word.gloss || "(sem tradução)"}</div>
            {word.note && <div className="cn">{word.note}</div>}
          </>
        )}
        {word.context && (shown || !prefs.hideContext) && (
          <Context context={word.context} showPt={shown} />
        )}
      </div>

      {session.graduate ? (
        <div className="rgrad" role="status">
          <b>Você já acerta “{word.lemma}” com folga.</b> A próxima revisão seria em{" "}
          {stepLabel(word.step ?? 0)}. Quer mover para Já sei?
          <div className="row">
            <button className="pri" onClick={graduate}>
              Mover para Já sei
            </button>
            <button onClick={() => onChange(nextCard(session, isLearning))}>
              Continuar revisando
            </button>
          </div>
        </div>
      ) : !session.flipped ? (
        <>
          <button className="pri rflip" onClick={flip}>
            Mostrar resposta
          </button>
          <p className="kbd">Espaço mostra a resposta</p>
        </>
      ) : (
        <>
          <div className="rbtns">
            {GRADES.map(({ grade: g, label, className }) => (
              <button
                key={g}
                className={className}
                disabled={review.isPending}
                onClick={() => grade(g)}
              >
                {label}
                <small>
                  {g === "again"
                    ? "de novo agora"
                    : daysLabel(REVIEW_STEPS[nextStep(word.step, g)] ?? 1)}
                </small>
              </button>
            ))}
          </div>
          <p className="kbd">Teclas 1, 2 e 3</p>
        </>
      )}
      {review.isError && !isUnauthorized(review.error) && (
        <p className="err" role="alert">
          Não consegui salvar a avaliação. Tente de novo.
        </p>
      )}

      <label className="chk">
        <input
          type="checkbox"
          checked={prefs.hideContext}
          onChange={(e) => setPrefs({ hideContext: e.target.checked })}
        />
        Esconder frase até virar o card
      </label>
    </>
  );
}

/** Frase onde a palavra foi marcada, com o trecho destacado. */
function Context({ context, showPt }: { context: VocabContext; showPt: boolean }) {
  const parts = context.word
    ? segmentSentence(context.de, [{ t: context.word, g: "" }])
    : [{ text: context.de }];
  return (
    <div className="cs">
      <span lang="de">
        {parts.map((p, i) => (p.token ? <mark key={i}>{p.text}</mark> : p.text))}
      </span>
      {showPt && context.pt && <small>{context.pt}</small>}
    </div>
  );
}
