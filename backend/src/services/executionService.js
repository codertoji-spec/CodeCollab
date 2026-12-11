/**
 * executionService.js — JDoodle API backend (temporary)
 * Updated with robust JDoodle API key failover.
 */

const http = require('http');
const https = require('https');

const EXEC_TIMEOUT_MS = parseInt(process.env.EXEC_TIMEOUT_MS || '15000', 10);
const WEB_RUNNER_TIMEOUT_MS = parseInt(process.env.CPP_WEB_RUNNER_TIMEOUT_MS || '60000', 10);

const ACCOUNTS = [
  { id: process.env.JDOODLE_CLIENT_ID_1, secret: process.env.JDOODLE_CLIENT_SECRET_1, name: 'Account 1', exhaustedUntil: 0 },
  { id: process.env.JDOODLE_CLIENT_ID_2, secret: process.env.JDOODLE_CLIENT_SECRET_2, name: 'Account 2', exhaustedUntil: 0 },
  { id: process.env.JDOODLE_CLIENT_ID_3, secret: process.env.JDOODLE_CLIENT_SECRET_3, name: 'Account 3', exhaustedUntil: 0 },
  { id: process.env.JDOODLE_CLIENT_ID_4, secret: process.env.JDOODLE_CLIENT_SECRET_4, name: 'Account 4', exhaustedUntil: 0 },
  { id: process.env.JDOODLE_CLIENT_ID_5, secret: process.env.JDOODLE_CLIENT_SECRET_5, name: 'Account 5', exhaustedUntil: 0 },
  { id: process.env.JDOODLE_CLIENT_ID_6, secret: process.env.JDOODLE_CLIENT_SECRET_6, name: 'Account 6', exhaustedUntil: 0 },
  { id: process.env.JDOODLE_CLIENT_ID_7, secret: process.env.JDOODLE_CLIENT_SECRET_7, name: 'Account 7', exhaustedUntil: 0 },
  { id: process.env.JDOODLE_CLIENT_ID_8, secret: process.env.JDOODLE_CLIENT_SECRET_8, name: 'Account 8', exhaustedUntil: 0 },
].filter(a => a.id && a.secret);

// Fallback to legacy env vars if new ones are not set
if (ACCOUNTS.length === 0 && process.env.JDOODLE_CLIENT_ID && process.env.JDOODLE_CLIENT_SECRET) {
  ACCOUNTS.push({ id: process.env.JDOODLE_CLIENT_ID, secret: process.env.JDOODLE_CLIENT_SECRET, name: 'Legacy Account', exhaustedUntil: 0 });
}

if (ACCOUNTS.length === 0) {
  console.warn(
    'WARNING: JDoodle client credentials are not set in backend/.env. ' +
    'Code execution will be disabled until they are configured.'
  );
}

const COOLDOWN_PERIOD_MS = 5 * 60 * 1000; // 5 minutes (was 1 hour)

const LANG_MAP = {
  // ── Popular ────────────────────────────────────────────────────────────────
  javascript:   { language: 'nodejs',      versionIndex: '4' },
  python:       { language: 'python3',     versionIndex: '4' },
  java:         { language: 'java',        versionIndex: '4' },
  cpp:          { language: 'cpp17',       versionIndex: '1' },
  typescript:   { language: 'typescript',  versionIndex: '0' },
  go:           { language: 'go',          versionIndex: '4' },
  rust:         { language: 'rust',        versionIndex: '4' },

  // ── Popular (new) ──────────────────────────────────────────────────────────
  c:            { language: 'c',           versionIndex: '0' },
  csharp:       { language: 'csharp',      versionIndex: '0' },
  kotlin:       { language: 'kotlin',      versionIndex: '0' },
  swift:        { language: 'swift',       versionIndex: '0' },
  ruby:         { language: 'ruby',        versionIndex: '0' },
  php:          { language: 'php',         versionIndex: '0' },
  dart:         { language: 'dart',        versionIndex: '0' },

  // ── Scripting ──────────────────────────────────────────────────────────────
  bash:         { language: 'bash',        versionIndex: '0' },
  perl:         { language: 'perl',        versionIndex: '0' },
  lua:          { language: 'lua',         versionIndex: '0' },
  r:            { language: 'r',           versionIndex: '0' },
  coffeescript: { language: 'coffeescript', versionIndex: '0' },
  tcl:          { language: 'tcl',         versionIndex: '0' },
  octave:       { language: 'octave',      versionIndex: '0' },

  // ── Functional ─────────────────────────────────────────────────────────────
  haskell:      { language: 'haskell',     versionIndex: '0' },
  scala:        { language: 'scala',       versionIndex: '0' },
  elixir:       { language: 'elixir',      versionIndex: '0' },
  erlang:       { language: 'erlang',      versionIndex: '0' },
  clojure:      { language: 'clojure',     versionIndex: '0' },
  fsharp:       { language: 'fsharp',      versionIndex: '0' },
  ocaml:        { language: 'ocaml',       versionIndex: '0' },
  racket:       { language: 'racket',      versionIndex: '0' },
  scheme:       { language: 'scheme',      versionIndex: '0' },
  lisp:         { language: 'lisp',        versionIndex: '0' },
  sml:          { language: 'sml',         versionIndex: '0' },

  // ── Systems ────────────────────────────────────────────────────────────────
  nasm:         { language: 'nasm',        versionIndex: '0' },
  objectivec:   { language: 'objectivec',  versionIndex: '0' },
  d:            { language: 'd',           versionIndex: '0' },
  nim:          { language: 'nim',         versionIndex: '0' },
  zig:          { language: 'zig',         versionIndex: '0' },
  ada:          { language: 'ada',         versionIndex: '0' },
  fortran:      { language: 'fortran',     versionIndex: '0' },
  pascal:       { language: 'pascal',      versionIndex: '0' },
  cobol:        { language: 'cobol',       versionIndex: '0' },

  // ── JVM & .NET ─────────────────────────────────────────────────────────────
  groovy:       { language: 'groovy',      versionIndex: '0' },
  vb:           { language: 'vbn',         versionIndex: '0' },

  // ── Logic & Academic ───────────────────────────────────────────────────────
  prolog:       { language: 'prolog',      versionIndex: '0' },
  julia:        { language: 'julia',       versionIndex: '0' },
  crystal:      { language: 'crystal',     versionIndex: '0' },
  smalltalk:    { language: 'smalltalk',   versionIndex: '0' },
  factor:       { language: 'factor',      versionIndex: '0' },
  icon:         { language: 'icon',        versionIndex: '0' },
  pike:         { language: 'pike',        versionIndex: '0' },
  lolcode:      { language: 'lolcode',     versionIndex: '0' },
  brainfuck:    { language: 'brainfuck',   versionIndex: '0' },
  spidermonkey: { language: 'spidermonkey', versionIndex: '0' },

  // ── Database ───────────────────────────────────────────────────────────────
  sql:          { language: 'sql',         versionIndex: '0' },
};

function jdoodlePost(body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const opts = {
      hostname: 'api.jdoodle.com',
      port: 443,
      path: '/v1/execute',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data),
      },
    };
    const timer = setTimeout(() => reject(new Error('JDoodle timeout')), EXEC_TIMEOUT_MS);
    const req = https.request(opts, (res) => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => {
        clearTimeout(timer);
        try { resolve({ status: res.statusCode, data: JSON.parse(d) }); }
        catch (e) { reject(new Error('Parse error: ' + d.slice(0, 200))); }
      });
    });
    req.on('error', e => { clearTimeout(timer); reject(e); });
    req.write(data);
    req.end();
  });
}

function getAvailableAccount() {
  const now = Date.now();
  for (const account of ACCOUNTS) {
    if (account.exhaustedUntil < now) {
      return account;
    }
  }
  return null;
}

function markAccountExhausted(account) {
  console.log(`[JDoodle] ${account.name} quota/rate limit detected -> switching. Cooldown applied.`);
  account.exhaustedUntil = Date.now() + COOLDOWN_PERIOD_MS;
}

async function executeWithAccount(account, lang, code, stdin) {
  console.log(`[JDoodle] ${account.name} selected`);
  const response = await jdoodlePost({
    clientId: account.id,
    clientSecret: account.secret,
    script: code,
    stdin: stdin || '',
    language: lang.language,
    versionIndex: lang.versionIndex,
  });

  const result = response.data;
  
  // Distinguish between JDoodle API failures and actual code execution results.
  // JDoodle API failures (quota, unauthorized) often include an 'error' field or non-200 status.
  // Normal compilation/runtime errors appear in result.output, and result.error is absent.
  if (result.error || response.status !== 200) {
    throw new Error(`API Error: ${result.error || `HTTP ${response.status}`}`);
  }

  return {
    output: result.output || '',
    error: '',
    compilerMessage: '',
    exitCode: Number.isInteger(result.exitCode) ? result.exitCode : null,
    signal: null,
    runner: 'jdoodle',
  };
}

function webRunnerPost(endpointUrl, secret, body) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(endpointUrl);
    } catch {
      return reject(new Error('Invalid CPP_WEB_RUNNER_URL'));
    }

    const transport = parsed.protocol === 'https:' ? https : http;
    const data = JSON.stringify(body);
    const opts = {
      hostname: parsed.hostname,
      port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
      path: `${parsed.pathname}${parsed.search}`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data),
        'X-Runner-Secret': secret || '',
      },
    };

    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      req.destroy(new Error('Web runner request timed out'));
      reject(new Error('Web runner request timed out'));
    }, WEB_RUNNER_TIMEOUT_MS);

    const req = transport.request(opts, (res) => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          resolve({ status: res.statusCode, data: JSON.parse(d) });
        } catch {
          reject(new Error(`Invalid response from web runner (HTTP ${res.statusCode})`));
        }
      });
    });

    req.on('error', (e) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(e);
    });

    req.write(data);
    req.end();
  });
}

const WEB_RUNNER_LANGS = new Set([
  'cpp', 'c', 'javascript', 'typescript', 'coffeescript',
  'python', 'java', 'csharp', 'go', 'rust', 'ruby', 'php',
  'bash', 'perl', 'lua', 'tcl', 'r', 'haskell', 'groovy',
  'clojure', 'elixir', 'erlang', 'ocaml', 'racket', 'scheme',
  'lisp', 'nasm', 'objectivec', 'd', 'nim', 'ada', 'fortran',
  'pascal', 'cobol', 'prolog', 'sql', 'brainfuck',
]);

function webRunnerAvailable() {
  return process.env.CPP_WEB_RUNNER_ENABLED !== 'false' &&
    Boolean(process.env.CPP_WEB_RUNNER_URL?.trim() && process.env.CPP_WEB_RUNNER_SECRET?.trim());
}

const activeRuns = new Set();

function reserveRun(userId) {
  if (activeRuns.size >= 8 || activeRuns.has(userId)) return null;
  activeRuns.add(userId);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeRuns.delete(userId);
  };
}

async function runOnWeb({ language = 'cpp', code, stdin = '' }) {
  if (!webRunnerAvailable()) {
    return {
      output: '',
      error: 'Web Runner is unavailable.',
      compilerMessage: '',
      exitCode: 1,
      signal: null,
      runner: 'web',
    };
  }

  const baseUrl = process.env.CPP_WEB_RUNNER_URL.trim().replace(/\/+$/, '');
  const endpoint = baseUrl.endsWith('/run') ? baseUrl : `${baseUrl}/run`;
  const secret = process.env.CPP_WEB_RUNNER_SECRET || '';

  try {
    const response = await webRunnerPost(endpoint, secret, { language, code, stdin });
    const result = response.data || {};

    if (response.status < 200 || response.status >= 300) {
      return {
        output: '',
        error: result.error || `Web Runner returned HTTP ${response.status}.`,
        compilerMessage: result.compilerMessage || '',
        exitCode: 1,
        signal: null,
        runner: 'web',
      };
    }

    return {
      output: typeof result.output === 'string' ? result.output : '',
      error: typeof result.error === 'string' ? result.error : '',
      compilerMessage: typeof result.compilerMessage === 'string' ? result.compilerMessage : '',
      exitCode: Number.isInteger(result.exitCode) ? result.exitCode : null,
      signal: result.signal || null,
      runner: 'web',
    };
  } catch (err) {
    return {
      output: '',
      error: `Web Runner is unreachable (${err.message}). Use the standard Run button (JDoodle) instead.`,
      compilerMessage: '',
      exitCode: 1,
      signal: null,
      runner: 'web',
    };
  }
}

async function run({ language, code, stdin = '', runner = 'jdoodle' }) {
  if (runner === 'web') {
    if (!WEB_RUNNER_LANGS.has(language)) {
      return {
        output: '',
        error: `Run on Web does not support ${language} yet. Use the standard Run button (JDoodle) instead.`,
        compilerMessage: '',
        exitCode: 1,
        signal: null,
        runner: 'web',
      };
    }
    return runOnWeb({ language, code, stdin });
  }

  if (!Object.hasOwn(LANG_MAP, language)) throw new Error(`Unsupported language: ${language}`);
  const lang = LANG_MAP[language];

  if (ACCOUNTS.length === 0) {
    return { 
      output: '', 
      error: 'Code execution is disabled. Please configure JDoodle API keys in the backend/.env file to enable this feature.', 
      compilerMessage: '', 
      exitCode: 1, 
      signal: null 
    };
  }

  let lastError = null;

  for (let attempt = 0; attempt < ACCOUNTS.length; attempt++) {
    let account = getAvailableAccount();
    
    if (!account) {
      // If all accounts are currently in cooldown, fallback to the one whose cooldown expires soonest
      // rather than hard-failing without even trying JDoodle!
      account = ACCOUNTS.slice().sort((a, b) => a.exhaustedUntil - b.exhaustedUntil)[0];
    }

    try {
      return await executeWithAccount(account, lang, code, stdin);
    } catch (err) {
      lastError = err;
      const errMsg = err?.message?.toLowerCase() || '';
      const isTimeout = errMsg.includes('timeout');
      const isQuotaLimit = errMsg.includes('daily limit') || errMsg.includes('quota') || errMsg.includes('429');
      
      if (isQuotaLimit) {
        // Quota exhausted -> lock account for cooldown and try next account
        markAccountExhausted(account);
      } else if (isTimeout) {
        // Script timeout (e.g. waiting for STDIN / cin) -> do NOT lock account, abort immediately to show hint
        break;
      } else {
        // Infrastructure / network failure -> try next account without locking this one out for an hour
        console.warn(`[JDoodle] ${account.name} error: ${err.message}. Trying next account...`);
      }
    }
  }

  const isTimeout = lastError?.message?.includes('timeout') || lastError?.message?.includes('Timeout');
  const userFriendlyError = isTimeout
    ? 'Execution timed out. If your code uses interactive input (cin, scanf, input(), etc.), remember that JDoodle requires all input to be pre-entered in the "INPUT (STDIN)" box before clicking Run.'
    : `Execution API error after trying available accounts: ${lastError.message}`;

  return { 
    output: '', 
    error: userFriendlyError, 
    compilerMessage: '', 
    exitCode: null, 
    signal: null,
    runner: 'jdoodle',
  };
}

module.exports = { run, _ACCOUNTS: ACCOUNTS, WEB_RUNNER_LANGS, webRunnerAvailable, reserveRun };
