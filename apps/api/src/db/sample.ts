import type { Level, Sentence } from "@lesen/shared";

/** Texto de exemplo do protótipo, gravado uma vez por usuário. Não conta como gerado. */
export const SAMPLE_TEXT: { level: Level; title: string; titlePt: string; sentences: Sentence[] } =
  {
    level: "A2",
    title: "Ein Morgen in Berlin",
    titlePt: "Uma manhã em Berlim",
    sentences: [
      {
        de: "Lena wacht um sieben Uhr auf.",
        pt: "Lena acorda às sete horas.",
        tokens: [
          { t: "Lena", g: "Lena" },
          {
            t: "wacht",
            l: "aufwachen",
            g: "acorda",
            n: "de aufwachen (verbo separável): wacht … auf",
          },
          { t: "um sieben Uhr", g: "às sete horas" },
          {
            t: "auf",
            l: "aufwachen",
            g: "acorda",
            n: "partícula do verbo separável aufwachen",
            p: true,
          },
        ],
      },
      {
        de: "Sie trinkt einen Kaffee und liest die Zeitung.",
        pt: "Ela toma um café e lê o jornal.",
        tokens: [
          { t: "Sie", l: "sie", g: "ela" },
          { t: "trinkt", l: "trinken", g: "bebe / toma", n: "trinken" },
          { t: "einen Kaffee", l: "der Kaffee", g: "um café", n: "der Kaffee (acusativo)" },
          { t: "und", g: "e" },
          { t: "liest", l: "lesen", g: "lê", n: "lesen (irregular: du liest, er liest)" },
          { t: "die Zeitung", l: "die Zeitung", g: "o jornal", n: "die Zeitung, -en" },
        ],
      },
      {
        de: "Danach fährt sie mit dem Fahrrad zur Arbeit.",
        pt: "Depois ela vai de bicicleta para o trabalho.",
        tokens: [
          { t: "Danach", g: "depois disso" },
          { t: "fährt", l: "fahren", g: "vai (de veículo)", n: "fahren (irregular: er fährt)" },
          { t: "sie", g: "ela" },
          {
            t: "mit dem Fahrrad",
            l: "das Fahrrad",
            g: "de bicicleta",
            n: "das Fahrrad, -räder; mit + dativo",
          },
          { t: "zur Arbeit", l: "die Arbeit", g: "para o trabalho", n: "zur = zu der; die Arbeit" },
        ],
      },
      {
        de: "Unterwegs sieht sie viele Menschen, die es eilig haben.",
        pt: "No caminho ela vê muitas pessoas que estão com pressa.",
        tokens: [
          { t: "Unterwegs", g: "no caminho" },
          { t: "sieht", l: "sehen", g: "vê", n: "sehen (irregular: er sieht)" },
          { t: "sie", g: "ela" },
          { t: "viele Menschen", l: "der Mensch", g: "muitas pessoas", n: "der Mensch, -en" },
          { t: "die", g: "que", n: "pronome relativo; o verbo vai para o fim" },
          { t: "es eilig haben", g: "estar com pressa", n: "expressão fixa" },
        ],
      },
    ],
  };
