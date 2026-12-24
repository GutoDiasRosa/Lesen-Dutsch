# Plano e decisões

Cada fase termina com lint, typecheck e testes passando, e com uma lista do que testar manualmente e do
que ficou pendente.

## Fases

1. **Monorepo e deploy vazio.** Workspaces, API com saúde, CORS e token, front com tela de token e
   aviso "acordando o servidor". _Pronto:_ o site na Vercel fala com a API no Render, e token errado
   volta para a tela do token.
2. **Ambiente local com Docker.** Compose com `web`, `api` e `db`, Dockerfile multi-stage da API,
   migrations do Drizzle ao iniciar e README. _Pronto:_ `docker compose up --build` sobe tudo com hot
   reload, e o Render usa o estágio de produção do mesmo Dockerfile.
3. **Banco e IA.** Schema completo, texto de exemplo, `POST /ai/text`, `POST /ai/question` e histórico
   na API. Bugs 2 e 5. _Pronto:_ texto e pergunta ficam salvos, e JSON inválido tem nova tentativa.
4. **Ler e ouvir.** Gerador, tooltip, leitura, vozes e aba "Textos". Bugs 1, 4, 7 e a exibição do 3.
   _Pronto:_ gerar, ler, ouvir e reabrir um texto no computador e no celular.
5. **Vocabulário e revisão.** Marcação, listas, CSV para Anki, flashcards e importação. Bug 3 na
   gravação. _Pronto:_ importar o JSON duas vezes não duplica nem perde progresso.
6. **Perguntas e ditado.** Compreensão, ditado, placar e resumo final. _Pronto:_ recarregar a página
   não conta a mesma frase duas vezes.
7. **Polimento.** Bug 6, acessibilidade, celular e comparação final com o protótipo.

## Bugs do protótipo a corrigir

Para os bugs 2 a 5, um teste reproduz o problema antes da correção.

1. A voz escolhida se perde ao recarregar.
2. A pergunta usa o nível selecionado na tela, e não o do texto.
3. A partícula separável grava a própria nota como tradução. Ela deve herdar a do verbo e nunca
   sobrescrever uma tradução salva. A IA marca partículas com `"p": true`.
4. Tokens casam no meio de outras palavras.
5. Resposta nula da IA vira alternativa 0.
6. Dá para avaliar na revisão uma palavra que já foi para "Já sei".
7. O destaque da leitura pode sumir ao trocar de frase.

## Decisões

- **Stack:** Drizzle, Fastify, TanStack Query + hooks, npm workspaces, driver `pg`.
- **Token:** colado uma vez por aparelho, no `localStorage`, nunca no build. 401 volta para a tela.
- **Palavras no prompt (até 20):** vencidas, com mais lapses antes; depois as outras com lapses; depois
  as mais recentes. Palavra nunca revisada conta como recente.
- **Revisão:** vence por dia do calendário (`due_on`), no fuso do navegador. Opção "Esconder frase até
  virar o card", desligada por padrão. Depois de "Errei", "Fácil" leva a 3 dias.
- **Ditado:** palavra trocada conta um erro só. "Aceitar sem trema" aceita `a` e `ae` por `ä`.
  "Mostrar resposta" sem tentar vale 0%. Só a primeira conferência conta. O resumo final oferece
  "Refazer o ditado" (nova rodada, `round_id`) e "Voltar ao texto".
- **Contador:** "textos gerados", sem incluir o de exemplo.
- **Vocabulário:** chave `(user_id, lemma_key)`, em minúsculas; `marked_at` separado de `updated_at`.
- **Outras tabelas:** `questions.user_id`, `dictation_attempts.id` e `.revealed`, `texts.is_sample`.
- **Limites iniciais:** 10 textos e 30 perguntas por hora, configuráveis; tema de até 200 caracteres.
- **IA:** `ANTHROPIC_MODEL`, com padrão `claude-opus-5-5`. Respostas em JSON pelas saídas
  estruturadas da API, validadas com Zod e com uma nova tentativa. Recusas dos filtros de segurança
  passam pelo `fallbacks: "default"` da própria API.
- **Para depois da paridade:** fala, lacunas e mini-ditado, escrita com correção.
