// Assembly only (tech plan 2.1): wires HTTP contract & MCP tool extension points and publishes OpenAPI 3.1 JSON (SF-5 T016, D-15, R-entry-001).
import { coreServices, createBackendPlugin } from '@fasrun/backend-plugin-api';
import {
  httpContractExtensionPoint,
  mcpToolExtensionPoint,
  searchProviderExtensionPoint,
} from '@fasrun/plugin-entry-node';
import { createHttpContractRegistry, createMcpToolRegistry } from '../application/contract-registry.js';
import { ALL_RESOURCE_HTTP_CONTRACTS } from '../application/m1-contracts.js';
import { generateOpenApi31Document } from '../application/openapi-generator.js';
import { createSearchProviderRegistry } from '../application/search-service.js';
import { getStatus } from '../application/status.js';

export const entryPlugin = createBackendPlugin({
  pluginId: 'entry',
  register(env) {
    const httpContracts = createHttpContractRegistry();
    const mcpTools = createMcpToolRegistry();
    const searchProviders = createSearchProviderRegistry();

    // Seed baseline M1 + M2 + M3 resource contracts so OpenAPI 3.1 aggregation is always complete; additional plugins can register more.
    for (const contract of ALL_RESOURCE_HTTP_CONTRACTS) {
      httpContracts.registerHttpContract(contract);
    }

    env.registerExtensionPoint(httpContractExtensionPoint, httpContracts);
    env.registerExtensionPoint(mcpToolExtensionPoint, mcpTools);
    env.registerExtensionPoint(searchProviderExtensionPoint, searchProviders);

    env.registerInit({
      deps: { logger: coreServices.logger, router: coreServices.httpRouter },
      init({ logger, router }) {
        // Validate every registered contract and MCP tool declares permission & risk before serving traffic.
        httpContracts.assertAllContractsValid();
        mcpTools.assertAllToolsValid();

        router.use((app) => {
          app.get('/status', (_request, reply) => reply.send(getStatus()));
          app.get('/openapi.json', (_request, reply) =>
            reply.send(generateOpenApi31Document(httpContracts.listHttpContracts())),
          );
          return Promise.resolve();
        });

        logger.info('entry plugin initialised', {
          httpContracts: httpContracts.listHttpContracts().length,
          mcpTools: mcpTools.listMcpTools({ includeAdmin: true }).length,
        });
      },
    });
  },
});
