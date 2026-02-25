import { describe, it, expect, afterEach } from 'vitest';
import { CallbackServer } from '../../../src/auth/callback-server.js';

// Use unique port per test to avoid port reuse issues
let portCounter = 19870;
function nextPort() {
  return portCounter++;
}

describe('CallbackServer', () => {
  let server: CallbackServer;

  afterEach(() => {
    server?.stop();
  });

  it('should resolve with code when valid callback arrives', async () => {
    const port = nextPort();
    server = new CallbackServer(port);
    const state = 'test-state-abc123';

    const codePromise = server.waitForCallback(state);

    await new Promise((r) => setTimeout(r, 100));
    const response = await fetch(
      `http://127.0.0.1:${port}/oauth/callback?code=auth-code-xyz&state=${state}`,
    );
    expect(response.status).toBe(200);

    const code = await codePromise;
    expect(code).toBe('auth-code-xyz');
  });

  it('should reject when state does not match', async () => {
    const port = nextPort();
    server = new CallbackServer(port);
    const state = 'expected-state';

    const resultPromise = server.waitForCallback(state).then(
      (code) => ({ type: 'resolved' as const, code }),
      (err) => ({ type: 'rejected' as const, error: err as Error }),
    );

    await new Promise((r) => setTimeout(r, 100));
    fetch(
      `http://127.0.0.1:${port}/oauth/callback?code=abc&state=wrong-state`,
    ).catch(() => {});

    const result = await resultPromise;
    expect(result.type).toBe('rejected');
    if (result.type === 'rejected') {
      expect(result.error.message).toContain('state mismatch');
    }
  });

  it('should reject when error parameter is present', async () => {
    const port = nextPort();
    server = new CallbackServer(port);
    const state = 'test-state';

    const resultPromise = server.waitForCallback(state).then(
      (code) => ({ type: 'resolved' as const, code }),
      (err) => ({ type: 'rejected' as const, error: err as Error }),
    );

    await new Promise((r) => setTimeout(r, 100));
    fetch(
      `http://127.0.0.1:${port}/oauth/callback?error=access_denied&error_description=User+denied&state=${state}`,
    ).catch(() => {});

    const result = await resultPromise;
    expect(result.type).toBe('rejected');
    if (result.type === 'rejected') {
      expect(result.error.message).toContain('access_denied');
    }
  });

  it('should return 404 for non-callback paths', async () => {
    const port = nextPort();
    server = new CallbackServer(port);
    const state = 'test-state';

    const codePromise = server.waitForCallback(state);

    await new Promise((r) => setTimeout(r, 100));
    const response = await fetch(`http://127.0.0.1:${port}/wrong-path`);
    expect(response.status).toBe(404);

    // Clean up — send valid callback so the promise resolves
    await fetch(
      `http://127.0.0.1:${port}/oauth/callback?code=cleanup&state=${state}`,
    );
    await codePromise;
  });

  it('should expose the callback URL', () => {
    const port = nextPort();
    server = new CallbackServer(port);
    expect(server.callbackUrl).toBe(`http://localhost:${port}/oauth/callback`);
  });
});
