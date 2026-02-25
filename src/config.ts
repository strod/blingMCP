import { z } from 'zod';

const ConfigSchema = z.object({
  clientId: z.string().min(1, 'BLING_CLIENT_ID is required'),
  clientSecret: z.string().min(1, 'BLING_CLIENT_SECRET is required'),
  encryptionKey: z.string().min(32, 'BLING_TOKEN_ENCRYPTION_KEY must be at least 32 characters'),
  transport: z.enum(['stdio', 'http']).default('stdio'),
  port: z.coerce.number().int().min(1).default(3000),
  oauthCallbackPort: z.coerce.number().int().min(1).default(9876),
  apiBaseUrl: z.string().url().default('https://api.bling.com.br/Api/v3'),
  logLevel: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  dailyRequestBudget: z.coerce.number().int().min(1).max(120000).default(115000),
  webhookSecret: z.string().optional(),
});

export type Config = z.infer<typeof ConfigSchema>;

export function loadConfig(): Config {
  const result = ConfigSchema.safeParse({
    clientId: process.env.BLING_CLIENT_ID,
    clientSecret: process.env.BLING_CLIENT_SECRET,
    encryptionKey: process.env.BLING_TOKEN_ENCRYPTION_KEY,
    transport: process.env.BLING_MCP_TRANSPORT,
    port: process.env.PORT,
    oauthCallbackPort: process.env.BLING_OAUTH_CALLBACK_PORT,
    apiBaseUrl: process.env.BLING_API_BASE_URL,
    logLevel: process.env.LOG_LEVEL,
    dailyRequestBudget: process.env.BLING_DAILY_REQUEST_BUDGET,
    webhookSecret: process.env.BLING_WEBHOOK_SECRET,
  });

  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    console.error(`Configuration error:\n${issues}`);
    process.exit(1);
  }

  return result.data;
}
