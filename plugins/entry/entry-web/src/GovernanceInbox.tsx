import { PageHeader, Alert, Textarea, Button } from '@fasrun/ui';
import { useState } from 'react';

export interface GovernanceProposal {
  kind: 'security_policy' | 'knowledge_change' | 'plugin_review';
  plugin?: {
    review: boolean;
    reviewerId: string | null;
    reviewerName: string;
    reviewedAt: string | null;
    notes: string | null;
    domains: string[];
    changes: Record<string, readonly string[]>;
    grants: { permissionCode: string; roles: string[] }[];
  };
  id: string;
  code: string;
  title: string;
  summary: string;
  scopeLabel: string;
  proposedBy: string;
  proposedById?: string;
  createdAt: string;
  targetPath: string;
}
export type DecideGovernanceProposal = (
  item: GovernanceProposal,
  decision: 'approve' | 'reject',
  reason?: string,
) => void | Promise<void>;
export const proposalKey = (item: GovernanceProposal) => item.kind + '/' + item.id;
export const proposalLabel = (item: GovernanceProposal) =>
  item.plugin
    ? item.plugin.review
      ? '插件安全审查'
      : '插件批准生效'
    : item.kind === 'security_policy'
      ? '安全策略确认'
      : '知识变更';
export function ownSecurityProposal(item: GovernanceProposal, memberId?: string, actorName?: string) {
  if (item.plugin) return !!memberId && memberId === (item.plugin.review ? item.proposedById : item.plugin.reviewerId);
  if (item.kind !== 'security_policy') return false;
  if (memberId && item.proposedById) return item.proposedById === memberId;
  return !!item.proposedBy && (item.proposedBy === memberId || item.proposedBy === actorName);
}
export function ProposalDetail({
  item,
  own,
  decide,
  navigate,
}: {
  item: GovernanceProposal;
  own: boolean;
  decide: DecideGovernanceProposal | undefined;
  navigate: ((path: string) => void) | undefined;
}) {
  const [reason, edit] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const policy = item.kind === 'security_policy';
  async function submit(decision: 'approve' | 'reject') {
    if (busy || !decide || own) return;
    setError('');
    setBusy(true);
    try {
      await decide(item, decision, reason.trim() || undefined);
      edit('');
    } catch (err) {
      const status = err && typeof err === 'object' && 'status' in err ? err.status : undefined;
      setError(
        status === 409
          ? '该提议状态已变更，请查看最新的收件箱列表。'
          : status === 403
            ? policy && decision === 'approve'
              ? '无权确认此提议。提出人不能自审，请由另一位安全管理员审批。'
              : '当前账号没有该提议的审批权限。'
            : '审批失败，提议状态或权限可能已变化，请刷新后重试。',
      );
    } finally {
      setBusy(false);
    }
  }
  const date = new Date(item.createdAt);
  return (
    <>
      <header className="ib-line">
        <b>
          {proposalLabel(item)} · {item.code}
        </b>
        {navigate && (
          <div className="ib-buttons">
            <Button variant="rimless" embedded type="button" onClick={() => navigate(item.targetPath)}>
              {item.plugin ? '前往扩展插件 ↗' : policy ? '前往安全策略 ↗' : '前往知识与工作流 ↗'}
            </Button>
          </div>
        )}
      </header>
      <div className="ib-scroll">
        <article>
          <PageHeader.Title>{item.title}</PageHeader.Title>
          <div>作用域 · {item.scopeLabel}</div>
          <div>
            提出人 · {item.proposedBy} {Number.isFinite(date.getTime()) && <small> · {date.toLocaleString()}</small>}
          </div>
          <div className="ib-block">
            <strong>{item.plugin ? '插件清单' : policy ? '规则内容' : '变更摘要'}</strong>
            <p className="ib-block-reason">{item.summary}</p>
          </div>
          {item.plugin && (
            <section className="ib-block">
              <strong>权限变更</strong>
              <p>出站白名单 · {item.plugin.domains.join('、') || '无外连'}</p>
              {Object.entries(item.plugin.changes).map(([label, values]) => (
                <p key={label}>
                  {label} · {values.join('、') || '无'}
                </p>
              ))}
              {item.plugin.grants.map((g) => (
                <p key={g.permissionCode}>
                  {g.permissionCode} → {g.roles.join('、')}
                </p>
              ))}
              {item.plugin.reviewedAt && (
                <p>
                  安全审查 · {item.plugin.reviewerName} · {new Date(item.plugin.reviewedAt).toLocaleString()} ·{' '}
                  {item.plugin.notes || '已通过'}
                </p>
              )}
              {own && (
                <Alert className="ib-notice" density="compact" tone="info">
                  {item.plugin.review
                    ? '职责分离（SoD）：申请人不能自审，需另一位安全管理员完成独立安全审查'
                    : '职责分离（SoD）：安全审查人不能同时批准安装'}
                </Alert>
              )}
            </section>
          )}
          {own && !item.plugin && (
            <Alert className="ib-notice" density="compact" tone="info">
              职责分离（SoD）：提出人不能确认自己的策略提议，需另一位安全管理员审批
            </Alert>
          )}
          {decide && (
            <>
              <label className="field-group" data-fasrun-form="">
                {policy ? '审批说明（可选）' : '评审说明（可选）'}
                <Textarea
                  embedded
                  className="field-input"
                  rows={3}
                  maxLength={policy ? 500 : 1000}
                  disabled={busy}
                  value={reason}
                  onChange={(e) => edit(e.target.value)}
                />
              </label>
              {error && (
                <Alert className="ib-danger" role="alert" density="compact" tone="danger">
                  {error}
                </Alert>
              )}
              <div className="ib-line">
                <Button variant="primary" disabled={own || busy} onClick={() => void submit('approve')}>
                  {item.plugin
                    ? item.plugin.review
                      ? '通过安全审查'
                      : '批准并安装'
                    : policy
                      ? '批准生效'
                      : '批准采纳'}
                </Button>
                <Button disabled={busy || own} onClick={() => void submit('reject')}>
                  驳回
                </Button>
              </div>
            </>
          )}
        </article>
      </div>
    </>
  );
}
