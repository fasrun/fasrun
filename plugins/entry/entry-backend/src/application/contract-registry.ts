// Strict registries for HTTP resource contracts and MCP tool definitions with mandatory permission & risk validation (SF-5 T016, D-15, R-entry-001, R-entry-002).
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  normalizeRiskAttributes,
  RiskAttributesSchema,
  type HttpContractDefinition,
  type McpToolDefinition,
  type McpToolGroup,
  type McpToolRegistration,
} from '@fasrun/plugin-entry-common';
import type { HttpContractExtensionPoint, McpToolExtensionPoint } from '@fasrun/plugin-entry-node';

const MCP_TOOL_NAME_RE = /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/;

export interface HttpContractRegistry extends HttpContractExtensionPoint {
  getHttpContract(method: string, path: string): HttpContractDefinition | undefined;
  assertAllContractsValid(): void;
}

export interface McpToolRegistry extends McpToolExtensionPoint {
  getMcpTool(name: string): McpToolDefinition | undefined;
  assertAllToolsValid(): void;
}

function validateHttpContract(contract: HttpContractDefinition): void {
  const expectedPrefix = `/api/${contract.plugin}/v1/`;
  if (!contract.path.startsWith(expectedPrefix)) {
    throw new FasrunError(
      ErrorCodes.VALIDATION_FAILED,
      `HTTP contract "${contract.id}" path "${contract.path}" must start with "${expectedPrefix}"`,
      { contractId: contract.id, path: contract.path },
    );
  }
  if (!contract.permission || contract.permission.trim().length === 0) {
    throw new FasrunError(
      ErrorCodes.ROUTE_PERMISSION_MISSING,
      `HTTP contract ${contract.method} ${contract.path} (${contract.id}) must declare a non-empty permission`,
      { contractId: contract.id, method: contract.method, path: contract.path },
    );
  }
  const riskParsed = RiskAttributesSchema.safeParse(contract.risk);
  if (!riskParsed.success) {
    throw new FasrunError(
      ErrorCodes.ROUTE_PERMISSION_MISSING,
      `HTTP contract ${contract.method} ${contract.path} (${contract.id}) must declare complete risk attributes`,
      { contractId: contract.id },
    );
  }
}

function validateAndNormalizeMcpTool(tool: McpToolRegistration): McpToolDefinition {
  if (!MCP_TOOL_NAME_RE.test(tool.name)) {
    throw new FasrunError(
      ErrorCodes.VALIDATION_FAILED,
      `MCP tool "${tool.name}" must follow "<plugin>.<verb>_<noun>" naming convention`,
      { toolName: tool.name },
    );
  }
  if (!tool.permission || tool.permission.trim().length === 0 || tool.permission === 'public') {
    throw new FasrunError(
      ErrorCodes.ROUTE_PERMISSION_MISSING,
      `MCP tool "${tool.name}" must declare a non-empty, non-public permission`,
      { toolName: tool.name },
    );
  }
  try {
    const normalizedRisk = normalizeRiskAttributes(tool.risk);
    return {
      ...tool,
      risk: normalizedRisk,
    };
  } catch {
    throw new FasrunError(
      ErrorCodes.ROUTE_PERMISSION_MISSING,
      `MCP tool "${tool.name}" declared invalid risk attributes`,
      { toolName: tool.name },
    );
  }
}

export function createHttpContractRegistry(): HttpContractRegistry {
  const byKey = new Map<string, HttpContractDefinition>();

  const makeKey = (method: string, path: string) => `${method.toUpperCase()} ${path}`;

  return {
    registerHttpContract(contract) {
      validateHttpContract(contract);
      const key = makeKey(contract.method, contract.path);
      if (byKey.has(key)) {
        throw new FasrunError(ErrorCodes.FEATURE_CONFLICT, `Duplicate HTTP contract registered for ${key}`, {
          contractId: contract.id,
        });
      }
      byKey.set(key, contract);
    },

    getHttpContract(method, path) {
      return byKey.get(makeKey(method, path));
    },

    listHttpContracts() {
      return [...byKey.values()].sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
    },

    assertAllContractsValid() {
      for (const contract of byKey.values()) {
        validateHttpContract(contract);
      }
    },
  };
}

export function createMcpToolRegistry(): McpToolRegistry {
  const byName = new Map<string, McpToolDefinition>();

  return {
    registerMcpTool(tool) {
      const normalized = validateAndNormalizeMcpTool(tool);
      if (byName.has(normalized.name)) {
        throw new FasrunError(ErrorCodes.FEATURE_CONFLICT, `Duplicate MCP tool "${normalized.name}"`, {
          toolName: normalized.name,
        });
      }
      byName.set(normalized.name, normalized);
    },

    getMcpTool(name) {
      return byName.get(name);
    },

    listMcpTools(options: { readonly group?: McpToolGroup; readonly includeAdmin?: boolean } = {}) {
      const all = [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
      if (options.group) {
        return all.filter((t) => t.group === options.group);
      }
      if (options.includeAdmin) {
        return all;
      }
      // Default endpoint NEVER exposes `admin` group tools (R-entry-002.S1, R-entry-007.S1).
      return all.filter((t) => t.group !== 'admin');
    },

    assertAllToolsValid() {
      for (const tool of byName.values()) {
        validateAndNormalizeMcpTool(tool);
      }
    },
  };
}
