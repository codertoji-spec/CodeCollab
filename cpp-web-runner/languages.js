const path = require('node:path');
const arm64 = process.arch === 'arm64';

function getJavaClassName(code) {
  const match = code.match(/\bpublic\s+class\s+([A-Za-z_][A-Za-z0-9_]*)/);
  return match ? match[1] : 'Main';
}

const LANGUAGE_SPECS = {
  cpp: {
    file: 'main.cpp',
    compile: (src, bin) => ['g++', ['-std=c++17', '-O2', '-o', bin, src]],
    run: () => ['./main', []],
    strictAs: true,
    unbuffered: true,
  },
  c: {
    file: 'main.c',
    compile: (src, bin) => ['gcc', ['-O2', '-o', bin, src, '-lm']],
    run: () => ['./main', []],
    strictAs: true,
    unbuffered: true,
  },
  javascript: {
    file: 'main.js',
    run: (src) => ['node', ['--max-old-space-size=128', src]],
  },
  typescript: {
    file: 'main.ts',
    compile: (src, _bin, dir) => ['tsc', ['--target', 'ES2022', '--module', 'commonjs', '--outDir', dir, src]],
    run: (_src, dir) => ['node', ['--max-old-space-size=128', path.join(dir, 'main.js')]],
  },
  coffeescript: {
    file: 'main.coffee',
    compile: (src) => ['coffee', ['-c', src]],
    run: (_src, dir) => ['node', ['--max-old-space-size=128', path.join(dir, 'main.js')]],
  },
  python: {
    file: 'main.py',
    run: (src) => ['python3', ['-u', src]],
    strictAs: true,
  },
  java: {
    file: (code) => `${getJavaClassName(code)}.java`,
    compile: (src) => ['javac', [src]],
    run: (_src, _dir, code) => ['java', ['-Xmx128m', getJavaClassName(code)]],
  },
  csharp: {
    file: 'main.cs',
    compile: (src, _bin, dir) => ['mcs', [`-out:${path.join(dir, 'main.exe')}`, src]],
    run: (_src, dir) => ['mono', [path.join(dir, 'main.exe')]],
  },
  go: {
    file: 'main.go',
    compile: (src, bin) => ['go', ['build', '-o', bin, src]],
    run: () => ['./main', []],
  },
  rust: {
    file: 'main.rs',
    compile: (src, bin) => ['rustc', ['-O', '-o', bin, src]],
    run: () => ['./main', []],
    strictAs: true,
    unbuffered: true,
  },
  ruby: {
    file: 'main.rb',
    run: (src) => ['ruby', [src]],
    strictAs: true,
    unbuffered: true,
  },
  php: {
    file: 'main.php',
    run: (src) => ['php', [src]],
    strictAs: true,
    unbuffered: true,
  },
  bash: {
    file: 'main.sh',
    run: (src) => ['bash', [src]],
    strictAs: true,
  },
  perl: {
    file: 'main.pl',
    run: (src) => ['perl', [src]],
    strictAs: true,
    unbuffered: true,
  },
  lua: {
    file: 'main.lua',
    run: (src) => ['lua5.4', [src]],
    strictAs: true,
    unbuffered: true,
  },
  tcl: {
    file: 'main.tcl',
    run: (src) => ['tclsh', [src]],
    strictAs: true,
    unbuffered: true,
  },
  r: {
    file: 'main.R',
    run: (src) => ['Rscript', [src]],
  },
  haskell: {
    file: 'main.hs',
    compile: (src, bin) => ['ghc', ['-O', '-o', bin, src]],
    run: () => ['./main', []],
  },
  groovy: {
    file: 'main.groovy',
    run: (src) => ['groovy', [src]],
  },
  clojure: {
    file: 'main.clj',
    run: (src) => ['clojure', [src]],
  },
  elixir: {
    file: 'main.exs',
    run: (src) => ['elixir', [src]],
  },
  erlang: {
    file: 'main.erl',
    source: code => code.startsWith('#!') ? code : `#!/usr/bin/env escript\n${code}`,
    run: (src) => ['escript', [src]],
  },
  ocaml: {
    file: 'main.ml',
    compile: (src, bin) => ['ocamlc', ['-o', bin, src]],
    run: () => ['./main', []],
    strictAs: true,
    unbuffered: true,
  },
  racket: {
    file: 'main.rkt',
    run: (src) => ['racket', [src]],
  },
  scheme: {
    file: 'main.scm',
    run: (src) => ['guile', ['--no-auto-compile', src]],
  },
  lisp: {
    file: 'main.lisp',
    run: (src) => ['sbcl', ['--script', src]],
  },
  nasm: {
    file: 'main.asm',
    compile: (src, bin, dir, code) => {
      const obj = path.join(dir, 'main.o');
      const linker = /\b_start\b/.test(code) ? 'ld' : 'gcc -no-pie';
      const linkCmd = `${arm64 ? 'x86_64-linux-gnu-' : ''}${linker} "${obj}" -o "${bin}"`;
      return ['sh', ['-c', `nasm -f elf64 "${src}" -o "${obj}" && ${linkCmd}`]];
    },
    run: () => {
      if (!arm64) return ['./main', []];
      // A single host malloc arena leaves room for the normal x86 stack under prlimit.
      return ['env', [
        'MALLOC_ARENA_MAX=1', 'qemu-x86_64', '-U', 'MALLOC_ARENA_MAX',
        '-L', '/usr/x86_64-linux-gnu', '-E', 'LD_PRELOAD=/usr/local/lib/codecollab-nasm-stdout.so', './main',
      ]];
    },
    strictAs: true,
    unbuffered: !arm64,
  },
  objectivec: {
    file: 'main.m',
    compile: (src, bin) => ['gcc', ['-x', 'objective-c', src, '-o', bin, '-lobjc']],
    run: () => ['./main', []],
    strictAs: true,
    unbuffered: true,
  },
  d: {
    file: 'main.d',
    compile: (src, bin) => ['gdc', ['-O2', '-o', bin, src]],
    run: () => ['./main', []],
    strictAs: true,
    unbuffered: true,
  },
  nim: {
    file: 'main.nim',
    compile: (src, bin) => ['nim', ['c', '--nimcache:/tmp/nimcache', '-d:release', '--hints:off', `-o:${bin}`, src]],
    run: () => ['./main', []],
    strictAs: true,
    unbuffered: true,
  },
  ada: {
    file: 'main.adb',
    compile: (src, bin) => ['gnatmake', ['-o', bin, src]],
    run: () => ['./main', []],
    strictAs: true,
    unbuffered: true,
  },
  fortran: {
    file: 'main.f90',
    compile: (src, bin) => ['gfortran', ['-O2', '-o', bin, src]],
    run: () => ['./main', []],
    strictAs: true,
    unbuffered: true,
  },
  pascal: {
    file: 'main.pas',
    compile: (src, bin) => ['fpc', [`-o${bin}`, src]],
    run: () => ['./main', []],
    strictAs: true,
    unbuffered: true,
  },
  cobol: {
    file: 'main.cob',
    compile: (src, bin) => ['cobc', ['-x', '-free', '-o', bin, src]],
    run: () => ['./main', []],
    strictAs: true,
    unbuffered: true,
  },
  prolog: {
    file: 'main.pl',
    run: (src) => ['swipl', ['-q', '-f', src, '-t', 'halt']],
    strictAs: true,
    unbuffered: true,
  },
  sql: {
    file: 'main.sql',
    run: (src) => ['sh', ['-c', `sqlite3 :memory: < "${src}"`]],
    strictAs: true,
  },
};

const SUPPORTED_LANGUAGES = [...Object.keys(LANGUAGE_SPECS), 'brainfuck'];

module.exports = { LANGUAGE_SPECS, SUPPORTED_LANGUAGES };
