#!/usr/bin/env node

import { loadConfig } from './config.js';
import { createServer } from './server.js';
import { connectStdio } from './transport/stdio.js';
import { startHttpTransport } from './transport/http-sse.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const server = createServer(config);

  if (config.transport === 'http') {
    await startHttpTransport(server, config.port, {
      webhookSecret: config.webhookSecret,
    });
  } else {
    await connectStdio(server);
  }
}

main().catch((err) => {
  console.error('[bling-mcp] Fatal error:', err);
  process.exit(1);
});
