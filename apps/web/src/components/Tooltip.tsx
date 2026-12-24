import { useLayoutEffect, useRef } from "react";
import type { TokenInfo } from "../lib/segment.ts";

interface Props {
  info: TokenInfo;
  anchor: HTMLElement;
  pinned: boolean;
}

export const TOOLTIP_ID = "tip";

/** Caixa de tradução sobre o trecho. Fixa (pinned) depois de um clique ou toque. */
export function Tooltip({ info, anchor, pinned }: Props) {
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
      {!pinned && <span className="hint">Clique para fixar e ouvir</span>}
    </div>
  );
}
