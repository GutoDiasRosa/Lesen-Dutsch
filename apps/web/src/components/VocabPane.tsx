import { daysBetween, isDue, type VocabStatus, type VocabWord } from "@lesen/shared";
import { useState, type ChangeEvent } from "react";
import { isUnauthorized } from "../lib/api.ts";
import { today } from "../lib/date.ts";
import {
  ankiCsv,
  byLemma,
  daysLabel,
  ImportFileError,
  listText,
  parseImportFile,
  vocabFile,
} from "../lib/vocab.ts";
import { useImportVocab, useMarkWord, useVocab } from "../lib/vocabQueries.ts";

/** Baixa um arquivo gerado na hora. */
function download(name: string, type: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const COLUMNS: { status: VocabStatus; title: string; move: VocabStatus; moveLabel: string }[] = [
  { status: "learning", title: "Estou aprendendo", move: "known", moveLabel: "Já sei" },
  { status: "known", title: "Já sei", move: "learning", moveLabel: "Voltar a aprender" },
];

export function VocabPane({ token }: { token: string }) {
  const vocab = useVocab(token);
  const { mark, unmark, error: markError } = useMarkWord(token);
  const importVocab = useImportVocab(token);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const date = today();

  const move = (word: VocabWord, status: VocabStatus) =>
    mark.mutate({
      lemma: word.lemma,
      gloss: word.gloss,
      note: word.note,
      status,
      context: word.context,
    });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(listText(vocab.items));
      setMessage({ text: "Lista copiada." });
    } catch {
      setMessage({ text: "Não deu para copiar neste navegador.", error: true });
    }
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // permite escolher o mesmo arquivo de novo
    if (!file) return;
    try {
      const { items, skipped } = parseImportFile(await file.text());
      const r = await importVocab.mutateAsync(items);
      const ignored = skipped
        ? ` ${skipped === 1 ? "1 entrada ilegível ficou" : `${skipped} entradas ilegíveis ficaram`} de fora.`
        : "";
      setMessage({
        text: `Importado: ${r.inserted} ${r.inserted === 1 ? "nova" : "novas"}, ${r.updated} ${r.updated === 1 ? "atualizada" : "atualizadas"} e ${r.unchanged} ${r.unchanged === 1 ? "já estava" : "já estavam"} em dia.${ignored}`,
      });
    } catch (error) {
      setMessage({
        text:
          error instanceof ImportFileError
            ? error.message
            : "Não consegui importar agora. Confira a conexão e tente de novo.",
        error: true,
      });
    }
  };

  const nextLabel = (w: VocabWord) => {
    if (w.status !== "learning") return "";
    if (isDue(w, date)) return " · revisar agora";
    return ` · revisar em ${daysLabel(Math.max(1, daysBetween(date, w.dueOn!)))}`;
  };
  const stamp = date;
  const hasLearning = vocab.items.some((w) => w.status === "learning");

  return (
    <section className="vocab" role="tabpanel" id="panel-vocab" aria-labelledby="tab-vocab">
      <div className="vh">
        <h2>Seu vocabulário</h2>
        <div className="vactions">
          <button onClick={() => void copy()} disabled={!vocab.items.length}>
            Copiar lista
          </button>
          <button
            onClick={() =>
              download(`lesen-anki-${stamp}.csv`, "text/csv;charset=utf-8", ankiCsv(vocab.items))
            }
            disabled={!hasLearning}
          >
            Baixar CSV para Anki
          </button>
          <button
            onClick={() =>
              download(
                `lesen-vocabulario-${stamp}.json`,
                "application/json",
                vocabFile(vocab.items),
              )
            }
            disabled={!vocab.items.length}
          >
            Exportar backup
          </button>
          <label className="btn">
            {importVocab.isPending ? "Importando…" : "Importar JSON"}
            <input
              type="file"
              accept=".json,application/json"
              className="sr"
              disabled={importVocab.isPending}
              onChange={(e) => void onFile(e)}
            />
          </label>
        </div>
      </div>
      <p className="note">
        Clique numa palavra do texto para marcá-la. O vocabulário fica salvo no servidor e aparece
        em qualquer aparelho com o mesmo token. A importação aceita o backup deste app e o
        vocabulário do protótipo, e importar o mesmo arquivo de novo não duplica nada.
      </p>
      {message && (
        <p className={message.error ? "err" : "ok"} role={message.error ? "alert" : "status"}>
          {message.text}
        </p>
      )}
      {markError && !isUnauthorized(markError) && (
        <p className="err" role="alert">
          Não consegui salvar a mudança. Tente de novo.
        </p>
      )}

      {vocab.isPending ? (
        <p role="status">Carregando seu vocabulário…</p>
      ) : vocab.isError && !isUnauthorized(vocab.error) ? (
        <div role="alert">
          <p className="err">Não consegui carregar seu vocabulário.</p>
          <button onClick={() => void vocab.refetch()}>Tentar de novo</button>
        </div>
      ) : (
        <div className="vcols">
          {COLUMNS.map((col) => {
            const words = vocab.items.filter((w) => w.status === col.status).sort(byLemma);
            return (
              <div key={col.status} className="vcol">
                <h3>
                  <span className={`dot ${col.status}`} aria-hidden="true" />
                  {col.title} <span className="count">({words.length})</span>
                </h3>
                <ul>
                  {words.length ? (
                    words.map((w) => (
                      <li key={w.lemmaKey}>
                        <span className="vw">
                          <b lang="de">{w.lemma}</b>
                          <small>
                            {w.gloss}
                            {nextLabel(w)}
                          </small>
                        </span>
                        <button onClick={() => move(w, col.move)}>{col.moveLabel}</button>
                        <button
                          aria-label={`Remover ${w.lemma}`}
                          onClick={() => unmark.mutate(w.lemmaKey)}
                        >
                          ×
                        </button>
                      </li>
                    ))
                  ) : (
                    <li className="empty">Nenhuma palavra ainda.</li>
                  )}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
