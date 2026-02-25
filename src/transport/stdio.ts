import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

/**
 * Connects the MCP server to stdin/stdout transport.
 * Used when running as a subprocess (e.g., from Claude Desktop, Cursor, CLI).
 */
export async function connectStdio(server: McpServer): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);

  // Log to stderr (stdout is reserved for MCP protocol messages)
  console.error('[bling-mcp] Server started on stdio transport');
}
