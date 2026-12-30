FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
# The optional secret is a CA bundle for builds behind a TLS-inspecting proxy. It is never stored in the image.
RUN --mount=type=secret,id=ca NODE_EXTRA_CA_CERTS=/run/secrets/ca npm ci --ignore-scripts --no-audit --no-fund
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-slim
WORKDIR /app
ARG GIT_COMMIT=unknown
ARG DEPLOYED_AT=
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=8080 GIT_COMMIT=$GIT_COMMIT DEPLOYED_AT=$DEPLOYED_AT
COPY --from=build --chown=node:node /app/.next/standalone ./
USER node
EXPOSE 8080
CMD ["node", "server.js"]
