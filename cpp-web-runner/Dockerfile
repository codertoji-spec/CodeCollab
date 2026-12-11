FROM node:20-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    util-linux \
    g++ \
    gcc \
    python3 \
    perl \
    ruby \
    php-cli \
    lua5.4 \
    tcl \
    nasm \
    gfortran \
    fp-compiler \
    gnucobol \
    gdc \
    gobjc \
    gnat \
    golang-go \
    rustc \
    default-jdk-headless \
    mono-mcs \
    mono-runtime \
    ghc \
    ocaml \
    racket \
    guile-3.0 \
    sbcl \
    erlang-nox \
    elixir \
    swi-prolog-nox \
    r-base-core \
    sqlite3 \
    nim \
    groovy \
    clojure \
  && rm -rf /var/lib/apt/lists/* \
  && npm install -g typescript coffeescript \
  && npm cache clean --force

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY server.js runtime.js ./

ENV PORT=7860
EXPOSE 7860

CMD ["node", "server.js"]
