import type { VocabStatus } from "@lesen/shared";
import { useLayoutEffect, useRef } from "react";
import type { TokenInfo } from "../lib/segment.ts";

interface Props {
  info: TokenInfo;
  anchor: HTMLElement;
  pinned: boolean;
  /** Lista em que a palavra está; nulo quando não foi marcada. */
  status: VocabStatus | null;
  /** Nulo desmarca. */
  onMark: (status: VocabStatus | null) => void;
}

const STATUS_HINT: Record<VocabStatus, string> = {
  known: "Marcada como Já sei. ",
  learning: "Marcada como Estou aprendendo. ",
};

export const TOOLTIP_ID = "tip";

/** Caixa de tradução sobre o trecho. Fixa (pinned) depois de um clique ou toque. */
export function Tooltip({ info, anchor, pinned, status, onMark }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  // Posiciona antes da pintura: acima do trecho, ou abaixo se não couber; sempre na tela.
  useLayoutEffect(() => {
    const tip = ref.current;
    if (!tip) return;
    const r = anchor.getBoundingClientRect();
    const x = Math.min(
      Math.max(8, r.left + r.width / 2 - tip.offsetWidth / 2),
      innerWidth - tip.offsetWidth - 8,
    );
    const above = r.top - tip.offsetHeight - 8;
    tip.style.left = `${Math.max(8, x)}px`;
    tip.style.top = `${above < 8 ? r.bottom + 8 : above}px`;
  });

  return (
    <div ref={ref} id={TOOLTIP_ID} role="tooltip" className={pinned ? "pin" : undefined}>
      <b>
        <span lang="de">{info.word}</span>
        {info.lemma && (
          <span className="lem" lang="de">
            {" "}
            ({info.lemma})
          </span>
        )}
      </b>
      {info.gloss}
      {info.note && <i>{info.note}</i>}
      {pinned ? (
        <div className="tb" role="group" aria-label="Marcar palavra">
          <button aria-pressed={status === "known"} onClick={() => onMark("known")}>
            Já sei
          </button>
          <button aria-pressed={status === "learning"} onClick={() => onMark("learning")}>
            Estou aprendendo
          </button>
          {status && <button onClick={() => onMark(null)}>Desmarcar</button>}
        </div>
      ) : (
        <span className="hint">{status && STATUS_HINT[status]}Clique para marcar e ouvir</span>
      )}
    </div>
  );
}
