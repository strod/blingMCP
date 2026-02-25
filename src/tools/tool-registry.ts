import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { OAuthManager } from '../auth/oauth-manager.js';
import type { BlingClient } from '../http/bling-client.js';
import { ToolDispatcher } from './dispatcher.js';
import {
  TOOL_REGISTRY,
  type ToolDefinition,
  type ActionDefinition,
} from './generated/tool-definitions.js';

/**
 * Registers all Bling domain tools (18) plus the bling_auth meta-tool
 * with the MCP server.
 *
 * When oauthManager is null (external auth mode), bling_auth only
 * exposes a "status" action showing rate limit usage.
 */
export function registerAllTools(
  server: McpServer,
  client: BlingClient,
  oauthManager: OAuthManager | null,
): void {
  const dispatcher = new ToolDispatcher(client);

  // Register all 18 auto-generated domain tools
  for (const toolDef of Object.values(TOOL_REGISTRY)) {
    registerDomainTool(server, toolDef, dispatcher);
  }

  // Register the auth tool (full OAuth flow or status-only)
  if (oauthManager) {
    registerAuthTool(server, oauthManager, client);
  } else {
    registerExternalAuthTool(server, client);
  }
}

// ─── Domain tool registration ────────────────────────────────────────

function registerDomainTool(
  server: McpServer,
  toolDef: ToolDefinition,
  dispatcher: ToolDispatcher,
): void {
  const inputShape = buildZodShape(toolDef);
  const description = buildToolDescription(toolDef);

  server.tool(toolDef.name, description, inputShape, async (args) => {
    return dispatcher.dispatch(toolDef.name, args as Record<string, unknown>);
  });
}

/**
 * Builds a Zod raw shape for the tool's input schema.
 * The shape includes:
 * - `action` enum of all available actions
 * - All path params across all actions (optional in schema, validated by dispatcher)
 * - All query params across all actions (optional)
 * - `body` for create/update actions
 * - `autoPage` for paginated actions
 */
function buildZodShape(toolDef: ToolDefinition): Record<string, z.ZodTypeAny> {
  const actionKeys = Object.keys(toolDef.actions);
  if (actionKeys.length === 0) return {};

  const shape: Record<string, z.ZodTypeAny> = {
    action: z.enum(actionKeys as [string, ...string[]]).describe(
      'The action to perform. ' + actionKeys.join(', '),
    ),
  };

  // Collect all unique path params across all actions
  const pathParamsSeen = new Set<string>();
  // Collect all unique query params with their types
  const queryParamsMap = new Map<string, { type: string; description: string }>();
  let hasBodyAction = false;
  let hasPaginatedAction = false;

  for (const actionDef of Object.values(toolDef.actions)) {
    for (const pp of actionDef.pathParams) {
      pathParamsSeen.add(pp);
    }
    for (const qp of actionDef.queryParams) {
      if (!queryParamsMap.has(qp.name)) {
        queryParamsMap.set(qp.name, { type: qp.type, description: qp.description });
      }
    }
    if (actionDef.hasBody) hasBodyAction = true;
    if (actionDef.paginates) hasPaginatedAction = true;
  }

  // Add path params (all optional in schema — dispatcher validates per-action)
  for (const paramName of pathParamsSeen) {
    shape[paramName] = z.union([z.number(), z.string()])
      .optional()
      .describe(`Path parameter — required for actions that use it`);
  }

  // Add query params (all optional)
  for (const [name, info] of queryParamsMap) {
    shape[name] = zodTypeForParam(info.type)
      .optional()
      .describe(info.description);
  }

  // Add body param if any action needs it
  if (hasBodyAction) {
    shape['body'] = z.record(z.unknown())
      .optional()
      .describe('Request body for create/update actions (JSON object)');
  }

  // Add autoPage if any action supports pagination
  if (hasPaginatedAction) {
    shape['autoPage'] = z.boolean()
      .optional()
      .describe('If true, automatically fetches all pages for paginated list actions');
  }

  return shape;
}

function zodTypeForParam(type: string): z.ZodTypeAny {
  switch (type) {
    case 'integer':
    case 'number':
      return z.number();
    case 'boolean':
      return z.boolean();
    case 'array':
      return z.array(z.unknown());
    default:
      return z.string();
  }
}

/**
 * Builds a rich tool description that includes the action catalog.
 * This helps the LLM understand what actions are available and what they do.
 */
function buildToolDescription(toolDef: ToolDefinition): string {
  const lines: string[] = [toolDef.description, '', 'Available actions:'];

  for (const [actionKey, actionDef] of Object.entries(toolDef.actions)) {
    const params = describeActionParams(actionDef);
    lines.push(`  - ${actionKey}: ${actionDef.summary}${params}`);
  }

  return lines.join('\n');
}

function describeActionParams(actionDef: ActionDefinition): string {
  const parts: string[] = [];

  if (actionDef.pathParams.length > 0) {
    parts.push(`requires: ${actionDef.pathParams.join(', ')}`);
  }
  if (actionDef.hasBody) {
    parts.push('accepts body');
  }
  if (actionDef.paginates) {
    parts.push('supports autoPage');
  }

  return parts.length > 0 ? ` (${parts.join('; ')})` : '';
}

// ─── Auth tool ───────────────────────────────────────────────────────

function registerAuthTool(
  server: McpServer,
  oauthManager: OAuthManager,
  client: BlingClient,
): void {
  const authShape = {
    action: z.enum(['authorize', 'status', 'revoke']).describe(
      'authorize: start OAuth flow, status: check auth status, revoke: revoke tokens',
    ),
  };

  server.tool(
    'bling_auth',
    'Manage Bling API authentication. Use "authorize" to start the OAuth flow, "status" to check if authenticated, or "revoke" to revoke tokens.',
    authShape,
    async (args) => {
      switch (args.action) {
        case 'authorize': {
          const { url, state } = await oauthManager.startAuthFlow();

          // Start the callback server in the background to capture the OAuth redirect
          oauthManager.waitForAuthorizationAndExchange(state).then(() => {
            console.error('[bling-mcp] OAuth authorization successful — tokens stored.');
          }).catch((err) => {
            console.error('[bling-mcp] OAuth authorization failed:', err instanceof Error ? err.message : err);
          });

          return {
            content: [
              {
                type: 'text',
                text: [
                  'OAuth authorization required.',
                  `Please open this URL in your browser:\n${url}`,
                  '',
                  `Callback server listening on ${oauthManager.callbackUrl}`,
                  'After authorizing in the browser, use bling_auth { action: "status" } to confirm.',
                ].join('\n'),
              },
            ],
          };
        }

        case 'status': {
          const authenticated = await oauthManager.isAuthenticated();
          const usage = client.getRateLimitUsage();
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(
                  {
                    authenticated,
                    rateLimitUsage: usage,
                  },
                  null,
                  2,
                ),
              },
            ],
          };
        }

        case 'revoke': {
          await oauthManager.revokeTokens();
          return {
            content: [
              {
                type: 'text',
                text: 'Tokens revoked successfully. You will need to re-authorize.',
              },
            ],
          };
        }

        default:
          return {
            isError: true,
            content: [
              {
                type: 'text',
                text: `Unknown auth action: ${args.action}. Available: authorize, status, revoke`,
              },
            ],
          };
      }
    },
  );
}

// ─── External auth tool (status-only) ────────────────────────────────

function registerExternalAuthTool(
  server: McpServer,
  client: BlingClient,
): void {
  const authShape = {
    action: z.enum(['status']).describe(
      'status: check rate limit usage (auth managed externally)',
    ),
  };

  server.tool(
    'bling_auth',
    'Check Bling API status. Authentication is managed externally via environment variable — no OAuth flow needed.',
    authShape,
    async () => {
      const usage = client.getRateLimitUsage();
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                authMode: 'external',
                authenticated: true,
                rateLimitUsage: usage,
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );
}
