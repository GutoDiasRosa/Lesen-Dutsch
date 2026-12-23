# Só para o ambiente local; na Vercel o build é nativo.
# Contexto de build: a raiz do repositório.
FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/web apps/web
EXPOSE 5173
CMD ["npm", "run", "dev", "-w", "@lesen/web", "--", "--host", "0.0.0.0"]
