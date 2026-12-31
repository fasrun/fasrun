// Standalone third-party plugin project templates for `npx @fasrun/create-plugin` (SF-9 T002, D-2, R-platform-024.S1).
// Deterministic output verified against an independent version-controlled fixture in TC-PLATFORM-057.
import { PLUGIN_ALLOWED_SLOTS, PLUGIN_PUBLIC_TOKEN_PREFIX } from '@fasrun/frontend-plugin-api';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RenderedFile } from './index.js';

export const STANDALONE_RUNTIME_MODES = ['wasm_sandbox', 'container', 'in_process'] as const;
export type StandaloneRuntimeMode = (typeof STANDALONE_RUNTIME_MODES)[number];

export const STANDALONE_PLUGIN_ROLES = ['backend-module', 'web-module', 'backend', 'web'] as const;
export type StandalonePluginRole = (typeof STANDALONE_PLUGIN_ROLES)[number];

export interface StandalonePluginOptions {
  readonly name: string;
  readonly publisher: string;
  readonly runtimeMode: StandaloneRuntimeMode;
  readonly role: StandalonePluginRole;
  readonly extensionPoint?: string;
  readonly description?: string;
}

const STANDALONE_NAME_RE = /^[a-z][a-z0-9-]{1,62}$/;
const PACKAGE_ROOT = fileURLToPath(new URL('..', import.meta.url));

function defaultExtensionPoint(role: StandalonePluginRole, mode: StandaloneRuntimeMode): string {
  if (role === 'web' || role === 'web-module') return 'entry.workbench_card';
  if (mode === 'container') return 'connect.external_check';
  return 'connect.ticket_system';
}

function defaultMethodName(extensionPoint: string): string {
  if (extensionPoint === 'connect.external_check') return 'evaluateCheck';
  if (extensionPoint === 'entry.workbench_card') return 'renderCard';
  return 'fetchTicket';
}

/**
 * Renders a complete standalone third-party Fasrun plugin project containing manifest, source,
 * contract test, GitHub Actions & GitLab CI templates, DEVELOP.md, AGENTS.md, and Apache-2.0 LICENSE.
 */
export function renderStandalonePlugin(options: StandalonePluginOptions): RenderedFile[] {
  if (!STANDALONE_NAME_RE.test(options.name)) {
    throw new Error(`Invalid plugin name "${options.name}": must match ${STANDALONE_NAME_RE.source}`);
  }
  if (!STANDALONE_RUNTIME_MODES.includes(options.runtimeMode)) {
    throw new Error(`Unsupported runtimeMode "${options.runtimeMode}"`);
  }
  if (!STANDALONE_PLUGIN_ROLES.includes(options.role)) {
    throw new Error(`Unsupported role "${options.role}"`);
  }

  const extensionPoint = options.extensionPoint ?? defaultExtensionPoint(options.role, options.runtimeMode);
  const methodName = defaultMethodName(extensionPoint);
  const pkgName = `@${options.publisher}/${options.name}`;
  const description = options.description ?? `Fasrun third-party ${options.runtimeMode} plugin (${options.name})`;
  const sdkDep =
    options.runtimeMode === 'wasm_sandbox'
      ? { '@fasrun/plugin-sdk-wasm': '^1.0.0' }
      : options.runtimeMode === 'container'
        ? { '@fasrun/plugin-sdk-container': '^1.0.0' }
        : { '@fasrun/backend-plugin-api': '^1.0.0' };

  const web = options.role === 'web' || options.role === 'web-module';
  const manifest = {
    ...(web ? { externalOrigins: [], extensions: [{ kind: 'workbench_card', id: options.name + '.card' }] } : {}),
    name: options.name,
    version: '0.1.0',
    publisher: options.publisher,
    displayName: options.name,
    description,
    packages: [{ name: pkgName, role: options.role }],
    compatibility: { fasrunVersionRange: '>=1.0.0 <2.0.0' },
    runtimeMode: options.runtimeMode,
    capabilities: [
      {
        capabilityId: `${options.name}.primary`,
        extensionPoint,
        contractVersion: '1.0',
        methodMap: { [methodName]: methodName },
      },
    ],
    configSchema: [
      {
        key: 'endpointUrl',
        type: 'string',
        description: 'Target external service endpoint URL',
        required: true,
        defaultValue: 'https://api.example.test',
        scopes: ['organization', 'team', 'project'],
        overridable: true,
      },
    ],
    permissionPoints: [
      {
        code: `${options.name}.use`,
        displayName: `Use ${options.name}`,
        description: `Allow invoking capabilities provided by ${options.name}`,
        suggestedRoles: ['member', 'team_lead'],
      },
    ],
    permissions: {
      platformServices: ['config', 'secrets', 'logger', 'audit', 'outbound'],
      dataCategories: ['work'],
      dataLabels: ['untrusted'],
      outboundDomains: ['api.example.test'],
      fileStorageQuotaBytes: 1048576,
      publishEvents: [],
      subscribeEvents: [],
      registeredSteps: [],
      extensionPoints: [extensionPoint],
    },
    lifecycleHooks: ['install', 'enable', 'start', 'stop', 'disable', 'uninstall'],
    integrity: {
      contentSha256: '0'.repeat(64),
      publisherSignature: 'unsigned-local-dev',
      algorithm: 'hmac-sha256',
    },
  };

  const packageJson = {
    name: pkgName,
    version: '0.1.0',
    description,
    license: 'Apache-2.0',
    type: 'module',
    main: './dist/index.js',
    scripts: {
      build: 'fasrun plugin build',
      test: 'fasrun plugin test',
      dev: 'fasrun plugin dev',
    },
    dependencies: {
      ...sdkDep,
      ...(web ? { '@fasrun/frontend-plugin-api': '^1.0.0' } : {}),
    },
    devDependencies: {
      '@fasrun/test-utils': '^1.0.0',
      typescript: '^6.0.0',
      vitest: '^4.1.12',
    },
  };

  const tsconfigJson = {
    compilerOptions: {
      target: 'ES2023',
      module: 'NodeNext',
      moduleResolution: 'NodeNext',
      strict: true,
      outDir: 'dist',
      rootDir: 'src',
    },
    include: ['src/**/*.ts'],
  };

  const sourceCode =
    options.role === 'web' || options.role === 'web-module'
      ? `// Entry point for ${pkgName} (${options.role}, ${options.runtimeMode})
import type { DeclarativeCard } from '@fasrun/frontend-plugin-api';

export function ${methodName}(_input: { readonly orgId: string }): DeclarativeCard {
  return {
    title: '${options.name}',
    sections: [{ type: 'status', label: '就绪', tone: 'success' }],
  };
}
`
      : `// Entry point for ${pkgName} (${options.role}, ${options.runtimeMode})
import manifest from '../fasrun-plugin.json' with { type: 'json' };

export const pluginManifest = manifest;

export async function ${methodName}(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  return {
    ok: true,
    plugin: '${options.name}',
    runtimeMode: '${options.runtimeMode}',
    extensionPoint: '${extensionPoint}',
    echo: input,
  };
}
`;

  const contractTest = `// Contract test for ${pkgName} (run via \`fasrun plugin test\`)
import { describe, expect, it } from 'vitest';
import { ${methodName} } from './index.js';

describe('${options.name} contract', () => {
  it('executes ${extensionPoint}.${methodName} deterministically', async () => {
    const result = await ${methodName}({ orgId: 'org_sample' });
    expect(result).toBeDefined();
  });
});
`;

  const githubCi = `name: Plugin CI
on:
  push:
    branches: [main]
  pull_request:
jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '24'
      - run: corepack enable
      - run: pnpm install --frozen-lockfile
      - run: pnpm test
      - run: pnpm build
`;

  const gitlabCi = `stages:
  - test
  - build

plugin_test:
  stage: test
  image: node:24-slim
  script:
    - corepack enable
    - pnpm install --frozen-lockfile
    - pnpm test

plugin_build:
  stage: build
  image: node:24-slim
  script:
    - corepack enable
    - pnpm install --frozen-lockfile
    - pnpm build
`;

  const order = `
## Fasrun 第三方插件统一秩序规范

优先用 L1 声明式卡片 \`DeclarativeCardSchema\` 和 \`DeclarativeSectionSchema\`，支持 \`metrics\`、\`status\`、\`list\`、\`empty\`、\`actions\`。自定义界面必须使用 \`@fasrun/ui\` 公开组件与 \`${PLUGIN_PUBLIC_TOKEN_PREFIX}*\` L2 令牌，通过 \`var()\` 引用并验证亮暗主题。

| 用途     | 公开令牌示例                                                                                              |
| -------- | --------------------------------------------------------------------------------------------------------- |
| 颜色     | \`--fasrun-color-primary\`、\`--fasrun-color-text-primary\`、\`--fasrun-bg-surface\`、\`--fasrun-border-default\` |
| 间距     | \`--fasrun-space-2\`、\`--fasrun-space-4\`                                                                    |
| 控件高度 | \`--fasrun-control-height\`、\`--fasrun-control-height-lg\`                                                   |
| 圆角     | \`--fasrun-radius\`、\`--fasrun-radius-sm\`                                                                   |
| 层级     | \`--fasrun-z-dropdown\`、\`--fasrun-z-modal\`                                                                 |

- 只为插件自有类名编写样式。禁止硬编码 Hex、RGB、\`!important\` 和全局选择器 \`:root\`、\`html\`、\`body\`、\`[data-theme]\`、\`.fr-*\`。
- 在 \`fasrun-plugin.json\` 的 \`extensions\` 数组声明动态槽位，\`kind\` 可用值为 ${PLUGIN_ALLOWED_SLOTS.join('、')}。扩展页使用 \`surface: "workbench"\`，侧栏导航使用 \`group: "extensions"\`。禁止占用 admin 页面或设置 \`replacesBuiltInId\`。
- 静态配置写入 \`configSchema\`，由 \`/admin/plugins\` 抽屉管理。密钥必须声明 \`type: "secret"\`，仅通过 \`secretRef\` 使用。
- 所有出站域名必须在 \`permissions.outboundDomains\` 声明，前端外链、资源与 API 来源还须在 \`externalOrigins\` 声明完整 HTTPS 来源，如 \`["https://assets.example.org"]\`。禁止把密钥放在 URL 中。
- 提交前运行 \`fasrun plugin test\`，确认 \`dist/contract-test-report.json\` 全项通过。纯后端项目的 \`uiOrderChecks\` 为 \`not_applicable\`。
`;
  const developMd = `# DEVELOP.md — ${options.name} 插件开发指南（一步一问）

本文件用于指导开发者与编码代理按「一步一问」的方式安全、高效地完成 Fasrun 第三方插件开发：

1. **确认目标扩展点**：检查 \`fasrun-plugin.json\` 中的 \`capabilities\`，如需新增能力请运行 \`fasrun plugin add <extension-point>\`。
2. **声明最小权限与配置**：所有配置项必须写入 \`configSchema\`，敏感凭据仅在出站请求中通过 \`secretRef\` 引用（沙箱与容器插件严禁读取明文密钥）。
3. **本地开发与契约验证**：运行 \`fasrun plugin dev\` 启动带模拟数据的本地宿主，运行 \`fasrun plugin test\` 生成结构化契约测试报告。
4. **安全远程联调（仅限验证环境）**：运行 \`fasrun plugin dev --attach <staging-url>\` 联调；严禁指向 \`production\` 正式环境（CLI 将以退出码 3 拦截并写入审计）。
5. **构建与离线打包**：运行 \`fasrun plugin build\`（或 \`fasrun plugin build --offline\` 生成含内容哈希与签名位的离线归档包）。
6. **本地私钥签名发布**：由开发者本人持本地私钥执行 \`fasrun plugin publish\`，切勿将私钥交给代理或提交入库。
${order}`;

  const agentsMd = `# AGENTS.md — ${options.name}

- **运行方式**：\`${options.runtimeMode}\`（扩展点：\`${extensionPoint}\`）。
- **安全红线**：
  - 严禁在代码中硬编码密钥、令牌或内部主机名；所有凭据必须经 \`secretRef\` 由接入网关代填。
  - 严禁调用 \`fasrun plugin dev --attach\` 连接正式环境（仅限 \`staging\`）。
  - 严禁代理直接接触发布私钥或自动执行 \`fasrun plugin publish\`；代理仅负责准备构建产物与测试报告。
- **验证命令**：修改代码后必须执行 \`fasrun plugin test\` 与 \`fasrun plugin build\` 并确认契约测试全绿。
${order}`;

  const readmeMd = `# ${pkgName}

${description}

## Quick Start

\`\`\`bash
fasrun plugin test
fasrun plugin build
fasrun plugin build --offline
\`\`\`
`;

  const files: RenderedFile[] = [
    { path: '.github/workflows/ci.yml', content: githubCi },
    { path: '.gitlab-ci.yml', content: gitlabCi },
    { path: 'AGENTS.md', content: agentsMd },
    { path: 'DEVELOP.md', content: developMd },
    { path: 'LICENSE', content: readFileSync(join(PACKAGE_ROOT, 'LICENSE'), 'utf8') },
    { path: 'README.md', content: readmeMd },
    { path: 'fasrun-plugin.json', content: `${JSON.stringify(manifest, null, 2)}\n` },
    { path: 'package.json', content: `${JSON.stringify(packageJson, null, 2)}\n` },
    { path: 'src/index.ts', content: sourceCode },
    { path: 'src/plugin.contract.test.ts', content: contractTest },
    { path: 'tsconfig.json', content: `${JSON.stringify(tsconfigJson, null, 2)}\n` },
  ];

  if (options.runtimeMode === 'container') {
    files.push({
      path: 'Dockerfile',
      content: `FROM node:24-slim
WORKDIR /app
COPY package.json fasrun-plugin.json ./
COPY dist ./dist
USER 10001:10001
EXPOSE 50051
CMD ["node", "dist/index.js"]
`,
    });
  }

  return files.sort((a, b) => a.path.localeCompare(b.path));
}
