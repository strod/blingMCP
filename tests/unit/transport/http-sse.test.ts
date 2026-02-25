import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the SDK transport — make handleRequest end the response so fetch doesn't hang
vi.mock('@modelcontextprotocol/sdk/server/streamableHttp.js', () => ({
  StreamableHTTPServerTransport: vi.fn().mockImplementation(() => ({
    sessionId: 'test-session-id',
    handleRequest: vi.fn().mockImplementation(
      async (_req: unknown, res: { writeHead: Function; end: Function }) => {
        // Simulate the real transport writing a response
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ jsonrpc: '2.0', result: {}, id: 1 }));
      },
    ),
    start: vi.fn(),
    close: vi.fn(),
    send: vi.fn(),
    onclose: undefined,
  })),
}));

import { startHttpTransport } from '../../../src/transport/http-sse.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

// Use a port counter to avoid conflicts between tests
let portCounter = 19950;

describe('startHttpTransport', () => {
  let mockServer: McpServer;

  beforeEach(() => {
    vi.clearAllMocks();
    mockServer = {
      connect: vi.fn().mockResolvedValue(undefined),
    } as unknown as McpServer;
  });

  it('should start an Express server and respond on /health', async () => {
    const port = portCounter++;
    await startHttpTransport(mockServer, port);

    const response = await fetch(`http://localhost:${port}/health`);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.status).toBe('ok');
    expect(body.sessions).toBe(0);
  });

  it('should create transport and connect server on new POST /mcp', async () => {
    const port = portCounter++;
    await startHttpTransport(mockServer, port);

    const response = await fetch(`http://localhost:${port}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        method: 'initialize',
        params: {},
        id: 1,
      }),
    });

    expect(response.status).toBe(200);
    expect(mockServer.connect).toHaveBeenCalledTimes(1);
  });

  it('should reject requests with unknown session ID', async () => {
    const port = portCounter++;
    await startHttpTransport(mockServer, port);

    const response = await fetch(`http://localhost:${port}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'mcp-session-id': 'nonexistent-session',
      },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'test', id: 1 }),
    });

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error).toContain('Invalid request');
  });

  it('should track sessions after creation', async () => {
    const port = portCounter++;
    await startHttpTransport(mockServer, port);

    // Create a session
    await fetch(`http://localhost:${port}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'initialize', params: {}, id: 1 }),
    });

    // Health should now report 1 session
    const health = await fetch(`http://localhost:${port}/health`);
    const body = await health.json();
    expect(body.sessions).toBe(1);
  });
});
