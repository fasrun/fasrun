import { PageHeader, DataTable, Alert, Button, Input, Select, Drawer, Textarea, Plus } from '@fasrun/ui';
import { useState, type FormEvent } from 'react';
import {
  CreatePlatformReleaseInputSchema,
  type CreatePlatformReleasePayload,
  type PlatformIncompatibleNode,
  type PlatformReleaseRecord,
} from '@fasrun/plugin-identity-common';
import { XINGHE_PLATFORM_RELEASES } from './xinghe-platform-data.js';

export interface PlatformReleasesPageProps {
  readonly releases?: readonly PlatformReleaseRecord[];
  readonly incompatibleMachines?: readonly PlatformIncompatibleNode[];
  readonly onCreateRelease?: (input: CreatePlatformReleasePayload) => Promise<void>;
  readonly onApproveRelease?: (releaseId: string) => void | Promise<void>;
}
const types = { patch: '修订版（patch）', minor: '次版本（minor）', major: '主版本（major）' };
const staging = { not_run: '未验收', passed: '验收通过', failed: '验收失败' };
const approval = { draft: '待放行', approved: '已批准放行', rolled_out: '已完成滚动升级', rejected: '已驳回' };
function range(r: PlatformReleaseRecord) {
  return r.maxNodeVersion ? r.minNodeVersion + ' 至 ' + r.maxNodeVersion : '≥ ' + r.minNodeVersion;
}
export function PlatformReleasesPage({
  releases: external,
  incompatibleMachines,
  onApproveRelease,
  onCreateRelease,
}: PlatformReleasesPageProps) {
  const [local, setLocal] = useState<readonly PlatformReleaseRecord[]>(XINGHE_PLATFORM_RELEASES);
  const releases = external ?? local;
  const latest = releases[0];
  const [open, show] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  async function approve(r: PlatformReleaseRecord) {
    setNotice('');
    if (r.releaseType !== 'patch' && r.stagingAcceptanceStatus !== 'passed') {
      setError(r.componentVersion + ' 缺少验证环境验收通过记录，禁止放行升级。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (onApproveRelease) await onApproveRelease(r.id);
      else if (!external)
        setLocal((rows) => rows.map((row) => (row.id === r.id ? { ...row, approvalStatus: 'approved' } : row)));
      setNotice('已批准放行版本 ' + r.componentVersion);
    } catch {
      setError('放行失败，请检查验收状态与权限后重试。');
    } finally {
      setBusy(false);
    }
  }
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!onCreateRelease || busy) return;
    const data = new FormData(e.currentTarget);
    const result = CreatePlatformReleaseInputSchema.safeParse({
      ...Object.fromEntries(data),
      maxNodeVersion: data.get('maxNodeVersion') || null,
      stagingAcceptanceRef: data.get('stagingAcceptanceRef') || null,
    });
    if (!result.success) {
      setError('请检查版本、验收编号和备注。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onCreateRelease(result.data);
      show(false);
      setNotice('已登记发布候选 ' + result.data.componentVersion);
    } catch {
      setError('登记失败，请检查版本号和节点兼容区间后重试。');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="pa-page" data-testid="page-platform-releases">
      <PageHeader
        level={1}
        title="版本与升级放行"
        subtitle="次版本和主版本须通过验证环境验收。批准放行后，新的兼容区间才会生效。"
        actions={
          <>
            {onCreateRelease && (
              <Button
                variant="primary"
                startIcon={<Plus />}
                disabled={busy}
                onClick={() => {
                  show(true);
                  setError('');
                  setNotice('');
                }}
              >
                登记发布候选
              </Button>
            )}
          </>
        }
      />
      {error && !open && (
        <div data-testid="c17-gate-error">
          <Alert tone="danger">{error}</Alert>
        </div>
      )}
      {notice && (
        <div role="status" data-testid="c17-gate-notice">
          {notice}
        </div>
      )}
      <section className="pa-panel">
        <h2>受影响不兼容执行节点</h2>
        {!latest ? (
          <p>尚无发布候选，暂未检测兼容性。</p>
        ) : !incompatibleMachines ? (
          <p>暂无检测结果</p>
        ) : (
          <>
            <p>
              最近登记版本 {latest.componentVersion} · 要求节点版本 {range(latest)}
            </p>
            {incompatibleMachines.length ? (
              <>
                <Alert tone="warning">有 {incompatibleMachines.length} 个执行节点超出兼容区间，请在升级前核对。</Alert>
                <div className="pa-scroll">
                  <DataTable>
                    <thead>
                      <tr>
                        <th>所属组织</th>
                        <th>节点名称</th>
                        <th>当前版本</th>
                        <th>要求区间</th>
                      </tr>
                    </thead>
                    <tbody>
                      {incompatibleMachines.map((m) => (
                        <tr key={m.orgId + '/' + m.nodeId}>
                          <th scope="row">{m.orgName || m.orgId}</th>
                          <td>{m.name || m.nodeId}</td>
                          <td>{m.version}</td>
                          <td>{range(latest)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </DataTable>
                </div>
              </>
            ) : (
              <p role="status" className="pa-healthy">
                所有活跃执行节点均满足当前兼容版本要求
              </p>
            )}
          </>
        )}
      </section>
      <section className="pa-panel">
        <h2>发布清单</h2>
        <div className="pa-scroll pa-releases">
          <DataTable>
            <thead>
              <tr>
                <th>组件版本</th>
                <th>发布类型</th>
                <th>节点兼容区间</th>
                <th>验证环境验收</th>
                <th>放行状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {releases.map((r) => (
                <tr key={r.id} data-testid={'c17-release-row-' + r.componentVersion}>
                  <th scope="row">
                    {r.componentVersion}
                    {r.notes && <small>{r.notes}</small>}
                  </th>
                  <td>{types[r.releaseType]}</td>
                  <td>{range(r)}</td>
                  <td>
                    {staging[r.stagingAcceptanceStatus]}
                    {r.stagingAcceptanceRef && <small>{r.stagingAcceptanceRef}</small>}
                  </td>
                  <td data-testid={'c17-status-' + r.componentVersion}>{approval[r.approvalStatus]}</td>
                  <td>
                    {r.approvalStatus === 'draft' && (!external || onApproveRelease) ? (
                      <Button
                        disabled={busy}
                        data-testid={'c17-approve-' + r.componentVersion}
                        onClick={() => void approve(r)}
                      >
                        批准放行
                      </Button>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </div>
        {!latest && <p>暂无发布记录</p>}
      </section>
      {open && (
        <Drawer
          mask
          size="md"
          footer={null}
          title="登记发布候选"
          onClose={() => {
            if (!busy) {
              show(false);
              setError('');
            }
          }}
        >
          <form className="pa-form" onSubmit={(e) => void create(e)}>
            <label>
              组件版本
              <Input required name="componentVersion" placeholder="0.5.0" maxLength={64} />
            </label>
            <label>
              发布类型
              <Select name="releaseType" defaultValue="patch">
                {Object.entries(types).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              最低节点版本
              <Input required name="minNodeVersion" placeholder="0.4.0" maxLength={64} />
            </label>
            <label>
              最高节点版本（可选）
              <Input name="maxNodeVersion" placeholder="留空表示不限" maxLength={64} />
            </label>
            <label>
              验证环境验收状态
              <Select name="stagingAcceptanceStatus" defaultValue="not_run">
                {Object.entries(staging).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              验证环境验收编号
              <Input name="stagingAcceptanceRef" maxLength={256} />
            </label>
            <label>
              备注
              <Textarea name="notes" maxLength={2000} />
            </label>
            {error && <Alert tone="danger">{error}</Alert>}
            <Button variant="primary" type="submit" disabled={busy}>
              提交发布候选
            </Button>
          </form>
        </Drawer>
      )}
    </div>
  );
}
