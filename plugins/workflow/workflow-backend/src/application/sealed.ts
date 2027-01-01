import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
export type Envelope = { iv: string; tag: string; data: string };
export function vault(master: string, context: string, domain: 'wait' | 'webhook') {
  if (!master) throw Error('Workflow key unavailable');
  const key = Buffer.from(hkdfSync('sha256', master, context, 'fasrun.workflow.' + domain + '.v1', 32));
  return {
    seal(value: string): Envelope {
      const iv = randomBytes(12),
        cipher = createCipheriv('aes-256-gcm', key, iv);
      cipher.setAAD(Buffer.from(context));
      const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
      return { iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') };
    },
    open(e: Envelope) {
      const cipher = createDecipheriv('aes-256-gcm', key, Buffer.from(e.iv, 'base64'));
      cipher.setAAD(Buffer.from(context));
      cipher.setAuthTag(Buffer.from(e.tag, 'base64'));
      return Buffer.concat([cipher.update(Buffer.from(e.data, 'base64')), cipher.final()]).toString('utf8');
    },
  };
}
