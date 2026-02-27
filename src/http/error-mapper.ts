/** Bling API v3 returns fields as { code, msg, element, namespace } */
interface BlingFieldError {
  code?: number;
  msg?: string;
  element?: string;
  namespace?: string;
  // Legacy/alternative format
  name?: string;
  message?: string;
}

export interface BlingErrorBody {
  error: {
    type: string;
    message: string;
    description?: string;
    fields?: BlingFieldError[];
    limit?: number;
    period?: string;
  };
}

export interface McpErrorContent {
  isError: true;
  content: Array<{ type: 'text'; text: string }>;
}

const ERROR_HINTS: Record<string, string> = {
  VALIDATION_ERROR: 'Check the field values and types in your request body.',
  MISSING_REQUIRED_FIELD_ERROR: 'Include all required fields. Check the API docs for required parameters.',
  UNKNOWN_ERROR: 'The operation could not be completed. Retry or check the request.',
  invalid_token: 'Access token is invalid or expired. Use bling_auth with action "authorize" to re-authenticate.',
  invalid_request: 'Malformed request. Check the Authorization header format.',
  insufficient_scope: 'The OAuth app needs additional scope permissions for this resource.',
  RESOURCE_NOT_FOUND: 'The requested resource was not found. Verify the ID exists in Bling.',
  TOO_MANY_REQUESTS: 'Rate limit exceeded. The server will retry automatically.',
  SERVER_ERROR: 'Bling internal server error. Try again in a few seconds.',
  invalid_client: 'OAuth client credentials are invalid. Check BLING_CLIENT_ID and BLING_CLIENT_SECRET.',
  invalid_grant: 'Authorization code expired or already used. Re-start the authorization flow.',
  UNAUTHORIZED_ERROR: 'User or company is unauthorized. Check account status in Bling.',
};

export class ErrorMapper {
  /**
   * Maps a Bling API error response to MCP error content.
   */
  toMcpError(statusCode: number, body: BlingErrorBody | unknown): McpErrorContent {
    const errorBody = this.extractErrorBody(body);

    if (!errorBody) {
      return this.formatMcpError(
        statusCode,
        'UNKNOWN',
        'Unknown error',
        'The API returned an unexpected error format.',
        null,
      );
    }

    const { type, message, description, fields } = errorBody.error;
    return this.formatMcpError(statusCode, type, message, description ?? null, fields ?? null);
  }

  /**
   * Maps an HTTP error (no body / network error) to MCP error content.
   */
  toMcpNetworkError(message: string): McpErrorContent {
    return {
      isError: true,
      content: [
        {
          type: 'text',
          text: `Network error: ${message}\nHint: Check network connectivity and Bling API availability.`,
        },
      ],
    };
  }

  private formatMcpError(
    statusCode: number,
    type: string,
    message: string,
    description: string | null,
    fields: BlingFieldError[] | null,
  ): McpErrorContent {
    const hint = ERROR_HINTS[type] ?? 'Check the Bling API documentation for this error type.';

    let text = `Bling API Error [${statusCode}] ${type}\n`;
    text += `Message: ${message}\n`;
    if (description) {
      text += `Detail: ${description}\n`;
    }
    if (fields && fields.length > 0) {
      text += `Fields:\n`;
      for (const field of fields) {
        // Bling API v3 format: { code, msg, element, namespace }
        // Legacy/alternative format: { name, message }
        const fieldName = field.element ?? field.name ?? 'unknown';
        const fieldMsg = field.msg ?? field.message ?? 'unknown';
        text += `  - ${fieldName}: ${fieldMsg}\n`;
      }
    }
    text += `Hint: ${hint}`;

    return {
      isError: true,
      content: [{ type: 'text', text }],
    };
  }

  private extractErrorBody(body: unknown): BlingErrorBody | null {
    if (
      body &&
      typeof body === 'object' &&
      'error' in body &&
      body.error &&
      typeof body.error === 'object' &&
      'type' in body.error &&
      'message' in body.error
    ) {
      return body as BlingErrorBody;
    }
    return null;
  }
}

/**
 * Custom error class for Bling API errors that carries structured data.
 */
export class BlingApiError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly errorType: string,
    public readonly errorMessage: string,
    public readonly errorDescription: string | null,
    public readonly errorBody: BlingErrorBody | null,
  ) {
    super(`Bling API [${statusCode}] ${errorType}: ${errorMessage}`);
    this.name = 'BlingApiError';
  }

  static fromResponse(statusCode: number, body: unknown): BlingApiError {
    if (
      body &&
      typeof body === 'object' &&
      'error' in body &&
      body.error &&
      typeof body.error === 'object' &&
      'type' in body.error &&
      'message' in body.error
    ) {
      const errorBody = body as BlingErrorBody;
      return new BlingApiError(
        statusCode,
        errorBody.error.type,
        errorBody.error.message,
        errorBody.error.description ?? null,
        errorBody,
      );
    }
    return new BlingApiError(
      statusCode,
      'UNKNOWN',
      'Unknown error',
      JSON.stringify(body),
      null,
    );
  }
}
