FROM node:22-alpine
WORKDIR /app
COPY server/ .
RUN rm -rf test config.json whitelist.json bans.json requests.json state.json
ENV TEKKAPI_CONFIG=/data/config.json TEKKAPI_WHITELIST=/data/whitelist.json TEKKAPI_BANS=/data/bans.json
# İlk açılışta config.json üretilir, varsa dokunulmaz.
CMD ["sh", "-c", "node index.js --init && exec node index.js"]
