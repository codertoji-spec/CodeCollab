FROM node:20-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends g++ util-linux \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json server.js ./

ENV PORT=7860
EXPOSE 7860

CMD ["node", "server.js"]
