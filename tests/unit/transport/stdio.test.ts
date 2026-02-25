import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the SDK transport
vi.mock('@modelcontextprotocol/sdk/server/stdio.js', () => ({
  StdioServerTransport: vi.fn().mockImplementation(() => ({
    start: vi.fn(),
    close: vi.fn(),
    send: vi.fn(),
  })),
}));

import { connectStdio } from '../../../src/transport/stdio.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

describe('connectStdio', () => {
  let mockServer: McpServer;

  beforeEach(() => {
    vi.clearAllMocks();
    mockServer = {
      connect: vi.fn().mockResolvedValue(undefined),
    } as unknown as McpServer;
  });

  it('should create a StdioServerTransport and connect', async () => {
    await connectStdio(mockServer);

    expect(StdioServerTransport).toHaveBeenCalledTimes(1);
    expect(mockServer.connect).toHaveBeenCalledTimes(1);

    // The argument should be the transport instance
    const transportInstance = (StdioServerTransport as unknown as ReturnType<typeof vi.fn>).mock
      .results[0]!.value;
    expect(mockServer.connect).toHaveBeenCalledWith(transportInstance);
  });
});
