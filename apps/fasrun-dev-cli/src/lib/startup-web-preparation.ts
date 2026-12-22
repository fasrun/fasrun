import { loadRealmBuilder } from './startup.js';

// Load modules only. Do not read credentials or contact an identity provider before unlock.
export const adapters = {
  feishu: () => import('./feishu-directory.js'),
  slack: () => import('./slack-directory.js'),
  // eslint-disable-next-line fasrun/dependency-direction -- Shared deployment credential format bundled by tsdown.
  credentials: () => import('../../../../deploy/keycloak/credentials.mjs'),
  realm: loadRealmBuilder,
};

const stages = [
  ['登录配置', () => adapters.realm()],
  ['凭据存储', () => adapters.credentials()],
  ['飞书通讯录', () => adapters.feishu()],
  ['Slack 通讯录', () => adapters.slack()],
] as const;

type Listener = (completed: number, total: number, stage: string) => void;

// One preparation per wizard, shared by concurrent tabs. Only successful imports advance progress.
export function createPreparation(tasks: readonly (readonly [string, () => Promise<unknown>])[] = stages) {
  let completed = 0;
  let running: Promise<void> | undefined;
  const listeners = new Set<Listener>();
  const notify = (listener: Listener) => listener(completed, tasks.length, tasks[completed]?.[0] ?? '');
  async function load() {
    for (; completed < tasks.length;) {
      await tasks[completed]![1]();
      completed++;
      listeners.forEach(notify);
    }
  }
  return {
    get ready() {
      return completed === tasks.length;
    },
    async prepare(listener?: Listener) {
      if (listener) {
        notify(listener);
        listeners.add(listener);
      }
      try {
        running ??= load().finally(() => {
          running = undefined;
        });
        await running;
      } finally {
        if (listener) listeners.delete(listener);
      }
    },
  };
}
