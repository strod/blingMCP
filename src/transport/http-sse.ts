import { randomUUID } from 'node:crypto';
import express from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerWebhookRoute } from '../webhooks/webhook-server.js';

export interface HttpTransportOptions {
  webhookSecret?: string;
}

/**
 * Starts an Express server with Streamable HTTP transport for the MCP server.
 * Used for remote/multi-session deployments.
 *
 * Routes:
 * - POST/GET/DELETE /mcp — MCP Streamable HTTP transport
 * - POST /webhooks/bling — Bling webhook receiver (if webhookSecret is set)
 * - GET /health — Health check
 */
export async function startHttpTransport(
  server: McpServer,
  port: number,
  options: HttpTransportOptions = {},
): Promise<void> {
  const app = express();

  // MCP Streamable HTTP transport needs raw JSON bodies
  app.use('/mcp', express.json());

  // Session-scoped transports
  const transports = new Map<string, StreamableHTTPServerTransport>();

  app.all('/mcp', async (req, res) => {
    // Check for existing session
    const sessionId = req.headers['mcp-session-id'] as string | undefined;

    if (sessionId && transports.has(sessionId)) {
      // Existing session
      const transport = transports.get(sessionId)!;
      await transport.handleRequest(req, res, req.body);
      return;
    }

    // New session — only allowed for POST (initialization)
    if (req.method === 'POST' && !sessionId) {
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
      });

      transport.onclose = () => {
        const sid = transport.sessionId;
        if (sid) transports.delete(sid);
      };

      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);

      // Session ID is assigned during handleRequest, so store it after
      const sid = transport.sessionId;
      if (sid) transports.set(sid, transport);
      return;
    }

    // Invalid request
    res.status(400).json({ error: 'Invalid request. Missing or unknown session.' });
  });

  // Webhook receiver (only if secret is configured)
  if (options.webhookSecret) {
    registerWebhookRoute(app, options.webhookSecret);
    console.error(`[bling-mcp] Webhook endpoint: http://localhost:${port}/webhooks/bling`);
  }

  // Health check
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', sessions: transports.size });
  });

  return new Promise((resolve) => {
    app.listen(port, () => {
      console.error(`[bling-mcp] HTTP server listening on port ${port}`);
      console.error(`[bling-mcp] MCP endpoint: http://localhost:${port}/mcp`);
      resolve();
    });
  });
}
