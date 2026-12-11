# Stage 1: Build React Vite frontend
FROM node:22-bookworm-slim AS client-builder
WORKDIR /app/client

COPY client/package*.json ./
RUN npm ci

COPY client ./
ARG VITE_MAP_PROVIDER=carto
ARG VITE_GEOAPIFY_API_KEY=
ARG VITE_MAPTILER_API_KEY=
ENV VITE_API_URL=/api/v1
ENV VITE_SOCKET_URL=
ENV VITE_MAP_PROVIDER=$VITE_MAP_PROVIDER
ENV VITE_GEOAPIFY_API_KEY=$VITE_GEOAPIFY_API_KEY
ENV VITE_MAPTILER_API_KEY=$VITE_MAPTILER_API_KEY
RUN npm run build

# Stage 2: Build Express + Prisma backend
FROM node:22-bookworm-slim AS server-builder
WORKDIR /app/server

RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

COPY server/package*.json ./
RUN npm ci

COPY server/prisma ./prisma
RUN npx prisma generate

COPY server/tsconfig.json ./
COPY server/src ./src
RUN npm run build

# Stage 3: Unified production runtime
FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production

RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

COPY server/package*.json ./
RUN npm ci --omit=dev

COPY --from=server-builder /app/server/prisma ./prisma
COPY --from=server-builder /app/server/node_modules/.prisma ./node_modules/.prisma
COPY --from=server-builder /app/server/node_modules/@prisma ./node_modules/@prisma
COPY --from=server-builder /app/server/node_modules/prisma ./node_modules/prisma
COPY --from=server-builder /app/server/node_modules/.bin ./node_modules/.bin
COPY --from=server-builder /app/server/dist ./dist
COPY --from=client-builder /app/client/dist ./public

RUN test -f /app/public/index.html && test -d /app/public/assets && test -f /app/dist/server.js && test -f /app/dist/app.js

EXPOSE 8080
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && node dist/server.js"]
