import { useFasrunLocale } from '@fasrun/ui';
import { repositoryMessages } from './repository-messages.js';
import { useState } from 'react';
import { Button, Select, Card, ShieldCheck } from '@fasrun/ui';
import type { PortalAuthSession } from '../auth.js';
import { adminApi, type TenantData } from './api/portal-api.js';

export function AutonomyControls({
  data,
  session,
  run,
  refresh,
  busy,
  navigate,
}: {
  data: TenantData;
  session: PortalAuthSession;
  run: (task: () => Promise<string>) => void;
  refresh: () => void;
  busy: boolean;
  navigate: (path: string) => void;
}) {
  const locale = useFasrunLocale();
  const msg = repositoryMessages(locale);
  const { baseline, proposals, permissions } = data;
  const limit = baseline?.rulePayload.maxAutonomyLevel;
  const pending = proposals.some(
    (p) => p.targetPolicyId === baseline?.id && p.rulePayload.maxAutonomyLevel !== limit && p.status === 'proposed',
  );
  const [level, setLevel] = useState('');
  return (
    <section className="tenant-page" data-fasrun-form="">
      <div className="tenant-actions">
        <Button onClick={refresh} disabled={busy}>
          {msg('刷新')}
        </Button>
        {permissions.has('work.view') && <Button onClick={() => navigate('/repos')}>{msg('返回仓库')}</Button>}
      </div>
      <Card title={session.orgName}>
        <h2>
          <ShieldCheck size={18} /> {msg('组织自主等级上限 ·')} {limit ?? '—'}
        </h2>
        <p>{msg('调整上限须由另一位安全管理员确认。提高上限后，仓库仍保留原有等级。')}</p>
        {!baseline ? (
          <p>{msg('未找到生效的组织安全基线。')}</p>
        ) : pending ? (
          <p>{msg('已有提案等待确认。')}</p>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!level || level === limit || busy) return;
              run(async () => {
                await adminApi(session).proposeLevel(baseline, level);
                setLevel('');
                return msg('提案已提交，等待另一位安全管理员确认。');
              });
            }}
          >
            <div className="tenant-actions">
              <Select
                name="ceiling"
                className="field-select"
                aria-label={msg('提议上限')}
                value={level}
                onValueChange={setLevel}
                disabled={busy}
              >
                <option value="">{msg('选择新上限')}</option>
                {['L1', 'L2', 'L3']
                  .filter((l) => l !== limit)
                  .map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
              </Select>
              <Button variant="primary" type="submit" disabled={!level || level === limit || busy}>
                {msg('提交提案')}
              </Button>
            </div>
          </form>
        )}
      </Card>
      <h2>{msg('上限变更记录')}</h2>
      {!proposals.length && <p>{msg('暂无提案')}</p>}
      {proposals.map((p) => {
        const current = p.targetPolicyId === baseline?.id && p.rulePayload.maxAutonomyLevel !== limit;
        const mine = p.proposedBy === session.user.memberId;
        const decide = (decision: 'confirm' | 'reject') =>
          run(async () => {
            await adminApi(session).decideLevel(p.id, decision);
            return decision === 'confirm' ? msg('组织上限已更新。') : msg('提案已拒绝。');
          });
        return (
          <Card key={p.id} title={p.name}>
            <strong>
              {p.status === 'proposed'
                ? current
                  ? msg('待确认')
                  : msg('已过期')
                : p.status === 'confirmed'
                  ? msg('已确认')
                  : msg('已拒绝')}{' '}
              · {p.status === 'proposed' && current ? limit + ' → ' : ''}
              {p.rulePayload.maxAutonomyLevel}
            </strong>
            <p>
              <code title={p.id}>{p.proposalCode}</code> {msg('提案人 ·')} {mine ? session.user.name : p.proposedBy} ·{' '}
              {new Date(p.createdAt).toLocaleString(locale)}
            </p>
            {p.status === 'proposed' &&
              current &&
              (mine ? (
                <p>{msg('不能确认自己的提案。')}</p>
              ) : (
                permissions.has('policy.confirm') && (
                  <div className="tenant-actions">
                    <Button variant="primary" disabled={busy} onClick={() => decide('confirm')}>
                      {msg('确认变更')}
                    </Button>
                    <Button disabled={busy} onClick={() => decide('reject')}>
                      {msg('拒绝提案')}
                    </Button>
                  </div>
                )
              ))}
          </Card>
        );
      })}
    </section>
  );
}
