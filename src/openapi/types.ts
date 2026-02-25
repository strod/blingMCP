/**
 * Typed interfaces for the dereferenced OpenAPI 3.0 spec.
 * Used by the build-time code generator (scripts/generate-tools.ts).
 */

export interface OpenApiSpec {
  openapi: string;
  info: { title: string; version: string };
  paths: Record<string, PathItem>;
  components?: {
    schemas?: Record<string, SchemaObject>;
    parameters?: Record<string, ParameterObject>;
  };
}

export type PathItem = Record<string, OperationObject>;

export interface OperationObject {
  tags?: string[];
  summary?: string;
  description?: string;
  operationId?: string;
  parameters?: (ParameterObject | ReferenceObject)[];
  requestBody?: RequestBodyObject | ReferenceObject;
  responses?: Record<string, ResponseObject>;
  'x-api-resource'?: string;
  'x-api-action'?: string;
}

export interface ParameterObject {
  name: string;
  in: 'query' | 'path' | 'header' | 'cookie';
  description?: string;
  required?: boolean;
  schema?: SchemaObject;
}

export interface ReferenceObject {
  $ref: string;
}

export interface RequestBodyObject {
  required?: boolean;
  content?: Record<string, { schema?: SchemaObject }>;
}

export interface ResponseObject {
  description?: string;
  content?: Record<string, { schema?: SchemaObject }>;
}

export interface SchemaObject {
  type?: string;
  format?: string;
  items?: SchemaObject;
  properties?: Record<string, SchemaObject>;
  required?: string[];
  allOf?: SchemaObject[];
  oneOf?: SchemaObject[];
  anyOf?: SchemaObject[];
  enum?: unknown[];
  example?: unknown;
  description?: string;
  $ref?: string;
}

/**
 * A fully-resolved endpoint extracted from the OpenAPI spec.
 */
export interface ResolvedEndpoint {
  path: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  summary: string;
  tags: string[];
  xApiResource: string | null;
  xApiAction: string | null;
  pathParams: ResolvedParam[];
  queryParams: ResolvedParam[];
  hasBody: boolean;
}

export interface ResolvedParam {
  name: string;
  type: 'string' | 'integer' | 'number' | 'boolean' | 'array';
  required: boolean;
  description: string;
}
