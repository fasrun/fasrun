import { Button } from '@fasrun/ui';
import { useState } from 'react';

export interface GovernanceProposal {
  kind: 'security_policy' | 'knowledge_change';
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
  item.kind === 'security_policy' ? '安全策略确认' : '知识变更';
export function ownSecurityProposal(item: GovernanceProposal, memberId?: string, actorName?: string) {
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
    if (busy || !decide || (decision === 'approve' && own)) return;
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
            <button type="button" onClick={() => navigate(item.targetPath)}>
              {policy ? '前往安全策略 ↗' : '前往知识与工作流 ↗'}
            </button>
          </div>
        )}
      </header>
      <div className="ib-scroll">
        <article>
          <h1>{item.title}</h1>
          <div>作用域 · {item.scopeLabel}</div>
          <div>
            提出人 · {item.proposedBy} {Number.isFinite(date.getTime()) && <small> · {date.toLocaleString()}</small>}
          </div>
          <div className="ib-block">
            <strong>{policy ? '规则内容' : '变更摘要'}</strong>
            <p className="ib-block-reason" style={{ whiteSpace: 'pre-wrap' }}>
              {item.summary}
            </p>
          </div>
          {own && (
            <div className="ib-notice">职责分离（SoD）：提出人不能确认自己的策略提议，需另一位安全管理员审批</div>
          )}
          {decide && (
            <>
              <label className="field-group" data-fasrun-form="">
                {policy ? '审批说明（可选）' : '评审说明（可选）'}
                <textarea
                  className="field-input"
                  rows={3}
                  maxLength={policy ? 500 : 1000}
                  disabled={busy}
                  value={reason}
                  onChange={(e) => edit(e.target.value)}
                />
              </label>
              {error && (
                <div className="ib-danger" role="alert">
                  {error}
                </div>
              )}
              <div className="ib-line">
                <Button variant="primary" disabled={own || busy} onClick={() => void submit('approve')}>
                  {policy ? '批准生效' : '批准采纳'}
                </Button>
                <Button disabled={busy} onClick={() => void submit('reject')}>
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
