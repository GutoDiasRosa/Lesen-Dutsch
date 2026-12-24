import {
  TTS_VOICES,
  type Sentence,
  type TextDetail,
  type Token,
  type VocabStatus,
  type VocabWord,
} from "@lesen/shared";
import { useEffect, useState, type KeyboardEvent, type MouseEvent } from "react";
import { isUnauthorized } from "../lib/api.ts";
import { RATE_MAX, RATE_MIN, setPrefs, usePrefs } from "../lib/prefs.ts";
import { useText } from "../lib/queries.ts";
import { segmentSentence, tokenInfo } from "../lib/segment.ts";
import { cloudVoiceFor, cloudVoicePref } from "../lib/cloudSpeech.ts";
import { pickVoice, type Reader } from "../lib/speech.ts";
import { useTtsStatus } from "../lib/ttsStatus.ts";
import { markRequest, tokenKey } from "../lib/vocab.ts";
import { useMarkWord, useVocab } from "../lib/vocabQueries.ts";
import { useReader } from "../lib/useReader.ts";
import { useVoices } from "../lib/useVoices.ts";
import { Quiz } from "./Quiz.tsx";
import { Tooltip, TOOLTIP_ID } from "./Tooltip.tsx";

const playIcon = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M6 4l14 8-14 8z" />
  </svg>
);

const formatRate = (rate: number) => `${rate.toFixed(2).replace(/0$/, "")}×`;

export function ReadPane({ token, textId }: { token: string; textId: string | undefined }) {
  const prefs = usePrefs();
  const text = useText(token, textId);
  const { reader, current } = useReader();
  const { german, loaded } = useVoices();
  const voice = pickVoice(german, prefs.voice);
  const ttsEnabled = useTtsStatus(token);
  const cloudVoice = cloudVoiceFor(prefs.voice, ttsEnabled);
  const speech = { rate: prefs.rate, voice };
  const vocab = useVocab(token);
  const { mark, unmark, error: markError } = useMarkWord(token);

  const onMark = (token: Token, sentence: Sentence, status: VocabStatus | null) => {
    if (status) mark.mutate(markRequest(token, sentence, status));
    else unmark.mutate(tokenKey(token));
  };

  return (
    <section className="read" role="tabpanel" id="panel-read" aria-labelledby="tab-read">
      <div className="tools">
        <select
          aria-label="Voz"
          value={cloudVoice ? cloudVoicePref(cloudVoice) : (voice?.voiceURI ?? "")}
          disabled={!ttsEnabled && !german.length}
          // Só aqui a preferência muda: carregar a lista de vozes nunca a sobrescreve (bug 1).
          onChange={(e) => setPrefs({ voice: e.target.value })}
        >
          {ttsEnabled && (
            <optgroup label="Voz do servidor (igual em todo aparelho)">
              {TTS_VOICES.map((v) => (
                <option key={v.id} value={cloudVoicePref(v.id)}>
                  {v.label} ({v.gender === "female" ? "feminina" : "masculina"})
                </option>
              ))}
            </optgroup>
          )}
          {german.length > 0 && (
            <optgroup label="Vozes deste aparelho">
              {german.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </optgroup>
          )}
          {!ttsEnabled && !german.length && <option value="">Voz padrão do sistema</option>}
        </select>
        <label className="rng">
          Velocidade
          <input
            type="range"
            min={RATE_MIN}
            max={RATE_MAX}
            step={0.05}
            value={prefs.rate}
            onChange={(e) => setPrefs({ rate: Number(e.target.value) })}
          />
          <span>{formatRate(prefs.rate)}</span>
        </label>
        {!reader && <span className="note">Este navegador não lê em voz alta.</span>}
      </div>
      {reader && loaded && !german.length && !cloudVoice && (
        <p className="note voicehelp" role="note">
          Nenhuma voz alemã neste aparelho, então a leitura pode ficar muda ou com sotaque. No
          Windows, adicione uma em Configurações &gt; Hora e idioma &gt; Fala; no Chrome e no Edge
          há vozes alemãs online.
        </p>
      )}

      {markError && !isUnauthorized(markError) && (
        <p className="err" role="alert">
          Não consegui salvar a marcação. Confira a conexão e tente de novo.
        </p>
      )}

      {text.isPending && textId && <p role="status">Carregando texto…</p>}
      {text.isError && !isUnauthorized(text.error) && (
        <div role="alert">
          <p className="err">Não consegui abrir este texto.</p>
          <button onClick={() => setPrefs({ textId: null })}>Abrir o mais recente</button>
        </div>
      )}
      {text.data && (
        // A key zera o tooltip e para a leitura ao trocar de texto.
        <TextView
          key={text.data.id}
          text={text.data}
          reader={reader}
          current={current}
          speech={speech}
          vocab={vocab.byKey}
          onMark={onMark}
        />
      )}
      {text.data && (
        <Quiz key={`quiz-${text.data.id}`} token={token} text={text.data} reader={reader} />
      )}
    </section>
  );
}

interface Tip {
  sentence: number;
  token: number;
  pinned: boolean;
  anchor: HTMLElement;
  /** Fixado pelo teclado: o foco entra na caixa. */
  keyboard?: boolean;
}

interface TextViewProps {
  text: TextDetail;
  reader: Reader | null;
  current: number | null;
  speech: { rate: number; voice: SpeechSynthesisVoice | null };
  vocab: Map<string, VocabWord>;
  onMark: (token: Token, sentence: Sentence, status: VocabStatus | null) => void;
}

function TextView({ text, reader, current, speech, vocab, onMark }: TextViewProps) {
  const { showTranslation } = usePrefs();
  const [tip, setTip] = useState<Tip | null>(null);
  const sentences = text.sentences.map((s) => s.de);

  useEffect(() => () => reader?.stop(), [reader]);

  useEffect(() => {
    if (current === null) return;
    document.getElementById(`s${current}`)?.scrollIntoView({
      block: "nearest",
      // Quem pediu menos movimento no sistema rola direto, sem animação.
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }, [current]);

  // Fecha o tooltip com Esc, rolagem ou clique fora (quando fixo).
  useEffect(() => {
    if (!tip) return;
    const close = () => setTip(null);
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Com o foco dentro da caixa, devolve-o ao trecho para não perdê-lo.
      if (document.getElementById(TOOLTIP_ID)?.contains(document.activeElement)) {
        tip.anchor.focus({ preventScroll: true });
      }
      close();
    };
    const onClick = (e: globalThis.MouseEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (tip.pinned && !target?.closest(`.tk, #${TOOLTIP_ID}`)) close();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    window.addEventListener("scroll", close, { passive: true });
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
      window.removeEventListener("scroll", close);
    };
  }, [tip]);

  const hover = (anchor: HTMLElement, sentence: number, token: number) => {
    if (!tip?.pinned) setTip({ sentence, token, pinned: false, anchor });
  };
  const leave = () => {
    if (!tip?.pinned) setTip(null);
  };
  const pin = (
    anchor: HTMLElement,
    sentence: number,
    token: number,
    word: string,
    keyboard = false,
  ) => {
    setTip({ sentence, token, pinned: true, anchor, keyboard });
    reader?.say(word, { ...speech, rate: Math.max(0.7, speech.rate * 0.9) });
  };

  const tipSentence = tip ? text.sentences[tip.sentence] : undefined;
  const tipToken = tip ? tipSentence?.tokens[tip.token] : undefined;

  return (
    <>
      <h2 lang="de">{text.title}</h2>
      <p className="sub">{text.titlePt}</p>
      <p className="meta">
        {text.level} · {text.sentenceCount} frases{text.topic ? ` · ${text.topic}` : ""}
      </p>
      <div className="ctrl">
        <button
          className="pri"
          disabled={!reader}
          onClick={() => reader?.read(sentences, 0, speech)}
        >
          ▶ Ouvir o texto
        </button>
        <button disabled={!reader} onClick={() => reader?.stop()}>
          Parar
        </button>
        <label className="chk">
          <input
            type="checkbox"
            checked={showTranslation}
            onChange={(e) => setPrefs({ showTranslation: e.target.checked })}
          />
          Mostrar tradução das frases
        </label>
      </div>

      <div className="text">
        {text.sentences.map((s, si) => (
          <span key={si} id={`s${si}`} className={`sent${current === si ? " now" : ""}`}>
            <button
              className="sp"
              aria-label={`Ouvir frase ${si + 1}`}
              disabled={!reader}
              onClick={() => reader?.read(sentences, si, { ...speech, single: true })}
            >
              {playIcon}
            </button>
            <span lang="de">
              {segmentSentence(s.de, s.tokens).map((seg, k) => {
                const ti = seg.index;
                if (ti === undefined) return seg.text;
                const active = tip?.sentence === si && tip.token === ti;
                const status = seg.token ? vocab.get(tokenKey(seg.token))?.status : undefined;
                const onKeyDown = (e: KeyboardEvent<HTMLSpanElement>) => {
                  if (e.key !== "Enter" && e.key !== " ") return;
                  e.preventDefault();
                  pin(e.currentTarget, si, ti, seg.text, true);
                };
                return (
                  <span
                    key={k}
                    className={`tk${status ? ` ${status}` : ""}${active ? " on" : ""}`}
                    tabIndex={0}
                    role="button"
                    aria-describedby={active ? TOOLTIP_ID : undefined}
                    onMouseEnter={(e) => hover(e.currentTarget, si, ti)}
                    onMouseLeave={leave}
                    onFocus={(e) => hover(e.currentTarget, si, ti)}
                    onBlur={leave}
                    onClick={(e: MouseEvent<HTMLSpanElement>) =>
                      pin(e.currentTarget, si, ti, seg.text)
                    }
                    onKeyDown={onKeyDown}
                  >
                    {seg.text}
                  </span>
                );
              })}
            </span>
            {showTranslation && <span className="tr">{s.pt}</span>}
          </span>
        ))}
      </div>
      {text.isSample && (
        <p className="sample">Texto de exemplo. Gere o seu no nível e tema que quiser.</p>
      )}

      {tip && tipSentence && tipToken && (
        <Tooltip
          key={`${tip.sentence}-${tip.token}`}
          info={tokenInfo(tipToken, tipSentence.tokens)}
          anchor={tip.anchor}
          pinned={tip.pinned}
          status={vocab.get(tokenKey(tipToken))?.status ?? null}
          onMark={(status) => onMark(tipToken, tipSentence, status)}
          focusInside={!!tip.keyboard}
          onClose={() => {
            tip.anchor.focus({ preventScroll: true });
            setTip(null);
          }}
        />
      )}
    </>
  );
}
