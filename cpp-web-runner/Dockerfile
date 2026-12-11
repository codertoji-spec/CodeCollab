FROM node:22-bookworm-slim

COPY nasm-stdout.c /tmp/nasm-stdout.c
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
  && if [ "$(dpkg --print-architecture)" = arm64 ]; then \
       apt-get install -y --no-install-recommends qemu-user gcc-x86-64-linux-gnu libc6-dev-amd64-cross \
       && x86_64-linux-gnu-gcc -shared -fPIC -o /usr/local/lib/codecollab-nasm-stdout.so /tmp/nasm-stdout.c; \
     fi \
  && rm /tmp/nasm-stdout.c \
  && rm -rf /var/lib/apt/lists/* \
  && npm install -g typescript coffeescript \
  && npm cache clean --force

WORKDIR /app
COPY languages.js worker.js ./
USER 65534:65534
CMD ["node", "worker.js"]
