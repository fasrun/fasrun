import { FormError, Upload, Select, Input, Textarea, Button } from '@fasrun/ui';
import { useState } from 'react';
import type { RequestPluginGovernanceInput as Submission } from '@fasrun/plugin-governance-common';
export function PluginUpload({ submit, busy }: { submit: (input: Submission) => void; busy: boolean }) {
  const [source, setSource] = useState<Submission['source']>('offline_bundle');
  const [artifactRef, reference] = useState('');
  const [raw, edit] = useState('');
  const [error, fail] = useState('');
  const [reading, setReading] = useState(false);
  const [hash, setHash] = useState('');
  const [kind, setKind] = useState<'install' | 'upgrade'>('install');
  async function select(file: File) {
    setReading(true);
    fail('');
    setHash('');
    reference('');
    try {
      if (file.size > 100 * 1024 * 1024) throw Error('文件大小不能超过 100 MB');
      const bytes = await file.arrayBuffer();
      const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (v) =>
        v.toString(16).padStart(2, '0'),
      ).join('');
      if (file.name.endsWith('.json')) {
        const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Submission['manifest'];
        edit(JSON.stringify(parsed, null, 2));
        if (!(parsed['integrity'] as { contentSha256?: unknown })?.contentSha256) setHash(digest);
      } else if (file.name.endsWith('.fasrun.tgz')) setHash(digest);
      else throw Error('请选择 .json 或 .fasrun.tgz 文件');
      reference(file.name);
    } catch (e) {
      fail(String(e));
    } finally {
      setReading(false);
    }
  }
  function apply() {
    fail('');
    try {
      const manifest = JSON.parse(raw) as Submission['manifest'];
      const integrity = manifest['integrity'] as { contentSha256?: string } | undefined;
      if (hash && integrity?.contentSha256 && hash !== integrity.contentSha256)
        throw Error('离线包与清单中的 SHA-256 不匹配');
      if (hash) manifest['integrity'] = { ...integrity, contentSha256: hash };
      if (!/^[\da-f]{64}$/i.test(hash || integrity?.contentSha256 || '')) throw Error('请提供有效的 SHA-256');
      submit({ kind, source, artifactRef: artifactRef.trim(), manifest });
    } catch (e) {
      fail(String(e));
    }
  }
  return (
    <section className="ext-form">
      <label>
        申请类型
        <Select native value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
          <option value="install">安装</option>
          <option value="upgrade">升级</option>
        </Select>
      </label>
      <label>
        制品来源
        <Select
          native
          disabled={reading}
          value={source}
          onChange={(e) => {
            setSource(e.target.value as typeof source);
            setHash('');
            reference('');
            fail('');
          }}
        >
          <option value="offline_bundle">本地清单 / 离线包</option>
          <option value="npm">npm 包</option>
          <option value="oci">OCI 镜像</option>
        </Select>
      </label>
      {source === 'offline_bundle' && (
        <>
          <Upload
            accept=".json,.fasrun.tgz"
            maxCount={1}
            disabled={reading}
            beforeUpload={async (file) => {
              await select(file);
              return Upload.LIST_IGNORE;
            }}
          />
          <small>JSON 清单自动填充。离线包在本地计算摘要，请同时粘贴对应清单。申请提交清单与制品引用。</small>
        </>
      )}
      <label>
        制品引用
        <Input value={artifactRef} onChange={(e) => reference(e.target.value)} />
      </label>
      {hash && <small>SHA-256 · {hash}</small>}
      <label>
        插件清单 JSON
        <Textarea embedded rows={14} value={raw} onChange={(e) => edit(e.target.value)} />
      </label>
      {error && <FormError as="div">{error}</FormError>}
      <Button variant="primary" disabled={reading || busy || !artifactRef.trim() || !raw} onClick={apply}>
        提交申请
      </Button>
    </section>
  );
}
