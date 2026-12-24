import type { Level } from "@lesen/shared";

export const SYSTEM_PROMPT = "Você é um professor de alemão para falantes de português do Brasil.";

export interface TextPromptInput {
  level: Level;
  sentenceCount: number;
  topic?: string;
  /** Palavras que o aluno está aprendendo, já na ordem de prioridade. */
  learningWords: string[];
}

export function buildTextPrompt({ level, sentenceCount, topic, learningWords }: TextPromptInput) {
  const subject = topic ?? "um tema do cotidiano à sua escolha";
  const vocab = learningWords.length
    ? `\nO aluno está aprendendo estas palavras: ${learningWords.join(", ")}. Use naturalmente de 3 a 6 delas no texto, se combinarem com o tema, sem forçar.`
    : "";
  return `Escreva um texto original em alemão, nível CEFR ${level}, com exatamente ${sentenceCount} frases, sobre: ${subject}.
O texto deve ser natural, coerente (uma pequena história, relato ou artigo), com vocabulário e gramática adequados ao nível ${level}. Use ortografia alemã correta (ä, ö, ü, ß).${vocab}

Campos da resposta:
- "title": título em alemão; "title_pt": o título em português do Brasil.
- "sentences": as frases, na ordem. Em cada uma, "de" é a frase em alemão, "pt" uma tradução natural em português do Brasil e "tokens" a divisão da frase.

Regras para "tokens":
- Cubra TODAS as palavras da frase, na ordem em que aparecem, sem pontuação.
- "t" deve ser copiado exatamente como aparece na frase (mesmas maiúsculas e acentos).
- Agrupe num único token expressões que só fazem sentido juntas e estão lado a lado (ex.: "es eilig haben", "zum Beispiel", artigo + substantivo como "der Bahnhof", preposição + artigo + substantivo).
- "l": forma de dicionário do token, sempre: substantivos no singular com artigo ("der Bahnhof" para "Bahnhöfe" ou "dem Bahnhof"); verbos no infinitivo ("fahren" para "fährt"; para verbo separável, o infinitivo completo, inclusive na partícula solta: "aufwachen"); adjetivos na forma básica; expressões na forma básica ("es eilig haben"); nomes próprios como estão.
- "g": tradução em português NO CONTEXTO da frase, curta. Na partícula solta de um verbo separável, repita a tradução do verbo.
- "n" (curto, em português): para substantivos, artigo e plural (ex.: "der Bahnhof, -höfe"); para verbos conjugados, o infinitivo e se é irregular ou separável; casos gramaticais quando úteis. Use "" se não houver nada útil.
- "p": true só na partícula solta de um verbo separável (o "auf" de "wacht … auf"); omita nos outros tokens.`;
}

export interface QuestionPromptInput {
  /** Sempre o nível do texto, nunca o que estiver selecionado na tela. */
  level: Level;
  title: string;
  sentences: string[];
  previous: string[];
}

export function buildQuestionPrompt({ level, title, sentences, previous }: QuestionPromptInput) {
  const asked = previous.length ? previous.map((q) => `- ${q}`).join("\n") : "(nenhuma)";
  return `Abaixo está um texto em alemão (nível CEFR ${level}) que o aluno acabou de ouvir e ler.

TEXTO:
${title}
${sentences.join(" ")}

Perguntas já feitas sobre este texto (não repita o conteúdo delas):
${asked}

Crie UMA nova pergunta de compreensão de múltipla escolha sobre o texto, em alemão, adequada ao nível ${level}. Prefira perguntas sobre fatos, motivos, sequência de eventos ou o sentido de uma expressão do texto. A resposta deve estar no texto, sem exigir conhecimento externo.

Campos da resposta:
- "q": a pergunta em alemão; "q_pt": a tradução dela para o português do Brasil.
- "options": exatamente 4 alternativas curtas em alemão, só uma correta, as erradas plausíveis. Varie a posição da correta.
- "answer": o índice da alternativa correta em "options", contando a partir de 0.
- "explain_de": explicação curta EM ALEMÃO, simples e adequada ao nível ${level}, dizendo por que a resposta está certa e citando o trecho do texto.
- "explain_pt": a tradução dessa explicação para o português do Brasil.`;
}

// Schemas enviados em `output_config.format`. Ficam no subconjunto aceito pela API:
// todo objeto com additionalProperties false e sem limites de tamanho ou de valor.

const str = { type: "string" } as const;

export const TEXT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "title_pt", "sentences"],
  properties: {
    title: str,
    title_pt: str,
    sentences: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["de", "pt", "tokens"],
        properties: {
          de: str,
          pt: str,
          tokens: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["t", "l", "g", "n"],
              properties: { t: str, l: str, g: str, n: str, p: { type: "boolean" } },
            },
          },
        },
      },
    },
  },
};

export const QUESTION_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["q", "q_pt", "options", "answer", "explain_de", "explain_pt"],
  properties: {
    q: str,
    q_pt: str,
    options: { type: "array", items: str },
    answer: { type: "integer" },
    explain_de: str,
    explain_pt: str,
  },
};
