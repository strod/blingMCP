import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { BlingClient } from '../http/bling-client.js';
import {
  TOOL_REGISTRY,
  type ActionDefinition,
  type ToolDefinition,
} from './generated/tool-definitions.js';
import { fetchAllPages } from './pagination.js';

/**
 * Generic tool dispatcher.
 * Maps MCP tool calls (toolName + args) into HTTP requests via the BlingClient.
 */
export class ToolDispatcher {
  constructor(private readonly client: BlingClient) {}

  /**
   * Dispatches a tool call to the Bling API.
   *
   * 1. Look up ActionDefinition from generated registry
   * 2. Build URL path (substitute {param} placeholders)
   * 3. Separate path params, query params, body
   * 4. If autoPage=true, fetch all pages sequentially
   * 5. Execute via BlingClient
   * 6. Return JSON as MCP text content
   */
  async dispatch(
    toolName: string,
    args: Record<string, unknown>,
  ): Promise<CallToolResult> {
    try {
      // 1. Look up tool and action
      const toolDef = TOOL_REGISTRY[toolName];
      if (!toolDef) {
        return this.errorResult(`Unknown tool: ${toolName}`);
      }

      const actionKey = args['action'] as string | undefined;
      if (!actionKey) {
        return this.errorResult(
          `Missing required "action" parameter. Available actions: ${Object.keys(toolDef.actions).join(', ')}`,
        );
      }

      const actionDef = toolDef.actions[actionKey];
      if (!actionDef) {
        return this.errorResult(
          `Unknown action "${actionKey}" for tool ${toolName}. Available: ${Object.keys(toolDef.actions).join(', ')}`,
        );
      }

      // 2. Build URL from path template
      const url = this.buildUrl(actionDef, args);

      // 3. Separate query params
      const queryParams = this.extractQueryParams(actionDef, args);

      // 4. Extract body
      const body = actionDef.hasBody ? (args['body'] ?? undefined) : undefined;

      // 5. Auto-pagination or single request
      const autoPage = Boolean(args['autoPage']);

      let responseData: unknown;

      if (autoPage && actionDef.paginates) {
        const result = await fetchAllPages(this.client, {
          method: actionDef.method,
          url,
          params: queryParams,
          data: body,
        });
        responseData = {
          data: result.data,
          _pagination: {
            totalPages: result.totalPages,
            totalItems: result.totalItems,
            autoPage: true,
          },
        };
      } else {
        responseData = await this.client.request({
          method: actionDef.method,
          url,
          params: Object.keys(queryParams).length > 0 ? queryParams : undefined,
          data: body,
        });
      }

      // 6. Return JSON as MCP text content
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(responseData, null, 2),
          },
        ],
      };
    } catch (error) {
      return this.client.mapError(error) as CallToolResult;
    }
  }

  /**
   * Builds the URL by substituting path parameters into the template.
   */
  private buildUrl(
    actionDef: ActionDefinition,
    args: Record<string, unknown>,
  ): string {
    let url = actionDef.pathTemplate;

    for (const param of actionDef.pathParams) {
      const value = args[param];
      if (value === undefined || value === null) {
        throw new MissingPathParamError(param, actionDef.pathTemplate);
      }
      url = url.replace(`{${param}}`, encodeURIComponent(String(value)));
    }

    return url;
  }

  /**
   * Extracts query parameters from args based on the action's queryParam definitions.
   */
  private extractQueryParams(
    actionDef: ActionDefinition,
    args: Record<string, unknown>,
  ): Record<string, unknown> {
    const params: Record<string, unknown> = {};

    for (const qp of actionDef.queryParams) {
      const value = args[qp.name];
      if (value !== undefined && value !== null) {
        params[qp.name] = value;
      }
    }

    return params;
  }

  private errorResult(message: string): CallToolResult {
    return {
      isError: true,
      content: [{ type: 'text', text: message }],
    };
  }
}

export class MissingPathParamError extends Error {
  constructor(
    public readonly paramName: string,
    public readonly pathTemplate: string,
  ) {
    super(
      `Missing required path parameter "${paramName}" for ${pathTemplate}`,
    );
    this.name = 'MissingPathParamError';
  }
}
