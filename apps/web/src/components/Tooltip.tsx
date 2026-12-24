import type { VocabStatus } from "@lesen/shared";
import { useEffect, useLayoutEffect, useRef, type KeyboardEvent } from "react";
import type { TokenInfo } from "../lib/segment.ts";

interface Props {
  info: TokenInfo;
  anchor: HTMLElement;
  pinned: boolean;
  /** Lista em que a palavra está; nulo quando não foi marcada. */
  status: VocabStatus | null;
  /** Nulo desmarca. */
  onMark: (status: VocabStatus | null) => void;
  /** Aberto pelo teclado: o foco entra nos botões. */
  focusInside: boolean;
  /** Fecha e devolve o foco ao trecho. */
  onClose: () => void;
}

const STATUS_HINT: Record<VocabStatus, string> = {
  known: "Marcada como Já sei. ",
  learning: "Marcada como Estou aprendendo. ",
};

export const TOOLTIP_ID = "tip";

/** Caixa de tradução sobre o trecho. Fixa (pinned) depois de um clique ou toque. */
export function Tooltip({ info, anchor, pinned, status, onMark, focusInside, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  // Aberto pelo teclado, o foco vai para o primeiro botão (sem rolar, que fecharia a caixa).
  useEffect(() => {
    if (pinned && focusInside) ref.current?.querySelector("button")?.focus({ preventScroll: true });
  }, [pinned, focusInside]);

  // Tab para fora da caixa volta ao trecho: Shift+Tab para nele, Tab segue para o próximo.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Tab") return;
    const buttons = [...(ref.current?.querySelectorAll("button") ?? [])];
    const edge = e.shiftKey ? buttons[0] : buttons.at(-1);
    if (document.activeElement !== edge) return;
    if (e.shiftKey) e.preventDefault();
    onClose();
  };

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
    <div
      ref={ref}
      id={TOOLTIP_ID}
      // Com botões, a caixa fixa é um diálogo; só a de passar o mouse é tooltip.
      role={pinned ? "dialog" : "tooltip"}
      aria-label={pinned ? `Tradução de ${info.word}` : undefined}
      className={pinned ? "pin" : undefined}
      onKeyDown={pinned ? onKeyDown : undefined}
    >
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
          {status && (
            <button
              onClick={() => {
                // O botão some ao desmarcar; o foco passa antes para "Já sei".
                ref.current?.querySelector("button")?.focus({ preventScroll: true });
                onMark(null);
              }}
            >
              Desmarcar
            </button>
          )}
        </div>
      ) : (
        <span className="hint">{status && STATUS_HINT[status]}Clique para marcar e ouvir</span>
      )}
    </div>
  );
}
