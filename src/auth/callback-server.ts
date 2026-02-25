import * as http from 'node:http';
import { URL } from 'node:url';

const TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes

interface CallbackResult {
  code: string;
  state: string;
}

export class CallbackServer {
  private server: http.Server | null = null;

  constructor(private readonly port: number) {}

  /**
   * Starts a temporary HTTP server and waits for the OAuth callback.
   * Resolves with the authorization code and state, or rejects on timeout.
   * The server auto-closes after receiving one callback or on timeout.
   */
  async waitForCallback(expectedState: string): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      let timeoutHandle: ReturnType<typeof setTimeout>;

      const cleanup = () => {
        clearTimeout(timeoutHandle);
        if (this.server) {
          this.server.close();
          this.server = null;
        }
      };

      this.server = http.createServer((req, res) => {
        if (!req.url) {
          res.writeHead(400, { 'Content-Type': 'text/plain' });
          res.end('Bad request');
          return;
        }

        const url = new URL(req.url, `http://localhost:${this.port}`);

        if (url.pathname !== '/oauth/callback') {
          res.writeHead(404, { 'Content-Type': 'text/plain' });
          res.end('Not found');
          return;
        }

        const code = url.searchParams.get('code');
        const state = url.searchParams.get('state');
        const error = url.searchParams.get('error');
        const errorDescription = url.searchParams.get('error_description');

        if (error) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(buildHtmlPage(
            'Authorization Failed',
            `Error: ${error}\n${errorDescription ?? ''}`,
            false,
          ));
          cleanup();
          reject(new Error(`OAuth authorization denied: ${error} - ${errorDescription ?? 'no description'}`));
          return;
        }

        if (!code || !state) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(buildHtmlPage(
            'Invalid Callback',
            'Missing code or state parameter.',
            false,
          ));
          return;
        }

        if (state !== expectedState) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(buildHtmlPage(
            'Invalid State',
            'State parameter mismatch. Possible CSRF attack. Please try again.',
            false,
          ));
          cleanup();
          reject(new Error('OAuth state mismatch — possible CSRF attack'));
          return;
        }

        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(buildHtmlPage(
          'Authorization Successful',
          'You can close this window and return to your application.',
          true,
        ));
        cleanup();
        resolve(code);
      });

      this.server.on('error', (err) => {
        cleanup();
        reject(new Error(`OAuth callback server error: ${err.message}`));
      });

      this.server.listen(this.port, '127.0.0.1', () => {
        // Server is ready
      });

      timeoutHandle = setTimeout(() => {
        cleanup();
        reject(new Error('OAuth callback timeout — no authorization received within 5 minutes'));
      }, TIMEOUT_MS);
    });
  }

  get callbackUrl(): string {
    return `http://localhost:${this.port}/oauth/callback`;
  }

  stop(): void {
    if (this.server) {
      this.server.close();
      this.server = null;
    }
  }
}

function buildHtmlPage(title: string, message: string, success: boolean): string {
  const color = success ? '#22c55e' : '#ef4444';
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Bling MCP - ${title}</title>
<style>
  body { font-family: system-ui, sans-serif; display: flex; justify-content: center;
    align-items: center; min-height: 100vh; margin: 0; background: #0f172a; color: #e2e8f0; }
  .card { text-align: center; padding: 3rem; border-radius: 1rem;
    background: #1e293b; border: 1px solid ${color}; max-width: 480px; }
  h1 { color: ${color}; margin-top: 0; }
</style></head>
<body><div class="card"><h1>${title}</h1><p>${message}</p></div></body></html>`;
}
