# Contexto de build: a raiz do repositório.
FROM node:24-slim AS manifests
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

FROM manifests AS dev
RUN npm ci
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
EXPOSE 3001
CMD ["npm", "run", "dev", "-w", "@lesen/api"]

FROM dev AS build
RUN npm run build -w @lesen/api

# Último estágio = padrão do build, e é o que o Render usa.
FROM manifests AS production
ENV NODE_ENV=production
RUN npm ci --omit=dev -w @lesen/api && npm cache clean --force
COPY --from=build /app/apps/api/dist apps/api/dist
COPY apps/api/drizzle apps/api/drizzle
USER node
EXPOSE 3001
CMD ["node", "--enable-source-maps", "apps/api/dist/server.js"]
