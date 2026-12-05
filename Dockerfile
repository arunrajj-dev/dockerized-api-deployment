# syntax=docker/dockerfile:1@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183
FROM node:26.13.1-trixie-slim@sha256:abe7e5a82b61a8ef67b315b85497c9e65173387ccf2f4a029248184b8e020be5 AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

FROM deps AS build
COPY tsconfig*.json ./
COPY src ./src
RUN npm run build

FROM deps AS production-deps
RUN npm prune --omit=dev --offline --no-audit

FROM gcr.io/distroless/nodejs26-debian13:nonroot@sha256:077050cf9333a4f9e51239fa2d51edb4cb1d31047eb23bfc428a2b33218ddb98 AS runtime
WORKDIR /app
ARG APP_VERSION=1.0.0
ARG APP_REVISION=local
LABEL org.opencontainers.image.title="Dockerized Task API" \
      org.opencontainers.image.source="https://github.com/arunrajj-dev/dockerized-api-deployment" \
      org.opencontainers.image.version="${APP_VERSION}" \
      org.opencontainers.image.revision="${APP_REVISION}"
ENV NODE_ENV=production APP_VERSION=${APP_VERSION} APP_REVISION=${APP_REVISION}
COPY --from=production-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY database/migrations ./database/migrations
COPY docker/healthcheck.js ./healthcheck.js
USER 65532:65532
EXPOSE 3000
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=5s --timeout=5s --start-period=10s --retries=3 CMD ["/nodejs/bin/node", "healthcheck.js"]
ENTRYPOINT []
CMD ["/nodejs/bin/node", "dist/server.js"]
