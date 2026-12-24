import { GRADUATE_STEP, type ReviewGrade } from "@lesen/shared";

/** Uma rodada de flashcards. As chaves são as das palavras vencidas no começo da rodada. */
export interface Session {
  queue: string[];
  /** Card na tela; nulo quando a rodada acabou. */
  current: string | null;
  flipped: boolean;
  /** Palavra que acabou de ganhar "Fácil" com folga: oferece mover para "Já sei". */
  graduate: string | null;
  /** Avaliadas nesta rodada com Difícil ou Fácil. */
  done: number;
}

type IsLearning = (key: string) => boolean;

/** Próximo card, pulando quem saiu de "Estou aprendendo" no meio da rodada (bug 6). */
export function nextCard(session: Session, isLearning: IsLearning): Session {
  const queue = [...session.queue];
  let current: string | null = null;
  while (queue.length) {
    const key = queue.shift()!;
    if (isLearning(key)) {
      current = key;
      break;
    }
  }
  return { ...session, queue, current, flipped: false, graduate: null };
}

export const startSession = (keys: string[], isLearning: IsLearning) =>
  nextCard({ queue: keys, current: null, flipped: false, graduate: null, done: 0 }, isLearning);

/** Depois que a API gravou a avaliação. "Errei" põe o card de novo no fim da fila. */
export function afterGrade(
  session: Session,
  grade: ReviewGrade,
  newStep: number,
  isLearning: IsLearning,
): Session {
  const key = session.current;
  if (!key) return session;
  const again = grade === "again";
  const next = {
    ...session,
    queue: again ? [...session.queue, key] : session.queue,
    done: again ? session.done : session.done + 1,
  };
  if (grade === "easy" && newStep >= GRADUATE_STEP) return { ...next, graduate: key };
  return nextCard(next, isLearning);
}

/** Quantos cards faltam, contando o da tela. */
export const remaining = (session: Session) => session.queue.length + (session.current ? 1 : 0);
