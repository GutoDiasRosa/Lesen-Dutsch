# Deutsch lesen & hören

App para estudar alemão lendo e ouvindo textos gerados por IA no seu nível.

| Pasta             | O que é                                     | Produção |
| ----------------- | ------------------------------------------- | -------- |
| `apps/web`        | React + Vite                                | Vercel   |
| `apps/api`        | Fastify + Drizzle                           | Render   |
| `packages/shared` | Tipos e schemas Zod usados pelos dois lados | –        |

O banco é Postgres: container local no desenvolvimento, Neon em produção. O plano e as decisões estão
em [docs/plano.md](docs/plano.md), e o protótipo original em `docs/legacy/index.html`.

## Rodar localmente

**Pré-requisitos:** Docker com Compose. Para rodar testes e gerar migrations fora do container, também
Node 24.

1. Crie os arquivos de ambiente:

   ```sh
   cp apps/api/.env.example apps/api/.env
   cp apps/web/.env.example apps/web/.env
   ```

2. Preencha `APP_TOKEN` em `apps/api/.env`. O próprio arquivo mostra como gerar um. Para gerar
   textos e perguntas, preencha também `ANTHROPIC_API_KEY`; sem ela, o resto funciona e as rotas
   de IA respondem 503.
3. Suba tudo:

   ```sh
   docker compose up --build
   ```

4. Abra <http://localhost:5173> e cole o mesmo token.

A leitura em voz alta usa as vozes do navegador. Sem uma voz alemã no aparelho, ela fica muda ou com
sotaque, e o app avisa. No Windows, adicione uma em Configurações > Hora e idioma > Fala; Chrome e Edge
também oferecem vozes alemãs online.

| Serviço | Endereço no seu computador                                    |
| ------- | ------------------------------------------------------------- |
| web     | <http://localhost:5173>                                       |
| api     | <http://localhost:3001/health>                                |
| db      | `localhost:5433`, com usuário, senha e banco iguais a `lesen` |

O código é montado como volume: salvar um arquivo recarrega o serviço. Mudanças em `package.json`
exigem reconstruir as imagens e renovar os volumes de dependências:

```sh
docker compose up --build -V
```

Mudanças no `.env` exigem `docker compose up -d` para recriar o container.

### Logs e parada

```sh
docker compose logs -f          # todos os serviços
docker compose logs -f api      # só a API
docker compose down             # para tudo e mantém o banco
docker compose down -v          # para tudo e APAGA o banco local
```

### Migrations

A API aplica as migrations pendentes ao iniciar, antes de abrir a porta. Se uma falhar, ela não sobe.

Para mudar o banco, edite `apps/api/src/db/schema.ts` e gere o SQL no seu computador (depois de
`npm install`):

```sh
npm run db:generate
```

Revise e commite o arquivo criado em `apps/api/drizzle`. Para aplicar sem reiniciar a API:

```sh
docker compose exec api npm run db:migrate
```

### Usar uma branch do Neon no lugar do banco local

1. No painel do Neon, crie uma branch de desenvolvimento a partir da principal.
2. Em `apps/api/.env`, ponha a connection string _pooled_ em `DATABASE_URL` e a _direta_ em
   `DATABASE_URL_DIRECT`.
3. Rode `docker compose up -d`.

Nada muda no código. O container `db` continua no ar, só que sem uso. Para voltar, restaure os valores
do `.env.example`, inclusive `DATABASE_URL_DIRECT` vazio; senão as migrations continuam indo para o
Neon.

### Verificações

```sh
npm install
npm test
npm run typecheck
npm run lint
```

Os testes da API usam um Postgres em memória (PGlite) com as mesmas migrations, e uma IA falsa. Não
precisam de Docker nem de chave da Anthropic.

## API

Todas as rotas, menos `/health`, exigem `Authorization: Bearer <APP_TOKEN>`. Os formatos estão em
`packages/shared/src/api.ts`, `packages/shared/src/vocab.ts` e `packages/shared/src/dictation.ts`.

| Rota                         | O que faz                                                                                                                                                                                      |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /texts`                 | Histórico, do mais novo ao mais antigo, com o de exemplo no fim                                                                                                                                |
| `GET /texts/:id`             | Texto completo com frases, tokens e perguntas                                                                                                                                                  |
| `POST /ai/text`              | Gera e grava um texto: `{ level, length, topic?, today? }`                                                                                                                                     |
| `POST /ai/question`          | Gera e grava uma pergunta sobre um texto: `{ textId }`, até 3 por texto                                                                                                                        |
| `GET /vocab`                 | Vocabulário marcado, com o progresso da revisão                                                                                                                                                |
| `PUT /vocab`                 | Marca uma palavra: `{ lemma, gloss, note?, status, particle?, context? }`                                                                                                                      |
| `DELETE /vocab/:key`         | Desmarca a palavra (chave em minúsculas, codificada na URL)                                                                                                                                    |
| `POST /vocab/:key/review`    | Avalia o card: `{ grade: "again" \| "hard" \| "easy", today }`                                                                                                                                 |
| `POST /vocab/import`         | Junta um backup ao vocabulário; repetir o mesmo arquivo não muda nada                                                                                                                          |
| `POST /questions/:id/answer` | Grava a alternativa escolhida: `{ picked }`. Vale só a primeira resposta                                                                                                                       |
| `GET /texts/:id/dictation`   | Rodada mais recente do ditado do texto, com as frases já conferidas                                                                                                                            |
| `POST /dictation/attempts`   | Confere uma frase: `{ textId, roundId, sentenceIndex, answer, revealed?, lenientUmlauts?, caseSensitive? }`. Repetir a mesma frase na rodada devolve a primeira conferência sem contar de novo |
| `GET /stats`                 | Placar: precisão média no ditado e perguntas certas                                                                                                                                            |
| `GET /tts`                   | Se o servidor tem voz do Google: `{ enabled }`                                                                                                                                                 |
| `POST /tts`                  | MP3 de um trecho: `{ text, voice }`, até 600 caracteres e com uma das vozes de `TTS_VOICES`. Cada trecho é gerado uma vez e guardado no banco                                                  |

Erros vêm como `{ "error": "<código>" }`. `429` traz `Retry-After` em segundos, `502` indica que a
IA respondeu fora do formato duas vezes e `503` que a IA ou a voz estão sem chave ou fora do ar. `409
not_learning` recusa avaliar uma palavra que não está em "Estou aprendendo".

Na aba Vocabulário, "Exportar backup" baixa um JSON que "Importar JSON" aceita de volta, assim como o
vocabulário do protótipo (o valor de `deutsch-vocab-v1` no `localStorage` dele). Na importação vale,
palavra por palavra, a versão alterada por último: um backup antigo não desfaz revisões mais novas.
"Baixar CSV para Anki" exporta as palavras em aprendizado com o cabeçalho que o Anki reconhece.

## Deploy

### O que muda entre local e produção

| Configuração          | Local                        | Produção                              | Onde definir |
| --------------------- | ---------------------------- | ------------------------------------- | ------------ |
| `DATABASE_URL`        | Postgres do Compose          | Neon, string _pooled_                 | Render       |
| `DATABASE_URL_DIRECT` | vazio                        | Neon, string _direta_                 | Render       |
| `APP_TOKEN`           | um token de desenvolvimento  | outro token, só de produção           | Render       |
| `WEB_ORIGINS`         | `http://localhost:5173`      | `https://seu-app.vercel.app`          | Render       |
| `ANTHROPIC_API_KEY`   | uma chave de desenvolvimento | outra chave, só de produção           | Render       |
| `GOOGLE_TTS_API_KEY`  | vazia ou uma chave de teste  | chave restrita ao Text-to-Speech      | Render       |
| `PORT`                | `3001`                       | definida pelo Render                  | –            |
| `VITE_API_URL`        | `http://localhost:3001`      | `https://sua-api.onrender.com`        | Vercel       |
| Execução da API       | estágio `dev` do Dockerfile  | estágio `production` do mesmo arquivo | –            |
| Execução do front     | servidor do Vite (container) | build nativo da Vercel                | –            |

### Checklist

**1. Neon**

- [ ] Criar o projeto, de preferência numa região próxima à do Render.
- [ ] Copiar as duas connection strings: _pooled_ e _direta_.

**2. Render** (Web Service)

- [ ] Conectar o repositório e escolher o runtime **Docker**.
- [ ] Dockerfile Path: `apps/api/Dockerfile`. Docker Build Context: a raiz (`.`).
- [ ] Health Check Path: `/health`.
- [ ] Definir `DATABASE_URL`, `DATABASE_URL_DIRECT`, `APP_TOKEN`, `WEB_ORIGINS` e
      `ANTHROPIC_API_KEY`.
- [ ] Conferir se `https://sua-api.onrender.com/health` responde `{"status":"ok"}`.
- [ ] Opcional, para a voz do Google: definir `GOOGLE_TTS_API_KEY` (veja "Voz do Google" abaixo).

**3. Vercel**

- [ ] Importar o repositório com Root Directory `apps/web` e o preset Vite.
- [ ] Manter ativa a inclusão de arquivos fora do Root Directory, necessária para `packages/shared`.
- [ ] Deixar os comandos de instalação e build no padrão: o `apps/web/vercel.json` instala o
      monorepo inteiro pela raiz (`npm ci`), senão o npm traz só as dependências do site e o `tsc`
      não existe no build.
- [ ] Definir `VITE_API_URL`. O valor entra no build, então mudá-lo exige novo deploy.

**4. Conferência final**

- [ ] Pôr o endereço definitivo da Vercel em `WEB_ORIGINS` no Render.
- [ ] Abrir o site, colar o token de produção e ver o texto de exemplo "Ein Morgen in Berlin".

### Voz do Google

Sem credencial, o app lê com a voz de cada aparelho, que varia muito e às vezes nem existe em
alemão. Com o Google Cloud Text-to-Speech, a API gera um MP3 por frase, guarda no banco e todo
aparelho toca o mesmo áudio. Reler, o ditado e outro aparelho usam o áudio guardado, sem custo. A
velocidade muda no próprio aparelho, sem gerar de novo. Se o Google falhar, aquela fala sai pela voz
do aparelho.

1. No [Google Cloud Console](https://console.cloud.google.com/), crie um projeto, ative o
   faturamento e ative a **Cloud Text-to-Speech API**.
2. Em _Faturamento > Orçamentos e alertas_, crie um orçamento de US$ 1 com alerta por e-mail.
3. Em _APIs e serviços > Credenciais_, crie uma **chave de API** e restrinja-a à Cloud
   Text-to-Speech API.
4. Ponha a chave em `GOOGLE_TTS_API_KEY` no Render (e em `apps/api/.env`, se quiser testar local).
5. Se o Google recusar a chave, use uma conta de serviço: crie uma em _IAM e administrador >
   Contas de serviço_, gere uma chave JSON e cole o conteúdo inteiro, numa linha só, em
   `GOOGLE_TTS_CREDENTIALS`. Ela vence a chave de API quando as duas existem.

`TTS_CHARS_PER_HOUR` (padrão 20000) limita os caracteres novos por hora; o que já foi gerado não
conta. As vozes Chirp 3 HD têm 1 milhão de caracteres grátis por mês; um texto médio tem menos de 1000.

Os endereços de preview da Vercel não estão no CORS, então só o domínio definitivo fala com a API. No
plano gratuito, o Render hiberna após 15 minutos sem uso e leva cerca de um minuto para acordar.
