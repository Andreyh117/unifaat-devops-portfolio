# ============================================
# Estágio 1: dependências de produção (builder)
# ============================================
FROM node:20-alpine AS builder
WORKDIR /app
# Só os manifests primeiro: a camada do npm ci fica em cache enquanto eles não mudam.
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# ============================================
# Estágio 2: runtime (imagem final, sem npm cache nem devDependencies)
# ============================================
FROM node:20-alpine AS runtime
LABEL org.opencontainers.image.source="https://github.com/Andreyh117/unifaat-devops-portfolio"
LABEL org.opencontainers.image.description="TechNova API - Sistema de gestão de pedidos"
ENV NODE_ENV=production
# Commit gravado NA imagem no build: um rollback para sha-antigo continua reportando
# no /health o commit daquela imagem, e não o commit atual da main.
ARG APP_COMMIT=local
ENV APP_COMMIT=$APP_COMMIT
WORKDIR /app
# A imagem node:20-alpine não é mais reconstruída (Node 20 saiu de suporte em 04/2026) e
# traz openssl/zlib/musl/busybox com CVEs já corrigidas no Alpine: atualiza no build.
RUN apk upgrade --no-cache
RUN addgroup -g 1001 -S nodejs && adduser -S technova -u 1001 -G nodejs
COPY --from=builder --chown=technova:nodejs /app/node_modules ./node_modules
COPY --chown=technova:nodejs package.json server.js ./
USER technova
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3000/health || exit 1
CMD ["node", "server.js"]
