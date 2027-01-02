import sheet from './AdminSecurityPoliciesPage.module.css';
import {
  PageHeader,
  FormError,
  DataTable,
  Alert,
  Button,
  FormLabel,
  Input,
  Link,
  Plus,
  Select,
  Drawer,
  TabBar,
  Textarea,
} from '@fasrun/ui';
import { useState, type FormEvent } from 'react';
import type { ProposeSecurityPolicyInput, SecurityPolicyCategory as Category } from '@fasrun/plugin-governance-common';
import type { SecurityPolicyView as Policy, SecurityPolicyProposalView as Proposal } from './types.js';
import { XINGHE_SECURITY_POLICIES, XINGHE_SECURITY_PROPOSALS } from './xinghe-governance-data.js';

export interface AdminSecurityPoliciesPageProps {
  orgId?: string;
  orgName?: string;
  team?: boolean;
  teams?: readonly { teamId: string; name: string }[];
  policies?: readonly Policy[];
  proposals?: readonly Proposal[];
  currentActorName?: string;
  canPropose?: boolean;
  onProposePolicy?: (proposal: ProposeSecurityPolicyInput) => Promise<void>;
  onProposeLevel?: (level: string) => Promise<void>;
}
const labels: Record<Category, string> = {
  content_exclusion: '内容排除',
  model_provider: '模型供应商',
  mcp_tool: 'MCP 工具',
  network_egress: '外网出站',
};
const fields: Record<Category, Record<string, string>> = {
  content_exclusion: { excludedPaths: '排除路径', excludedRepos: '排除仓库', excludedEntityIds: '排除对象' },
  model_provider: { allowedProviders: '允许供应商', deniedProviders: '禁用供应商', allowedModels: '允许模型白名单' },
  mcp_tool: { deniedTools: '禁用工具名', deniedGroups: '禁用工具组' },
  network_egress: { allowedHosts: '允许出站域名', deniedHosts: '禁用出站域名' },
};
const scopes = { organization: '组织级', team: '团队级', project: '项目级' };
function summary(row: Policy | Proposal) {
  if (!row.rulePayload) return row.ruleSummary;
  const parts = Object.entries(fields[row.category])
    .map(([key, title]) => {
      const v = row.rulePayload?.[key];
      return Array.isArray(v) && v.length ? title + ' ' + v.join('、') : '';
    })
    .filter(Boolean);
  if (typeof row.rulePayload.maxAutonomyLevel === 'string')
    parts.unshift('自主等级上限 ' + String(row.rulePayload.maxAutonomyLevel));
  return parts.join(' · ') || '无附加限制';
}
const name = (value?: string | null) => (value && !value.startsWith('mem_') ? value : '—');
const inbox = (p: Proposal) => '/todos?proposal=security_policy/' + encodeURIComponent(p.id);

function Table({
  rows,
  history,
  edit,
}: {
  rows: readonly (Policy | Proposal)[];
  history?: boolean;
  edit?: ((row: Policy) => void) | undefined;
}) {
  const headers = [
    '类别',
    '策略名',
    '范围',
    '规则摘要',
    '提出人',
    ...(history ? ['状态', '复核人', '原因', '处理'] : ['确认人', '版本', ...(edit ? ['操作'] : [])]),
  ];
  if (!rows.length) return <p>{history ? '暂无变更提议' : '暂无已生效策略'}</p>;
  return (
    <div className={sheet['scroll']}>
      <DataTable className={sheet['table']}>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h} className={sheet['heading']}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={sheet['row']}>
              {[
                labels[r.category],
                r.name,
                scopes[r.scopeType] + ' · ' + r.scopeLabel,
                summary(r),
                name(r.proposedByName ?? r.proposedBy),
              ].map((text, i) => (
                <td
                  key={headers[i]}
                  className={[sheet['cell'], i === 3 && sheet['wideCell']].filter(Boolean).join(' ')}
                >
                  {text}
                </td>
              ))}
              {'proposedAt' in r ? (
                <>
                  <td>{{ proposed: '待双人确认', confirmed: '已生效', rejected: '已驳回' }[r.status]}</td>
                  <td>{name(r.confirmedByName ?? r.confirmedBy)}</td>
                  <td>{r.decisionReason || '—'}</td>
                  <td>
                    {r.status === 'proposed' ? (
                      <Link external href={inbox(r)}>
                        前往收件箱审批
                      </Link>
                    ) : (
                      '—'
                    )}
                  </td>
                </>
              ) : (
                <>
                  <td>{name(r.confirmedByName ?? r.confirmedBy)}</td>
                  <td>v{r.version}</td>
                  {edit && (
                    <td>
                      <Button variant="link" onClick={() => edit(r)}>
                        提议修订
                      </Button>
                    </td>
                  )}
                </>
              )}
            </tr>
          ))}
        </tbody>
      </DataTable>
    </div>
  );
}
export function AdminSecurityPoliciesPage(props: AdminSecurityPoliciesPageProps) {
  const { team, orgId, canPropose, currentActorName, onProposeLevel } = props;
  const policies = (props.policies ?? (orgId || team ? [] : XINGHE_SECURITY_POLICIES)).filter(
    (p) => p.status === 'active',
  );
  const proposals = team ? [] : (props.proposals ?? (orgId ? [] : XINGHE_SECURITY_PROPOSALS));
  const pending = proposals.filter((p) => p.status === 'proposed');
  const baseline = policies.find(
    (p) => p.scopeType === 'organization' && p.category === 'content_exclusion' && p.rulePayload?.maxAutonomyLevel,
  );
  const levelValue = baseline?.rulePayload?.maxAutonomyLevel;
  const current = typeof levelValue === 'string' ? levelValue : '—';
  const waiting = baseline && pending.find((p) => p.targetPolicyId === baseline.id);
  const [level, setLevel] = useState('');
  const [filter, setFilter] = useState('all');
  const [draft, setDraft] = useState<Policy | null>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const writable = !team && canPropose;
  const edit = writable && props.onProposePolicy ? setDraft : undefined;
  async function propose() {
    if (!onProposeLevel || busy) return;
    setBusy(true);
    setError('');
    try {
      await onProposeLevel(level);
      setLevel('');
    } catch (e) {
      setError(e instanceof Error ? e.message : '提交失败');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div data-testid="page-admin-security-policies" className={sheet['page-admin-security-policies']}>
      <PageHeader
        level={1}
        title={team ? '安全边界' : '安全策略'}
        actions={
          <>
            {edit && (
              <Button variant="primary" startIcon={<Plus />} onClick={() => edit(null)}>
                新增策略提议
              </Button>
            )}
          </>
        }
      />
      <Alert className="ep-note">
        {team
          ? '当前展示对本团队生效的组织与团队安全边界（只读）。安全策略须由组织安全管理员双人确认修改。'
          : '内容排除、模型供应商、MCP 工具、外网出站与组织自主等级上限均执行双人控制（SoD）。提出人不能确认自己的提案，须由另一位安全管理员在收件箱确认生效。'}
      </Alert>
      {pending.length > 0 && (
        <Alert className="ep-note">
          当前有 {pending.length} 项安全策略提议待双人确认 ·{' '}
          <Link external href="/todos?filter=governance">
            前往收件箱处理
          </Link>
        </Alert>
      )}
      <section className="ep-fields">
        <div className={sheet['actions']}>
          <h2>组织自主等级上限</h2>
          <strong>{current}</strong>
          {waiting ? (
            <span>
              上限策略待确认 ·{' '}
              <Link external href={inbox(waiting)}>
                前往收件箱确认
              </Link>
            </span>
          ) : writable && baseline && onProposeLevel ? (
            <>
              <div className={sheet['filter']}>
                <Select aria-label="新上限" value={level || current} onValueChange={setLevel}>
                  {['L1', 'L2', 'L3'].map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </Select>
              </div>
              <Button disabled={busy || !level || level === current} onClick={() => void propose()}>
                提交变更提案
              </Button>
            </>
          ) : null}
        </div>
        <p>提高上限后，既有仓库仍保留原有等级。</p>
        {error && <FormError as="div">{error}</FormError>}
      </section>
      {!team && (
        <section>
          <h2>变更提议记录</h2>
          <Table rows={proposals} history />
        </section>
      )}
      <section>
        <h2>已生效安全策略</h2>
        <TabBar
          label="安全策略四分类筛选"
          activeKey={filter}
          onSelect={setFilter}
          tabs={[
            { key: 'all', label: '全部策略', badgeCount: policies.length },
            ...Object.entries(labels).map(([key, label]) => ({ key, label })),
          ]}
        />
        <Table rows={policies.filter((p) => filter === 'all' || filter === p.category)} edit={edit} />
      </section>
      {edit && draft !== undefined && (
        <PolicyDrawer {...props} target={draft} close={() => setDraft(undefined)} actor={currentActorName ?? ''} />
      )}
    </div>
  );
}

function PolicyDrawer({
  target,
  teams = [],
  orgId,
  actor,
  onProposePolicy,
  close,
}: AdminSecurityPoliciesPageProps & { target: Policy | null; close: () => void; actor: string }) {
  const [category, setCategory] = useState<Category>(target?.category ?? 'content_exclusion');
  const [scope, setScope] = useState<Policy['scopeType']>(target?.scopeType ?? 'organization');
  const [teamId, setTeam] = useState(target?.scopeRefId ?? teams[0]?.teamId ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !onProposePolicy) return;
    const form = new FormData(e.currentTarget);
    const read = (key: string) => {
      const v = form.get(key);
      return typeof v === 'string' ? v.trim() : '';
    };
    const scopeRefId =
      target?.scopeRefId ?? (scope === 'organization' ? orgId : scope === 'team' ? teamId : read('project'));
    if (!scopeRefId || !read('name')) return setError('请填写策略名并选择有效范围。');
    const rulePayload: Record<string, unknown> = {};
    for (const key of Object.keys(fields[category]))
      rulePayload[key] = [
        ...new Set(
          read(key)
            .split('\n')
            .map((v) => v.trim())
            .filter(Boolean),
        ),
      ];
    if (target?.rulePayload?.maxAutonomyLevel) rulePayload.maxAutonomyLevel = target.rulePayload.maxAutonomyLevel;
    setBusy(true);
    setError('');
    try {
      await onProposePolicy({
        ...(target ? { targetPolicyId: target.id } : {}),
        category,
        scopeType: scope,
        scopeRefId,
        name: read('name'),
        rulePayload,
      });
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : '提交失败');
      setBusy(false);
    }
  }
  return (
    <Drawer
      mask
      footer={null}
      title={target ? '提议修订' : '新增策略提议'}
      size="detail"
      onClose={close}
      closeDisabled={busy}
    >
      <form className="ext-form" onSubmit={(e) => void submit(e)}>
        {actor && <div>提出人 · {actor}</div>}
        <div className="form-field">
          <FormLabel required htmlFor="policy-name">
            策略名
          </FormLabel>
          <Input
            required
            id="policy-name"
            name="name"
            defaultValue={target?.name ?? ''}
            readOnly={!!target?.rulePayload?.maxAutonomyLevel}
            maxLength={200}
          />
        </div>
        <div className="form-field">
          <FormLabel htmlFor="policy-category">策略类别</FormLabel>
          <Select
            id="policy-category"
            disabled={!!target}
            value={category}
            onValueChange={(v) => setCategory(v as Category)}
          >
            {Object.entries(labels).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </div>
        <div className="form-field">
          <FormLabel htmlFor="policy-scope">作用范围</FormLabel>
          <Select
            id="policy-scope"
            disabled={!!target}
            value={scope}
            onValueChange={(v) => setScope(v as Policy['scopeType'])}
          >
            {Object.entries(scopes).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </div>
        {target ? (
          <div>{target.scopeLabel}</div>
        ) : scope === 'team' ? (
          <div className="form-field">
            <FormLabel required htmlFor="policy-team">
              团队
            </FormLabel>
            <Select id="policy-team" value={teamId} onValueChange={setTeam}>
              {teams.map((t) => (
                <option key={t.teamId} value={t.teamId}>
                  {t.name}
                </option>
              ))}
            </Select>
          </div>
        ) : scope === 'project' ? (
          <div className="form-field">
            <FormLabel required htmlFor="policy-project">
              仓库或项目标识
            </FormLabel>
            <Input id="policy-project" name="project" placeholder="owner/repo" maxLength={200} required />
          </div>
        ) : null}
        {Object.entries(fields[category]).map(([key, label]) => {
          const v = target?.rulePayload?.[key];
          return (
            <div key={key} className="form-field">
              <FormLabel htmlFor={key}>{label}</FormLabel>
              <Textarea
                id={key}
                name={key}
                rows={3}
                defaultValue={Array.isArray(v) ? v.join('\n') : ''}
                placeholder={key === 'excludedPaths' ? '每行一条，如 secrets/**' : '每行一条'}
              />
            </div>
          );
        })}
        {error && <FormError as="div">{error}</FormError>}
        <div className={sheet['actions']}>
          <Button disabled={busy} onClick={close}>
            取消
          </Button>
          <Button variant="primary" type="submit" disabled={busy}>
            提交策略提议
          </Button>
        </div>
      </form>
    </Drawer>
  );
}
