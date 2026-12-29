import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { it, expect } from 'vitest';

const chart = fileURLToPath(new URL('../../../deploy/helm/fasrun', import.meta.url));
const helm = spawnSync('helm', ['version', '--short']).status === 0;
function render(...flags: string[]) {
  return execFileSync('helm', ['template', 'day0', chart, ...flags], { encoding: 'utf8' });
}
it.skipIf(!helm)('preserves the M0 deployment and enables private production services independently', () => {
  const defaults = render();
  expect(defaults).not.toMatch(
    /kind: (Ingress|PersistentVolumeClaim)|FASRUN_PORTAL_CORE_URL|FASRUN_PORTAL_CONNECT_URL|FASRUN_\w*OIDC|FASRUN_KEYCLOAK|FASRUN_CONNECT_MASTER_KEY|FASRUN_DIRECTORY_ORG_ID|FASRUN_FEISHU|FASRUN_SLACK|KC_HEALTH_ENABLED/,
  );
  expect(defaults).toContain('mountPath: /tmp');
  const production = render(
    '--set',
    [
      'portal.proxyEnabled=true',
      'portal.oidc.issuer=https://auth.example/realms/fasrun',
      'portal.baseUrl=https://app.example',
      'portal.secretsName=portal',
      'core.oidc.jwksUri=https://auth.example/keys',
      'core.grpc.enabled=true',
      'core.grpc.tlsSecretName=grpc',
      'core.secretsName=core',
      'core.outboxEnabled=false',
      'core.telemetry.level=0',
      'core.storageDir=/var/lib/fasrun',
      'keycloak.enabled=true',
      'keycloak.realmImport.enabled=true',
      'keycloak.realmImport.secretName=realm-env',
      'keycloak.persistence.enabled=true',
      'keycloak.database.vendor=postgres',
      'keycloak.database.secretName=db',
      'tokenhub.enabled=true',
      'tokenhub.persistence.enabled=true',
      'pluginRunner.enabled=true',
      'ingress.enabled=true',
      'ingress.host=app.example',
    ].join(','),
  );
  expect(production).toMatch(/FASRUN_CORE_OIDC_AUDIENCE\s+value: "fasrun-api"/);
  expect(production).toMatch(/FASRUN_PORTAL_CORE_URL\s+value: "http:\/\/day0-core-svc:7010"/);
  expect(production).toMatch(/FASRUN_PORTAL_CONNECT_URL\s+value: "http:\/\/day0-connect-svc:7011"/);
  const core = production
    .split('---')
    .find((doc) => doc.includes('kind: Deployment') && doc.includes('name: fasrun-core-svc'))!;
  for (const key of ['FASRUN_FEISHU_APP_SECRET', 'FASRUN_FEISHU_API_BASE_URL', 'FASRUN_DIRECTORY_ORG_ID']) {
    expect(core.replace(/\s+/g, ' ')).toContain(
      `name: ${key} valueFrom: secretKeyRef: name: realm-env key: ${key} optional: true`,
    );
  }
  expect(core).not.toContain('FASRUN_SLACK_BOT_TOKEN');
  const explicit = render(
    '--set',
    'keycloak.enabled=true,keycloak.realmImport.provider=slack,core.directoryOrgId=org_example',
    '--show-only',
    'templates/core-svc.yaml',
  );
  expect(explicit).toMatch(/key: FASRUN_SLACK_BOT_TOKEN\s+optional: true/);
  expect(explicit.match(/FASRUN_DIRECTORY_ORG_ID/g)).toHaveLength(1);
  expect(explicit).toMatch(/FASRUN_DIRECTORY_ORG_ID\s+value: "org_example"/);
  expect(production).toMatch(/FASRUN_OUTBOX_ENABLED\s+value: "false"/);
  expect(production).toMatch(/FASRUN_TELEMETRY_LEVEL\s+value: "0"/);
  for (const expected of [
    'session-secret',
    'FASRUN_OIDC_CLIENT_ID',
    'FASRUN_CORE_OIDC_JWKS_URI',
    'FASRUN_CORE_GRPC_CA_KEY',
    'key: ca.key',
    'FASRUN_MAIL_MASTER_KEY',
    'FASRUN_TELEMETRY_HMAC_SECRET',
    'fasrun/fasrun-keycloak:26.8.2',
    'KC_HEALTH_ENABLED',
    '/health/live',
    '/health/ready',
    '--hostname-strict=false',
    'env.FASRUN_KEYCLOAK_SMTP_HOST',
    'KC_DB_PASSWORD',
    'claimName: day0-tokenhub-data',
    'claimName: day0-keycloak-data',
    'kind: Ingress',
  ])
    expect(production).toContain(expected);
  const policy = production.split('---').find((doc) => doc.includes('kind: NetworkPolicy'));
  expect(policy).toContain('app.kubernetes.io/name: fasrun-core-svc');
  expect(policy).toContain('app.kubernetes.io/name: fasrun-connect-svc');
  expect(policy).not.toMatch(/fasrun.dev\/component: (core|connect)/);
  const custom = render(
    '--set',
    'keycloak.enabled=true,keycloak.hostname=auth.example,tokenhub.enabled=true,portal.coreUrl=http://custom:7010',
  );
  expect(custom).toContain('KC_HOSTNAME');
  expect(custom).not.toContain('--hostname-strict=false');
  expect(custom).toMatch(/name: data\s+emptyDir: {}/);
  expect(custom).toContain('http://custom:7010');
});

it.skipIf(!helm)('recreates single-replica Core with a PVC and mounts /tmp only once', () => {
  const core = (values: string) => render('--show-only', 'templates/core-svc.yaml', '--set', values);
  const pvc = core('core.storageClaimName=work-data,core.storageDir=/data/');
  expect(pvc).toMatch(/strategy:\s+type: Recreate/);
  expect(pvc).toContain('claimName: "work-data"');
  expect(pvc).toContain('mountPath: "/data"');
  expect(core('core.storageClaimName=shared,core.storageDir=/data,core.replicas=2')).not.toContain('type: Recreate');
  const tmp = core('core.storageDir=/tmp/');
  expect(tmp).not.toContain('type: Recreate');
  expect(tmp).toMatch(/FASRUN_CORE_STORAGE_DIR\s+value: "\/tmp"/);
  expect(tmp.match(/mountPath:/g)).toHaveLength(1);
  expect(tmp).toContain('mountPath: /tmp');
  expect(tmp).not.toContain('name: storage');
});
