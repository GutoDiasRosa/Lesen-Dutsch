import type { TextSummary } from "@lesen/shared";
import { setPrefs } from "../lib/prefs.ts";

const dateFormat = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

export function TextList({ items, openId }: { items: TextSummary[]; openId: string | undefined }) {
  return (
    <section className="texts" role="tabpanel" id="panel-texts" aria-labelledby="tab-texts">
      <h2>Seus textos</h2>
      <p className="note">Clique num texto para abri-lo de novo na aba Ler e ouvir.</p>
      <ul>
        {items.map((t) => (
          <li key={t.id}>
            <button
              className={t.id === openId ? "open" : undefined}
              aria-current={t.id === openId ? "true" : undefined}
              onClick={() => setPrefs({ textId: t.id, tab: "read" })}
            >
              <span className="tl">
                <b lang="de">{t.title}</b>
                <small>{t.titlePt}</small>
              </span>
              <span className="tm">
                <span className="lvl">{t.level}</span>
                {t.isSample ? "Exemplo" : dateFormat.format(new Date(t.createdAt))}
                <small>
                  {t.sentenceCount} frases{t.topic ? ` · ${t.topic}` : ""}
                </small>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
