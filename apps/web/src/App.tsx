import type { TextList as TextListData } from "@lesen/shared";
import { Generator } from "./components/Generator.tsx";
import { ReadPane } from "./components/ReadPane.tsx";
import { TextList } from "./components/TextList.tsx";
import { TokenScreen } from "./components/TokenScreen.tsx";
import { setPrefs, usePrefs, type Tab } from "./lib/prefs.ts";
import { useTexts } from "./lib/queries.ts";
import { useToken } from "./lib/token.ts";
import { useSlow } from "./lib/useSlow.ts";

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
          {token && texts.data && (
            <div className="score">
              <div className="big">{texts.data.generatedCount}</div>
              <small>textos gerados</small>
            </div>
          )}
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
  { id: "texts", label: "Textos" },
];

function Panes({ token, data }: { token: string; data: TextListData }) {
  const { tab, textId } = usePrefs();
  // O texto salvo pode ter sumido; nesse caso abre o mais recente.
  const openId = (data.items.find((t) => t.id === textId) ?? data.items[0])?.id;

  return (
    <main className="wrap">
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            id={`tab-${t.id}`}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setPrefs({ tab: t.id })}
          >
            {t.label}
            {t.id === "texts" && <span className="count"> ({data.items.length})</span>}
          </button>
        ))}
      </div>
      {tab === "read" ? (
        <ReadPane token={token} textId={openId} />
      ) : (
        <TextList items={data.items} openId={openId} />
      )}
    </main>
  );
}
