import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
export type Envelope = { kid?: string; iv: string; tag: string; data: string };
export interface MasterKeyring {
  activeKeyId: string;
  keys: ReadonlyMap<string, Buffer>;
  legacy?: string;
}
export type WorkflowKey = MasterKeyring | string;
export function vault(master: WorkflowKey, context: string, domain: 'wait' | 'webhook') {
  const kid = typeof master === 'string' ? 'local' : master.activeKeyId;
  const key = (id: string | undefined) => {
    const material = typeof master === 'string' ? master : id ? master.keys.get(id) : master.legacy;
    if (!material) throw Error('Workflow key unavailable');
    return Buffer.from(hkdfSync('sha256', material, context, 'fasrun.workflow.' + domain + '.v1', 32));
  };
  return {
    seal(value: string): Envelope {
      const iv = randomBytes(12),
        cipher = createCipheriv('aes-256-gcm', key(kid), iv);
      cipher.setAAD(Buffer.from(context));
      const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
      return {
        kid,
        iv: iv.toString('base64'),
        tag: cipher.getAuthTag().toString('base64'),
        data: data.toString('base64'),
      };
    },
    open(e: Envelope) {
      const cipher = createDecipheriv('aes-256-gcm', key(e.kid), Buffer.from(e.iv, 'base64'));
      cipher.setAAD(Buffer.from(context));
      cipher.setAuthTag(Buffer.from(e.tag, 'base64'));
      return Buffer.concat([cipher.update(Buffer.from(e.data, 'base64')), cipher.final()]).toString('utf8');
    },
  };
}
