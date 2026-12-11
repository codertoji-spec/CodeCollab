const http = require('http');
const https = require('https');

// Set env vars before requiring the service so ACCOUNTS is populated
process.env.JDOODLE_CLIENT_ID_1 = 'test_id_1';
process.env.JDOODLE_CLIENT_SECRET_1 = 'test_secret_1';
process.env.JDOODLE_CLIENT_ID_2 = 'test_id_2';
process.env.JDOODLE_CLIENT_SECRET_2 = 'test_secret_2';
process.env.JDOODLE_CLIENT_ID_3 = 'test_id_3';
process.env.JDOODLE_CLIENT_SECRET_3 = 'test_secret_3';
process.env.JDOODLE_CLIENT_ID_4 = 'test_id_4';
process.env.JDOODLE_CLIENT_SECRET_4 = 'test_secret_4';

const executionService = require('../services/executionService');

jest.mock('http');
jest.mock('https');

describe('executionService JDoodle Failover', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Reset exhausted state for accounts before each test
    executionService._ACCOUNTS.forEach(a => {
      a.exhaustedUntil = 0;
    });
  });

  afterAll(() => {
    jest.restoreAllMocks();
  });

  // Helper to mock sequential https.request responses
  const mockHttpsRequest = (responses) => {
    let callCount = 0;
    https.request.mockImplementation((opts, callback) => {
      const responseConfig = responses[callCount] || responses[responses.length - 1];
      callCount++;

      if (responseConfig.networkError) {
        return {
          on: jest.fn((event, handler) => {
            if (event === 'error') {
              setTimeout(() => handler(new Error(responseConfig.networkError)), 10);
            }
          }),
          write: jest.fn(),
          end: jest.fn()
        };
      }

      const res = {
        statusCode: responseConfig.statusCode || 200,
        on: jest.fn((event, handler) => {
          if (event === 'data') {
            handler(JSON.stringify(responseConfig.data));
          }
          if (event === 'end') {
            handler();
          }
        })
      };

      if (callback) callback(res);

      return {
        on: jest.fn(),
        write: jest.fn(),
        end: jest.fn()
      };
    });
  };

  it('Account 1 succeeds -> account 1 result returned', async () => {
    mockHttpsRequest([
      { data: { output: 'Hello World', statusCode: 200 } }
    ]);
    
    const result = await executionService.run({ language: 'javascript', code: 'console.log("Hello World")' });
    
    expect(result.output).toBe('Hello World');
    expect(result.exitCode).toBeNull();
    expect(https.request).toHaveBeenCalledTimes(1);
  });

  it('Account 1 quota/rate-limit failure -> account 2 succeeds', async () => {
    mockHttpsRequest([
      { data: { error: 'Daily limit reached' }, statusCode: 429 },
      { data: { output: 'Hello World from 2', statusCode: 200 } }
    ]);
    
    const result = await executionService.run({ language: 'javascript', code: 'console.log("Hello World")' });
    
    expect(result.output).toBe('Hello World from 2');
    expect(https.request).toHaveBeenCalledTimes(2);
    expect(executionService._ACCOUNTS[0].exhaustedUntil).toBeGreaterThan(Date.now());
    expect(executionService._ACCOUNTS[1].exhaustedUntil).toBe(0);
  });

  it('Account 1 compilation error -> account 2 is NOT used', async () => {
    mockHttpsRequest([
      // JDoodle returns 200 even for compilation errors, error is in output, API error field is absent.
      { data: { output: 'SyntaxError: Unexpected token', statusCode: 200, exitCode: 1 } }
    ]);
    
    const result = await executionService.run({ language: 'javascript', code: 'console.log(' });
    
    expect(result.output).toContain('SyntaxError');
    expect(result.exitCode).toBe(1);
    expect(https.request).toHaveBeenCalledTimes(1);
  });

  it('Account 1 infrastructure failure -> account 2 is attempted', async () => {
    mockHttpsRequest([
      { networkError: 'ECONNRESET' },
      { data: { output: 'Recovered execution', statusCode: 200 } }
    ]);
    
    const result = await executionService.run({ language: 'python', code: 'print("Recovered")' });
    
    expect(result.output).toBe('Recovered execution');
    expect(https.request).toHaveBeenCalledTimes(2);
  });

  it('All accounts fail -> meaningful error returned', async () => {
    mockHttpsRequest([
      { data: { error: 'Daily limit reached' }, statusCode: 429 },
      { data: { error: 'Daily limit reached' }, statusCode: 429 },
      { data: { error: 'Daily limit reached' }, statusCode: 429 },
      { data: { error: 'Daily limit reached' }, statusCode: 429 },
    ]);
    
    const result = await executionService.run({ language: 'python', code: 'print("Failed")' });
    
    expect(result.error).toContain('Execution API error after trying available accounts: API Error: Daily limit reached');
    expect(https.request).toHaveBeenCalledTimes(4);
  });
  
  it('Credentials are never exposed in returned responses/logs', async () => {
    mockHttpsRequest([
      { data: { error: 'Unauthorized' }, statusCode: 401 },
      { data: { error: 'Unauthorized' }, statusCode: 401 },
    ]);
    
    const result = await executionService.run({ language: 'cpp', code: 'int main(){}' });
    
    expect(result.error).not.toContain('test_secret_1');
    expect(result.error).not.toContain('test_secret_2');
    expect(result.error).not.toContain('test_id_1');
    expect(result.error).not.toContain('test_id_2');
  });
});

test('Execution capacity is shared across requests and released when a run ends', () => {
  const { reserveRun } = executionService;
  const reservations = [];
  try {
    const first = reserveRun('editor');
    expect(typeof first).toBe('function');
    reservations.push(first);
    expect(reserveRun('editor')).toBeNull();
    for (let index = 0; index < 7; index++) reservations.push(reserveRun(`editor-${index}`));
    expect(reservations.every(release => typeof release === 'function')).toBe(true);
    expect(reserveRun('another-editor')).toBeNull();
    reservations.shift()();
    const reopened = reserveRun('editor');
    expect(typeof reopened).toBe('function');
    reservations.push(reopened);
    first();
    expect(reserveRun('editor')).toBeNull();
    reservations.pop()();
    const next = reserveRun('another-editor');
    expect(typeof next).toBe('function');
    reservations.push(next);
  } finally {
    reservations.forEach(release => release?.());
  }
});

describe('executionService C++ Web Runner (runner: "web")', () => {
  const originalUrl = process.env.CPP_WEB_RUNNER_URL;
  const originalSecret = process.env.CPP_WEB_RUNNER_SECRET;
  const originalEnabled = process.env.CPP_WEB_RUNNER_ENABLED;

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.CPP_WEB_RUNNER_URL;
    delete process.env.CPP_WEB_RUNNER_SECRET;
    delete process.env.CPP_WEB_RUNNER_ENABLED;
  });

  afterAll(() => {
    if (originalUrl !== undefined) process.env.CPP_WEB_RUNNER_URL = originalUrl;
    else delete process.env.CPP_WEB_RUNNER_URL;
    if (originalSecret !== undefined) process.env.CPP_WEB_RUNNER_SECRET = originalSecret;
    else delete process.env.CPP_WEB_RUNNER_SECRET;
    if (originalEnabled !== undefined) process.env.CPP_WEB_RUNNER_ENABLED = originalEnabled;
    else delete process.env.CPP_WEB_RUNNER_ENABLED;
  });

  it('Returns clean error when CPP_WEB_RUNNER_URL is not configured', async () => {
    const result = await executionService.run({
      language: 'cpp',
      code: 'int main() { return 0; }',
      runner: 'web',
    });

    expect(result.runner).toBe('web');
    expect(result.exitCode).toBe(1);
    expect(result.error).toContain('Web Runner is unavailable');
    expect(https.request).not.toHaveBeenCalled();
    expect(http.request).not.toHaveBeenCalled();
  });

  it('Honors an explicit pause even when its URL and secret are configured', async () => {
    process.env.CPP_WEB_RUNNER_URL = 'https://runner.example.com';
    process.env.CPP_WEB_RUNNER_SECRET = 'fixture-secret';
    process.env.CPP_WEB_RUNNER_ENABLED = 'false';

    const result = await executionService.run({ language: 'cpp', code: 'int main() {}', runner: 'web' });

    expect(result.error).toContain('Web Runner is unavailable');
    expect(https.request).not.toHaveBeenCalled();
    expect(http.request).not.toHaveBeenCalled();
  });

  it('Rejects unsupported languages on web runner', async () => {
    process.env.CPP_WEB_RUNNER_URL = 'https://runner.example.com';
    const result = await executionService.run({
      language: 'lolcode',
      code: 'HAI 1.2\nKTHXBYE',
      runner: 'web',
    });

    expect(result.runner).toBe('web');
    expect(result.exitCode).toBe(1);
    expect(result.error).toContain('does not support lolcode yet');
    expect(https.request).not.toHaveBeenCalled();
  });

  it('Forwards C++ code and stdin with X-Runner-Secret header to CPP_WEB_RUNNER_URL', async () => {
    process.env.CPP_WEB_RUNNER_URL = 'https://runner.example.com/';
    process.env.CPP_WEB_RUNNER_SECRET = 'super_secret_token';

    let capturedOpts = null;
    let capturedBody = '';
    https.request.mockImplementation((opts, callback) => {
      capturedOpts = opts;
      const res = {
        statusCode: 200,
        on: jest.fn((event, handler) => {
          if (event === 'data') {
            handler(JSON.stringify({
              output: 'Hello 42\n',
              error: '',
              compilerMessage: 'warning: unused variable',
              exitCode: 0,
              signal: null,
              runner: 'web',
            }));
          }
          if (event === 'end') handler();
        }),
      };
      callback(res);
      return {
        on: jest.fn(),
        write: jest.fn((chunk) => { capturedBody += chunk; }),
        end: jest.fn(),
        destroy: jest.fn(),
      };
    });

    const result = await executionService.run({
      language: 'cpp',
      code: '#include <iostream>\nint main(){ int x; std::cin >> x; std::cout << "Hello " << x << "\\n"; }',
      stdin: '42',
      runner: 'web',
    });

    expect(capturedOpts.hostname).toBe('runner.example.com');
    expect(capturedOpts.path).toBe('/run');
    expect(capturedOpts.headers['X-Runner-Secret']).toBe('super_secret_token');
    expect(JSON.parse(capturedBody)).toEqual({
      language: 'cpp',
      code: '#include <iostream>\nint main(){ int x; std::cin >> x; std::cout << "Hello " << x << "\\n"; }',
      stdin: '42',
    });
    expect(result).toEqual({
      output: 'Hello 42\n',
      error: '',
      compilerMessage: 'warning: unused variable',
      exitCode: 0,
      signal: null,
      runner: 'web',
    });
  });

  it('Returns clean error when web runner is unreachable', async () => {
    process.env.CPP_WEB_RUNNER_URL = 'http://localhost:7860';
    process.env.CPP_WEB_RUNNER_SECRET = 'secret';

    http.request.mockImplementation(() => ({
      on: jest.fn((event, handler) => {
        if (event === 'error') {
          setTimeout(() => handler(new Error('ECONNREFUSED')), 10);
        }
      }),
      write: jest.fn(),
      end: jest.fn(),
      destroy: jest.fn(),
    }));

    const result = await executionService.run({
      language: 'cpp',
      code: 'int main(){}',
      runner: 'web',
    });

    expect(result.runner).toBe('web');
    expect(result.exitCode).toBe(1);
    expect(result.error).toContain('unreachable');
    expect(result.error).toContain('ECONNREFUSED');
  });

  it('Returns clean error when web runner returns HTTP 401', async () => {
    process.env.CPP_WEB_RUNNER_URL = 'https://runner.example.com';
    process.env.CPP_WEB_RUNNER_SECRET = 'wrong';

    https.request.mockImplementation((opts, callback) => {
      const res = {
        statusCode: 401,
        on: jest.fn((event, handler) => {
          if (event === 'data') handler(JSON.stringify({ error: 'Unauthorized' }));
          if (event === 'end') handler();
        }),
      };
      callback(res);
      return {
        on: jest.fn(),
        write: jest.fn(),
        end: jest.fn(),
        destroy: jest.fn(),
      };
    });

    const result = await executionService.run({
      language: 'cpp',
      code: 'int main(){}',
      runner: 'web',
    });

    expect(result.runner).toBe('web');
    expect(result.exitCode).toBe(1);
    expect(result.error).toBe('Unauthorized');
  });
});
