# Stage 1: dependências de produção
FROM node:20-alpine AS dependencies
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Stage 2: validação (lint + testes) — o build falha se algo quebrar
FROM node:20-alpine AS test
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run lint && npm test

# Stage 3: produção
FROM node:20-alpine AS production
LABEL org.opencontainers.image.source="https://github.com/Andreyh117/unifaat-devops-portfolio"
LABEL org.opencontainers.image.description="TechNova Notifications"
WORKDIR /app
# Corrige CVEs já resolvidas no Alpine e cria usuário não-root
RUN apk upgrade --no-cache && addgroup -S appgroup && adduser -S appuser -G appgroup
# Garante que o stage de teste rodou (o BuildKit pula stages não referenciados)
COPY --from=test /app/package.json /tmp/tested
COPY --from=dependencies --chown=appuser:appgroup /app/node_modules ./node_modules
COPY --chown=appuser:appgroup src/ ./src/
COPY --chown=appuser:appgroup package.json ./
ARG APP_COMMIT=local
ENV NODE_ENV=production PORT=3001 APP_COMMIT=$APP_COMMIT
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3001/health || exit 1
USER appuser
EXPOSE 3001
CMD ["node", "src/server.js"]
