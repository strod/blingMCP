/**
 * Loads and dereferences the Bling OpenAPI 3.0 spec.
 * All $ref pointers are resolved inline, producing a self-contained spec object.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import $RefParser from '@apidevtools/json-schema-ref-parser';
import type {
  OpenApiSpec,
  OperationObject,
  ParameterObject,
  ResolvedEndpoint,
  ResolvedParam,
} from './types.js';

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;

/**
 * Loads the OpenAPI spec from disk and dereferences all $ref pointers.
 */
export async function loadAndDereferenceSpec(specPath: string): Promise<OpenApiSpec> {
  const absolutePath = resolve(specPath);
  const raw = JSON.parse(readFileSync(absolutePath, 'utf-8'));
  const dereferenced = await $RefParser.dereference(raw) as unknown as OpenApiSpec;
  return dereferenced;
}

/**
 * Extracts all endpoints from the dereferenced spec as flat ResolvedEndpoint objects.
 */
export function extractEndpoints(spec: OpenApiSpec): ResolvedEndpoint[] {
  const endpoints: ResolvedEndpoint[] = [];

  for (const [path, pathItem] of Object.entries(spec.paths)) {
    if (path === '/') continue; // Skip root path (empty)

    for (const method of HTTP_METHODS) {
      const operation = pathItem[method] as OperationObject | undefined;
      if (!operation) continue;

      const pathParams: ResolvedParam[] = [];
      const queryParams: ResolvedParam[] = [];

      // Extract path placeholders to validate path params
      const pathPlaceholders = new Set(
        (path.match(/\{(\w+)\}/g) ?? []).map((p) => p.slice(1, -1)),
      );

      if (operation.parameters) {
        for (const param of operation.parameters) {
          const resolved = param as ParameterObject;
          if (!resolved.name || !resolved.in) continue;

          const paramDef: ResolvedParam = {
            name: resolved.name,
            type: mapSchemaType(resolved.schema?.type),
            required: resolved.required ?? false,
            description: resolved.description ?? '',
          };

          if (resolved.in === 'path') {
            // Only include path params that actually appear in the path template
            // (the Bling spec has some incorrectly declared path params)
            if (!pathPlaceholders.has(resolved.name)) continue;
            paramDef.required = true; // path params are always required
            pathParams.push(paramDef);
          } else if (resolved.in === 'query') {
            queryParams.push(paramDef);
          }
        }
      }

      // Ensure all path placeholders have a corresponding path param entry.
      // Some endpoints in the Bling spec are missing parameter declarations.
      const declaredPathParamNames = new Set(pathParams.map((p) => p.name));
      for (const placeholder of pathPlaceholders) {
        if (!declaredPathParamNames.has(placeholder)) {
          pathParams.push({
            name: placeholder,
            type: 'integer',
            required: true,
            description: `ID param inferred from path template`,
          });
        }
      }

      const hasBody = Boolean(
        operation.requestBody &&
          'content' in operation.requestBody &&
          operation.requestBody.content,
      );

      endpoints.push({
        path,
        method: method.toUpperCase() as ResolvedEndpoint['method'],
        summary: operation.summary ?? '',
        tags: operation.tags ?? [],
        xApiResource: operation['x-api-resource'] ?? null,
        xApiAction: operation['x-api-action'] ?? null,
        pathParams,
        queryParams,
        hasBody,
      });
    }
  }

  return endpoints;
}

function mapSchemaType(
  type: string | undefined,
): ResolvedParam['type'] {
  switch (type) {
    case 'integer':
      return 'integer';
    case 'number':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'array':
      return 'array';
    default:
      return 'string';
  }
}
