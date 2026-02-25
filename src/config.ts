import { z } from 'zod';

const ConfigSchema = z.object({
  authMode: z.enum(['oauth', 'external']).default('oauth'),
  // OAuth mode fields (required when authMode=oauth)
  clientId: z.string().optional(),
  clientSecret: z.string().optional(),
  encryptionKey: z.string().optional(),
  oauthCallbackPort: z.coerce.number().int().min(1).default(9876),
  // External mode fields
  accessTokenEnvVar: z.string().default('BLING_ACCESS_TOKEN'),
  // Shared fields
  transport: z.enum(['stdio', 'http']).default('stdio'),
  port: z.coerce.number().int().min(1).default(3000),
  apiBaseUrl: z.string().url().default('https://api.bling.com.br/Api/v3'),
  logLevel: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  dailyRequestBudget: z.coerce.number().int().min(1).max(120000).default(115000),
  webhookSecret: z.string().optional(),
}).superRefine((data, ctx) => {
  if (data.authMode === 'oauth') {
    if (!data.clientId) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'BLING_CLIENT_ID is required when authMode=oauth', path: ['clientId'] });
    }
    if (!data.clientSecret) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'BLING_CLIENT_SECRET is required when authMode=oauth', path: ['clientSecret'] });
    }
    if (!data.encryptionKey || data.encryptionKey.length < 32) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'BLING_TOKEN_ENCRYPTION_KEY must be at least 32 characters when authMode=oauth', path: ['encryptionKey'] });
    }
  }
});

export type Config = z.infer<typeof ConfigSchema>;

export function loadConfig(): Config {
  const result = ConfigSchema.safeParse({
    authMode: process.env.BLING_AUTH_MODE,
    clientId: process.env.BLING_CLIENT_ID,
    clientSecret: process.env.BLING_CLIENT_SECRET,
    encryptionKey: process.env.BLING_TOKEN_ENCRYPTION_KEY,
    oauthCallbackPort: process.env.BLING_OAUTH_CALLBACK_PORT,
    accessTokenEnvVar: process.env.BLING_ACCESS_TOKEN_ENV_VAR,
    transport: process.env.BLING_MCP_TRANSPORT,
    port: process.env.PORT,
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
