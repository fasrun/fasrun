// B7 Assistant Placeholder Drawer per 2.19 & D-8 (SF-7 T008).
import { Button, Sparkles, X } from '@fasrun/ui';

export interface AssistantPlaceholderDrawerProps {
  readonly open: boolean;
  readonly currentPageTitle: string;
  readonly onClose: () => void;
}

export function AssistantPlaceholderDrawer({ open, currentPageTitle, onClose }: AssistantPlaceholderDrawerProps) {
  if (!open) return null;

  return (
    <aside
      role="dialog"
      aria-label="Fasrun 助手"
      data-testid="assistant-placeholder-drawer"
      style={{
        position: 'fixed',
        top: 0,
        right: 0,
        bottom: 0,
        zIndex: 90,
        width: '360px',
        maxWidth: '92vw',
        borderLeft: '1px solid var(--fasrun-color-border)',
        backgroundColor: 'var(--fasrun-color-surface)',
        boxShadow: '-8px 0 28px rgba(15, 23, 42, 0.16)',
        display: 'grid',
        gridTemplateRows: 'auto 1fr auto',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '12px 16px',
          borderBottom: '1px solid var(--fasrun-color-border)',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 600, fontSize: '14px' }}>
          <Sparkles size={16} aria-hidden="true" />
          <span>Fasrun 助手</span>
        </span>
        <Button variant="ghost" aria-label="关闭助手抽屉" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </Button>
      </div>

      <div style={{ padding: '20px 16px', display: 'grid', gap: '12px', alignContent: 'start' }}>
        <div
          style={{
            padding: '14px',
            borderRadius: 'var(--fasrun-radius-md)',
            border: '1px solid var(--fasrun-color-border)',
            backgroundColor: 'var(--fasrun-color-warning-bg)',
            color: 'var(--fasrun-color-warning)',
            fontSize: '13px',
            fontWeight: 600,
          }}
        >
          需要平台管理员接入模型网关
        </div>
        <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-secondary)', lineHeight: 1.6 }}>
          当前页面情境：{currentPageTitle}
          。接入模型网关后，助手将代表当前登录成员在授权范围内解答进展、检索规格并草拟变更提议；所有修改类操作均先展示确认卡片，并在审计记录中标明「经助手」。
        </p>
      </div>

      <div
        style={{
          padding: '12px 16px',
          borderTop: '1px solid var(--fasrun-color-border)',
          fontSize: '12px',
          color: 'var(--fasrun-color-text-muted)',
        }}
      >
        权限边界：严格受当前用户有效权限与内容排除约束
      </div>
    </aside>
  );
}
