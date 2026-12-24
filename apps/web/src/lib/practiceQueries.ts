import {
  dictationAttemptResultSchema,
  dictationRoundSchema,
  questionSchema,
  statsSchema,
  type DictationAttemptRequest,
  type DictationAttemptResult,
  type DictationRound,
  type Question,
  type TextDetail,
} from "@lesen/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiPost } from "./api.ts";
import { textKey, textsKey } from "./queries.ts";

export const statsKey = (token: string) => ["stats", token] as const;
export const dictationKey = (token: string, textId: string) =>
  ["dictation", token, textId] as const;

export function useStats(token: string | null) {
  return useQuery({
    queryKey: statsKey(token ?? ""),
    queryFn: ({ signal }) => apiGet("/stats", statsSchema, { token: token ?? "", signal }),
    enabled: !!token,
  });
}

export function useDictation(token: string, textId: string | undefined) {
  return useQuery({
    queryKey: dictationKey(token, textId ?? ""),
    queryFn: ({ signal }) =>
      apiGet(`/texts/${textId}/dictation`, dictationRoundSchema, { token, signal }),
    enabled: !!textId,
  });
}

/** Troca uma pergunta do texto em cache pela versão da API (ou acrescenta, se nova). */
function putQuestion(text: TextDetail | undefined, question: Question): TextDetail | undefined {
  if (!text) return text;
  const others = text.questions.filter((q) => q.id !== question.id);
  const questions = [...others, question].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return { ...text, questions };
}

export function useGenerateQuestion(token: string, textId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => apiPost("/ai/question", { textId }, questionSchema, { token }),
    onSuccess: (question) => {
      client.setQueryData<TextDetail>(textKey(token, textId), (t) => putQuestion(t, question));
      void client.invalidateQueries({ queryKey: textsKey(token) });
    },
  });
}

export function useAnswerQuestion(token: string, textId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, picked }: { id: string; picked: number }) =>
      apiPost(`/questions/${id}/answer`, { picked }, questionSchema, { token }),
    onSuccess: (question) => {
      client.setQueryData<TextDetail>(textKey(token, textId), (t) => putQuestion(t, question));
      void client.invalidateQueries({ queryKey: statsKey(token) });
    },
  });
}

/** Junta a tentativa gravada à rodada em cache. Rodada nova substitui a anterior. */
export function mergeAttempt(
  round: DictationRound | undefined,
  result: DictationAttemptResult,
): DictationRound {
  if (!round || round.roundId !== result.roundId) {
    return { roundId: result.roundId, attempts: [result.attempt] };
  }
  const attempts = round.attempts.filter((a) => a.sentenceIndex !== result.attempt.sentenceIndex);
  return {
    roundId: round.roundId,
    attempts: [...attempts, result.attempt].sort((a, b) => a.sentenceIndex - b.sentenceIndex),
  };
}

export function useDictationAttempt(token: string, textId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (req: DictationAttemptRequest) =>
      apiPost("/dictation/attempts", req, dictationAttemptResultSchema, { token }),
    onSuccess: (result) => {
      client.setQueryData<DictationRound>(dictationKey(token, textId), (r) =>
        mergeAttempt(r, result),
      );
      if (result.counted) void client.invalidateQueries({ queryKey: statsKey(token) });
    },
  });
}

/** "Refazer o ditado": começa uma rodada nova, que só vai para o servidor na primeira frase. */
export function useRestartDictation(token: string, textId: string) {
  const client = useQueryClient();
  return () =>
    client.setQueryData<DictationRound>(dictationKey(token, textId), {
      roundId: crypto.randomUUID(),
      attempts: [],
    });
}
