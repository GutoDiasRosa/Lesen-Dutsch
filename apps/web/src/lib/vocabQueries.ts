import {
  importResultSchema,
  type ImportResult,
  lemmaKey,
  vocabListSchema,
  vocabWordSchema,
  type ImportWord,
  type MarkWordRequest,
  type ReviewGrade,
  type VocabList,
  type VocabWord,
} from "@lesen/shared";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { apiGet, apiSend } from "./api.ts";
import { today } from "./date.ts";

export const vocabKey = (token: string) => ["vocab", token] as const;

export function useVocab(token: string) {
  const query = useQuery({
    queryKey: vocabKey(token),
    queryFn: ({ signal }) => apiGet("/vocab", vocabListSchema, { token, signal }),
  });
  const items = query.data?.items;
  const byKey = useMemo(() => new Map((items ?? []).map((w) => [w.lemmaKey, w])), [items]);
  return { ...query, items: items ?? [], byKey };
}

const keyPath = (key: string) => `/vocab/${encodeURIComponent(key)}`;

function patchList(
  client: QueryClient,
  token: string,
  change: (items: VocabWord[]) => VocabWord[],
) {
  client.setQueryData<VocabList>(vocabKey(token), (old) => ({ items: change(old?.items ?? []) }));
}

const putWord = (word: VocabWord) => (items: VocabWord[]) => [
  ...items.filter((w) => w.lemmaKey !== word.lemmaKey),
  word,
];

/** Como a marcação vai ficar, para a tela mudar antes da resposta da API. */
function optimistic(old: VocabWord | undefined, req: MarkWordRequest): VocabWord {
  const now = new Date().toISOString();
  const keep = old?.status === "learning" && req.status === "learning";
  return {
    lemmaKey: lemmaKey(req.lemma),
    lemma: old && req.particle ? old.lemma : req.lemma,
    gloss: (req.particle && old?.gloss) || req.gloss || old?.gloss || "",
    note: (req.particle && old?.note) || req.note || old?.note || "",
    status: req.status,
    context: req.context ?? old?.context ?? null,
    step: keep ? old.step : null,
    dueOn: keep ? old.dueOn : null,
    reps: keep ? old.reps : 0,
    lapses: keep ? old.lapses : 0,
    markedAt: now,
    updatedAt: now,
  };
}

interface Snapshot {
  previous: VocabList | undefined;
}

/** Marcar e desmarcar mudam a tela na hora; se a API falhar, volta ao que era. */
export function useMarkWord(token: string) {
  const client = useQueryClient();
  const key = vocabKey(token);

  const begin = async (): Promise<Snapshot> => {
    await client.cancelQueries({ queryKey: key });
    return { previous: client.getQueryData<VocabList>(key) };
  };
  const rollback = (_e: Error, _v: unknown, snap: Snapshot | undefined) =>
    client.setQueryData(key, snap?.previous);

  const mark = useMutation({
    mutationFn: (req: MarkWordRequest) =>
      apiSend("PUT", "/vocab", req, vocabWordSchema, { token }) as Promise<VocabWord>,
    onMutate: async (req) => {
      const snap = await begin();
      const old = snap.previous?.items.find((w) => w.lemmaKey === lemmaKey(req.lemma));
      patchList(client, token, putWord(optimistic(old, req)));
      return snap;
    },
    onError: rollback,
    onSuccess: (word) => patchList(client, token, putWord(word)),
  });

  const unmark = useMutation({
    mutationFn: (lemmaKey: string) =>
      apiSend("DELETE", keyPath(lemmaKey), undefined, null, { token }),
    onMutate: async (lemmaKey) => {
      const snap = await begin();
      patchList(client, token, (items) => items.filter((w) => w.lemmaKey !== lemmaKey));
      return snap;
    },
    onError: rollback,
  });

  return { mark, unmark, error: mark.error ?? unmark.error };
}

export function useReviewWord(token: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ key, grade }: { key: string; grade: ReviewGrade }) =>
      apiSend("POST", `${keyPath(key)}/review`, { grade, today: today() }, vocabWordSchema, {
        token,
      }) as Promise<VocabWord>,
    onSuccess: (word) => patchList(client, token, putWord(word)),
    // Um 409 quer dizer que a lista mudou em outro lugar: busca de novo.
    onError: () => client.invalidateQueries({ queryKey: vocabKey(token) }),
  });
}

export function useImportVocab(token: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (items: ImportWord[]) =>
      apiSend("POST", "/vocab/import", { items }, importResultSchema, {
        token,
      }) as Promise<ImportResult>,
    onSettled: () => client.invalidateQueries({ queryKey: vocabKey(token) }),
  });
}
