import { isDue, type TextList as TextListData } from "@lesen/shared";
import type { KeyboardEvent } from "react";
import { DictationPane } from "./components/DictationPane.tsx";
import { Generator } from "./components/Generator.tsx";
import { ReadPane } from "./components/ReadPane.tsx";
import { ReviewPane } from "./components/ReviewPane.tsx";
import { TextList } from "./components/TextList.tsx";
import { TokenScreen } from "./components/TokenScreen.tsx";
import { VocabPane } from "./components/VocabPane.tsx";
import { today } from "./lib/date.ts";
import { setPrefs, usePrefs, type Tab } from "./lib/prefs.ts";
import { useTexts } from "./lib/queries.ts";
import { useToken } from "./lib/token.ts";
import { useSlow } from "./lib/useSlow.ts";
import { useStats } from "./lib/practiceQueries.ts";
import { useTtsStatus } from "./lib/ttsStatus.ts";
import { useVocab } from "./lib/vocabQueries.ts";

export function App({ rejected }: { rejected: boolean }) {
  const token = useToken();
  const texts = useTexts(token);

  return (
    <>
      <header className="band">
        <div className="in">
          <div>
            <h1>
              Deutsch <span>lesen</span> &amp; hören
            </h1>
            <p>
              A IA escreve um texto em alemão no seu nível. Ouça e passe o mouse nas palavras para
              ver a tradução.
            </p>
          </div>
          {token && texts.data && <Score token={token} generated={texts.data.generatedCount} />}
        </div>
      </header>
      {token ? (
        <Home token={token} texts={texts} />
      ) : (
        <main className="wrap">
          <TokenScreen rejected={rejected} />
        </main>
      )}
    </>
  );
}

/** Placar do cabeçalho: ditado, perguntas e textos gerados. */
function Score({ token, generated }: { token: string; generated: number }) {
  const stats = useStats(token).data;
  const accuracy = stats?.dictation.accuracy;
  const questions = stats?.questions;
  return (
    <div className="score">
      <div>
        <div className="big">{accuracy == null ? "–" : `${accuracy}%`}</div>
        <small>precisão no ditado</small>
      </div>
      <div>
        <div className="big">
          {questions?.answered ? `${questions.right}/${questions.answered}` : "–"}
        </div>
        <small>perguntas certas</small>
      </div>
      <div>
        <div className="big">{generated}</div>
        <small>textos gerados</small>
      </div>
    </div>
  );
}

function Home({ token, texts }: { token: string; texts: ReturnType<typeof useTexts> }) {
  const slow = useSlow(texts.isFetching && !texts.data);

  if (!texts.data) {
    return (
      <main className="wrap">
        {texts.isError && !texts.isFetching ? (
          <div role="alert">
            <p className="err">Não consegui falar com o servidor.</p>
            <button onClick={() => void texts.refetch()}>Tentar de novo</button>
          </div>
        ) : (
          <p role="status">
            {slow ? "Acordando o servidor… isso pode levar cerca de um minuto." : "Conectando…"}
          </p>
        )}
      </main>
    );
  }
  return (
    <>
      <Generator token={token} />
      <Panes token={token} data={texts.data} />
    </>
  );
}

const TABS: { id: Tab; label: string }[] = [
  { id: "read", label: "Ler e ouvir" },
  { id: "dict", label: "Ditado" },
  { id: "review", label: "Revisar" },
  { id: "vocab", label: "Vocabulário" },
  { id: "texts", label: "Textos" },
];

function Panes({ token, data }: { token: string; data: TextListData }) {
  const { tab, textId } = usePrefs();
  // O texto salvo pode ter sumido; nesse caso abre o mais recente.
  const openId = (data.items.find((t) => t.id === textId) ?? data.items[0])?.id;
  const vocab = useVocab(token);
  useTtsStatus(token); // avisa o motor de voz se o servidor tem voz
  const date = today();
  const counts: Record<Tab, number> = {
    read: 0,
    dict: 0,
    review: vocab.items.filter((w) => isDue(w, date)).length,
    vocab: vocab.items.length,
    texts: data.items.length,
  };

  // Padrão de abas da WAI-ARIA: setas, Home e End mudam de aba e levam o foco junto.
  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const at = TABS.findIndex((t) => t.id === tab);
    const to: Record<string, number> = {
      ArrowRight: at + 1,
      ArrowLeft: at - 1,
      Home: 0,
      End: TABS.length - 1,
    };
    const index = to[e.key];
    if (index === undefined) return;
    e.preventDefault();
    const next = TABS[(index + TABS.length) % TABS.length];
    if (!next) return;
    setPrefs({ tab: next.id });
    document.getElementById(`tab-${next.id}`)?.focus();
  };

  return (
    <main className="wrap">
      <div className="tabs" role="tablist" aria-label="Seções" onKeyDown={onTabKey}>
        {TABS.map((t) => (
          <button
            key={t.id}
            id={`tab-${t.id}`}
            role="tab"
            aria-selected={tab === t.id}
            aria-controls={tab === t.id ? `panel-${t.id}` : undefined}
            // Só a aba ativa entra na ordem do Tab; as setas trocam de aba.
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => setPrefs({ tab: t.id })}
          >
            {t.label}
            {counts[t.id] > 0 && <span className="count"> ({counts[t.id]})</span>}
          </button>
        ))}
      </div>
      {tab === "read" && <ReadPane token={token} textId={openId} />}
      {tab === "dict" && <DictationPane token={token} textId={openId} />}
      {tab === "review" && <ReviewPane token={token} />}
      {tab === "vocab" && <VocabPane token={token} />}
      {tab === "texts" && <TextList items={data.items} openId={openId} />}
    </main>
  );
}
