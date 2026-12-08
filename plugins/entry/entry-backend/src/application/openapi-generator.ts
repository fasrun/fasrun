// OpenAPI 3.1.0 JSON aggregator built directly from Zod HTTP contract declarations (SF-5 T016, D-15, R-entry-001, TC-ENTRY-002).
import { PROBLEM_JSON_CONTENT_TYPE } from '@fasrun/contracts-core';
import type { HttpContractDefinition, OpenApi31Document } from '@fasrun/plugin-entry-common';
import { z } from 'zod';

function toOpenApiPath(fastifyPath: string): { readonly openApiPath: string; readonly pathParams: readonly string[] } {
  const pathParams: string[] = [];
  const openApiPath = fastifyPath.replace(/:([a-zA-Z0-9_]+)/g, (_match, paramName: string) => {
    pathParams.push(paramName);
    return `{${paramName}}`;
  });
  return { openApiPath, pathParams };
}

function zodToJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const raw = z.toJSONSchema(schema, { unrepresentable: 'any' }) as Record<string, unknown>;
  const rest = { ...raw };
  delete rest['$schema'];
  return rest;
}

const PROBLEM_DETAILS_SCHEMA: Record<string, unknown> = {
  type: 'object',
  required: ['type', 'title', 'status', 'detail', 'code', 'requestId'],
  properties: {
    type: { type: 'string' },
    title: { type: 'string' },
    status: { type: 'integer' },
    detail: { type: 'string' },
    code: { type: 'string' },
    requestId: { type: 'string' },
    instance: { type: 'string' },
  },
};

export function generateOpenApi31Document(
  contracts: readonly HttpContractDefinition[],
  options: { readonly title?: string; readonly version?: string; readonly description?: string } = {},
): OpenApi31Document {
  const paths: Record<string, Record<string, unknown>> = {};

  for (const contract of contracts) {
    const { openApiPath, pathParams } = toOpenApiPath(contract.path);
    const pathItem = (paths[openApiPath] ??= {});
    const methodKey = contract.method.toLowerCase();

    const parameters: Array<Record<string, unknown>> = [];
    for (const param of pathParams) {
      parameters.push({
        name: param,
        in: 'path',
        required: true,
        schema: { type: 'string' },
      });
    }

    if (contract.querySchema) {
      const qJson = zodToJsonSchema(contract.querySchema);
      const properties = (qJson['properties'] ?? {}) as Record<string, unknown>;
      const required = new Set(Array.isArray(qJson['required']) ? (qJson['required'] as string[]) : []);
      for (const [name, propSchema] of Object.entries(properties)) {
        parameters.push({
          name,
          in: 'query',
          required: required.has(name),
          schema: propSchema,
        });
      }
    }

    if (contract.supportsIdempotency) {
      parameters.push({
        name: 'Idempotency-Key',
        in: 'header',
        required: false,
        description: 'Client-provided idempotency key for safe retries.',
        schema: { type: 'string' },
      });
    }

    if (contract.supportsEtag) {
      parameters.push({
        name: 'If-Match',
        in: 'header',
        required: false,
        description: 'Weak or strong ETag precondition for optimistic concurrency control.',
        schema: { type: 'string' },
      });
    }

    const successCode = String(contract.successStatus ?? (contract.method === 'POST' ? 201 : 200));
    const responses: Record<string, unknown> = {
      [successCode]: {
        description: 'Success',
        content: {
          'application/json': {
            schema: zodToJsonSchema(contract.responseSchema),
          },
        },
      },
      '401': {
        description: 'Unauthorized (RFC 9457)',
        content: { [PROBLEM_JSON_CONTENT_TYPE]: { schema: { $ref: '#/components/schemas/ProblemDetails' } } },
      },
      '403': {
        description: 'Forbidden or cross-organization access denied (RFC 9457)',
        content: { [PROBLEM_JSON_CONTENT_TYPE]: { schema: { $ref: '#/components/schemas/ProblemDetails' } } },
      },
    };

    if (contract.supportsIdempotency) {
      responses['409'] = {
        description: 'Idempotency-Key payload conflict (RFC 9457)',
        content: { [PROBLEM_JSON_CONTENT_TYPE]: { schema: { $ref: '#/components/schemas/ProblemDetails' } } },
      };
    }

    if (contract.supportsEtag) {
      responses['412'] = {
        description: 'Precondition Failed — stale ETag / If-Match mismatch (RFC 9457)',
        content: { [PROBLEM_JSON_CONTENT_TYPE]: { schema: { $ref: '#/components/schemas/ProblemDetails' } } },
      };
    }

    const operation: Record<string, unknown> = {
      operationId: contract.id,
      tags: [contract.plugin],
      summary: contract.summary,
      ...(contract.description ? { description: contract.description } : {}),
      ...(parameters.length > 0 ? { parameters } : {}),
      ...(contract.requestSchema
        ? {
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: zodToJsonSchema(contract.requestSchema),
                },
              },
            },
          }
        : {}),
      responses,
      security: contract.permission === 'public' ? [] : [{ bearerAuth: [] }],
      'x-fasrun-permission': contract.permission,
      'x-fasrun-risk': contract.risk,
    };

    pathItem[methodKey] = operation;
  }

  return {
    openapi: '3.1.0',
    info: {
      title: options.title ?? 'Fasrun Control Plane API',
      version: options.version ?? '1.0.0',
      description: options.description ?? 'Unified resourceful HTTP API aggregated from Fasrun M1 domain plugins.',
    },
    paths,
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
      schemas: {
        ProblemDetails: PROBLEM_DETAILS_SCHEMA,
      },
    },
  };
}
