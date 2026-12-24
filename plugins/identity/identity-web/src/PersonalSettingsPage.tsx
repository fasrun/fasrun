// B19 Personal Settings 4-Tab Page (Profile, Roles & Permissions, Preferences, Connections & Notifications with <= 90d one-time PAT) (SF-8 T010, D-9, R-identity-008, TC-UI-005).
import { useState, type FormEvent } from 'react';
import {
  Button,
  Card,
  Check,
  Copy,
  KeyRound,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  TabBar,
  TabularNumber,
  Terminal,
  type ResolvedTheme,
} from '@fasrun/ui';

export interface PersonalPatView {
  readonly id: string;
  readonly name: string;
  readonly tokenPrefix: string;
  readonly scopes: readonly string[];
  readonly expiresAt: string;
  readonly createdAt: string;
  readonly revoked: boolean;
}

export interface AuthorizedClientView {
  readonly id: string;
  readonly clientName: string;
  readonly clientType: 'cli' | 'mcp';
  readonly scopes: readonly string[];
  readonly lastUsedAt: string;
  readonly revoked: boolean;
}

export interface PersonalSettingsPageProps {
  readonly orgName: string;
  readonly memberDisplayName: string;
  readonly memberEmail: string;
  readonly provider?: 'feishu' | 'slack' | 'local_admin';
  readonly roleSummary: string;
  readonly effectivePermissions: ReadonlySet<string>;
  readonly theme: ResolvedTheme;
  readonly onToggleTheme: () => void;
  readonly onLogout: () => void;
}

type SettingsTabKey = 'profile' | 'roles' | 'preferences' | 'connections';

const INITIAL_PATS: readonly PersonalPatView[] = [
  {
    id: 'pat_01J0XINGHE0000000000000001',
    name: 'MacBook CLI 日常开发令牌',
    tokenPrefix: 'fasrun_pat_8f3a',
    scopes: ['work.view', 'work.create', 'work.answer'],
    expiresAt: '2026-08-20',
    createdAt: '2026-05-22',
    revoked: false,
  },
];

const INITIAL_CLIENTS: readonly AuthorizedClientView[] = [
  {
    id: 'acl_01J0XINGHE0000000000000001',
    clientName: 'Cursor MCP (星河研发版)',
    clientType: 'mcp',
    scopes: ['work.view', 'work.create'],
    lastUsedAt: '2026-06-01 09:15',
    revoked: false,
  },
  {
    id: 'acl_01J0XINGHE0000000000000002',
    clientName: 'Fasrun Dev CLI',
    clientType: 'cli',
    scopes: ['work.view', 'work.create', 'work.answer'],
    lastUsedAt: '2026-06-01 08:40',
    revoked: false,
  },
];

export function PersonalSettingsPage({
  orgName,
  memberDisplayName,
  memberEmail,
  provider,
  roleSummary,
  effectivePermissions,
  theme,
  onToggleTheme,
  onLogout,
}: PersonalSettingsPageProps) {
  const [activeTab, setActiveTab] = useState<SettingsTabKey>('profile');
  const [feishuNotify, setFeishuNotify] = useState(true);
  const [emailNotify, setEmailNotify] = useState(true);
  const [prefSaved, setPrefSaved] = useState(false);

  // PAT state (<= 90 days, plaintext shown ONCE on creation)
  const [pats, setPats] = useState<readonly PersonalPatView[]>(provider ? [] : INITIAL_PATS);
  const [clients, setClients] = useState<readonly AuthorizedClientView[]>(provider ? [] : INITIAL_CLIENTS);
  const [patName, setPatName] = useState('');
  const [patDays, setPatDays] = useState(30);
  const [patError, setPatError] = useState<string | null>(null);
  const [createdPlaintextPat, setCreatedPlaintextPat] = useState<string | null>(null);
  const [copiedPat, setCopiedPat] = useState(false);

  const handleCreatePat = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = patName.trim();
    if (!trimmed) {
      setPatError('请填写个人访问令牌名称。');
      return;
    }
    if (!Number.isInteger(patDays) || patDays < 1 || patDays > 90) {
      setPatError('个人访问令牌有效期必须为 1 至 90 天（不可超过组织 90 天上限）。');
      return;
    }
    setPatError(null);
    const suffix = Math.random().toString(16).slice(2, 10);
    const plaintext = `fasrun_pat_${suffix}_${Date.now().toString(36)}`;
    const expiresDate = new Date(Date.now() + patDays * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const nextPat: PersonalPatView = {
      id: `pat_${suffix}`,
      name: trimmed,
      tokenPrefix: plaintext.slice(0, 15),
      scopes: ['work.view', 'work.create'],
      expiresAt: expiresDate,
      createdAt: new Date().toISOString().slice(0, 10),
      revoked: false,
    };
    setPats((prev) => [nextPat, ...prev]);
    setCreatedPlaintextPat(plaintext);
    setCopiedPat(false);
    setPatName('');
  };

  const handleRevokePat = (patId: string) => {
    setPats((prev) => prev.map((p) => (p.id === patId ? { ...p, revoked: true } : p)));
  };

  const handleRevokeClient = (clientId: string) => {
    setClients((prev) => prev.map((c) => (c.id === clientId ? { ...c, revoked: true } : c)));
  };

  return (
    <div data-testid="page-personal-settings" style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
      <header
        data-fasrun-page-actions=""
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div>
          <h1
            style={{
              margin: 0,
              fontSize: '20px',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <Settings size={20} aria-hidden="true" />
            <span>个人设置</span>
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--fasrun-color-text-secondary)' }}>
            {orgName} · {memberDisplayName}（{memberEmail}）
          </p>
        </div>
        <Button variant="danger" data-testid="settings-logout-btn" onClick={onLogout}>
          退出登录
        </Button>
      </header>

      <TabBar
        label="个人设置四页导航"
        activeKey={activeTab}
        onSelect={(key) => {
          setActiveTab(key as SettingsTabKey);
          if (key !== 'connections') setCreatedPlaintextPat(null);
        }}
        tabs={[
          { key: 'profile', label: '个人资料' },
          { key: 'roles', label: '角色与权限' },
          { key: 'preferences', label: '偏好' },
          { key: 'connections', label: '连接与通知', badgeCount: pats.filter((p) => !p.revoked).length },
        ]}
      />

      {activeTab === 'profile' ? (
        <Card
          title="个人资料（身份源同步 · 只读）"
          subtitle={provider ? '账号信息由登录服务维护' : '由企业 OIDC 身份目录同步维护，页面内不支持自助修改'}
          testId="settings-tab-profile"
        >
          <dl
            style={{
              margin: 0,
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '14px',
              fontSize: '13px',
            }}
          >
            <div>
              <dt style={dtStyle}>姓名</dt>
              <dd style={ddStyle}>{memberDisplayName}</dd>
            </div>
            <div>
              <dt style={dtStyle}>工作邮箱</dt>
              <dd style={ddStyle}>{memberEmail}</dd>
            </div>
            <div>
              <dt style={dtStyle}>当前组织</dt>
              <dd style={ddStyle}>{orgName}</dd>
            </div>
            <div>
              <dt style={dtStyle}>身份同步源</dt>
              <dd style={ddStyle}>
                {provider === 'local_admin'
                  ? '本地应急账号'
                  : provider === 'feishu'
                    ? '飞书'
                    : provider === 'slack'
                      ? 'Slack'
                      : '企业 OIDC / SCIM（只读）'}
              </dd>
            </div>
            <div>
              <dt style={dtStyle}>{provider === 'slack' ? 'Slack 账号' : '已绑定飞书账号'}</dt>
              <dd style={{ ...ddStyle, fontFamily: 'var(--fasrun-font-mono)' }}>
                {provider ? (provider !== 'local_admin' ? '已绑定' : '未绑定') : 'ou_xinghe_linked_01'}
              </dd>
            </div>
            <div>
              <dt style={dtStyle}>已绑定 GitHub</dt>
              <dd style={{ ...ddStyle, fontFamily: 'var(--fasrun-font-mono)' }}>{provider ? '—' : '@xinghe-dev'}</dd>
            </div>
          </dl>
        </Card>
      ) : null}

      {activeTab === 'roles' ? (
        <Card
          title="我的角色与服务端有效权限（只读）"
          subtitle="界面可见性与接口授权统一由服务端 RBAC 实时计算"
          testId="settings-tab-roles"
        >
          <div style={{ display: 'grid', gap: '14px' }}>
            <div>
              <div style={dtStyle}>当前角色</div>
              <div style={{ marginTop: '4px', fontSize: '14px', fontWeight: 600 }}>{roleSummary}</div>
            </div>
            <div>
              <div style={dtStyle}>
                有效权限点（
                <TabularNumber value={effectivePermissions.size} /> 项）
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
                {[...effectivePermissions].map((perm) => (
                  <span
                    key={perm}
                    style={{
                      padding: '3px 8px',
                      borderRadius: 'var(--fasrun-radius-full)',
                      backgroundColor: 'var(--fasrun-color-surface-elevated)',
                      border: '1px solid var(--fasrun-color-border)',
                      fontFamily: 'var(--fasrun-font-mono)',
                      fontSize: '12px',
                    }}
                  >
                    {perm}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </Card>
      ) : null}

      {activeTab === 'preferences' ? (
        <Card
          title="界面主题与通知偏好"
          subtitle="主题即时生效；关键人工确认门禁通知为强制送达，不可关闭"
          testId="settings-tab-preferences"
        >
          <div style={{ display: 'grid', gap: '14px' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px',
              }}
            >
              <div>
                <div style={{ fontWeight: 600, fontSize: '13px' }}>外观主题</div>
                <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>
                  当前：{theme === 'light' ? '浅色模式' : '深色模式'}
                </div>
              </div>
              <Button variant="secondary" data-testid="settings-theme-toggle" onClick={onToggleTheme}>
                {theme === 'light' ? <Moon size={14} aria-hidden="true" /> : <Sun size={14} aria-hidden="true" />}
                <span>切换为{theme === 'light' ? '深色' : '浅色'}模式</span>
              </Button>
            </div>

            <div
              style={{
                display: 'grid',
                gap: '8px',
                paddingTop: '8px',
                borderTop: '1px solid var(--fasrun-color-border)',
              }}
            >
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px' }}>
                <input
                  type="checkbox"
                  checked={feishuNotify}
                  onChange={(e) => {
                    setFeishuNotify(e.target.checked);
                    setPrefSaved(true);
                  }}
                />
                <span>接收飞书卡片待办与执行进展通知</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px' }}>
                <input
                  type="checkbox"
                  checked={emailNotify}
                  onChange={(e) => {
                    setEmailNotify(e.target.checked);
                    setPrefSaved(true);
                  }}
                />
                <span>接收工作完成与每日摘要邮件</span>
              </label>
              <div
                style={{
                  fontSize: '12px',
                  color: 'var(--fasrun-color-text-muted)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <ShieldCheck size={14} aria-hidden="true" />
                <span>审批门禁与安全确认事件强制送达工作台收件箱，确保不遗漏。</span>
              </div>
              {prefSaved ? (
                <div
                  role="status"
                  data-testid="settings-pref-saved"
                  style={{ fontSize: '12px', color: 'var(--fasrun-color-success)', fontWeight: 600 }}
                >
                  个人偏好已保存。
                </div>
              ) : null}
            </div>
          </div>
        </Card>
      ) : null}

      {activeTab === 'connections' ? (
        <div data-testid="settings-tab-connections" style={{ display: 'grid', gap: 'var(--fasrun-space-4)' }}>
          <Card
            title="个人访问令牌（PAT · 最长 90 天）"
            subtitle="数据库仅保存令牌哈希，创建成功后明文仅展示一次；退出登录不会撤销有效 PAT"
          >
            <div style={{ display: 'grid', gap: '14px' }}>
              <form onSubmit={handleCreatePat} style={{ display: provider ? 'none' : 'grid', gap: '10px' }}>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(0, 1fr) 160px auto',
                    gap: '8px',
                    alignItems: 'end',
                  }}
                >
                  <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
                    <span>令牌名称</span>
                    <input
                      type="text"
                      aria-label="令牌名称"
                      data-testid="pat-name-input"
                      placeholder="例如：CLI 脚本访问令牌"
                      value={patName}
                      onChange={(e) => setPatName(e.target.value)}
                      style={inputStyle}
                    />
                  </label>
                  <label style={{ display: 'grid', gap: '4px', fontSize: '12px' }}>
                    <span>有效期（1–90 天）</span>
                    <input
                      type="number"
                      aria-label="令牌有效期天数"
                      data-testid="pat-days-input"
                      value={patDays}
                      onChange={(e) => setPatDays(Number(e.target.value))}
                      style={{ ...inputStyle, fontFamily: 'var(--fasrun-font-mono)' }}
                    />
                  </label>
                  <Button type="submit" variant="primary" data-testid="pat-create-btn">
                    <KeyRound size={14} aria-hidden="true" />
                    <span>创建令牌</span>
                  </Button>
                </div>

                {patError ? (
                  <div
                    role="alert"
                    data-testid="pat-error"
                    style={{
                      padding: '8px 10px',
                      borderRadius: 'var(--fasrun-radius-sm)',
                      backgroundColor: 'var(--fasrun-color-danger-bg)',
                      color: 'var(--fasrun-color-danger)',
                      fontSize: '12px',
                      fontWeight: 600,
                    }}
                  >
                    {patError}
                  </div>
                ) : null}
              </form>

              {createdPlaintextPat ? (
                <div
                  role="status"
                  data-testid="pat-plaintext-once-box"
                  style={{
                    padding: '12px',
                    borderRadius: 'var(--fasrun-radius-md)',
                    border: '1px solid var(--fasrun-color-accent)',
                    backgroundColor: 'var(--fasrun-color-warning-bg)',
                    display: 'grid',
                    gap: '8px',
                  }}
                >
                  <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--fasrun-color-warning)' }}>
                    令牌明文仅显示一次，请立即复制保存（离开此页后无法再次查看）：
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <code
                      data-testid="pat-plaintext-value"
                      style={{ fontFamily: 'var(--fasrun-font-mono)', fontSize: '12px', wordBreak: 'break-all' }}
                    >
                      {createdPlaintextPat}
                    </code>
                    <Button variant="secondary" data-testid="pat-copy-btn" onClick={() => setCopiedPat(true)}>
                      {copiedPat ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                      <span>{copiedPat ? '已复制' : '复制令牌'}</span>
                    </Button>
                  </div>
                  <div
                    style={{
                      fontSize: '12px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      fontFamily: 'var(--fasrun-font-mono)',
                    }}
                  >
                    <Terminal size={13} aria-hidden="true" />
                    <span>命令行用法：fasrun auth login --token {createdPlaintextPat}</span>
                  </div>
                </div>
              ) : null}

              <div style={{ display: 'grid', gap: '8px' }}>
                {pats.map((p) => (
                  <div
                    key={p.id}
                    data-testid={`pat-row-${p.id}`}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '8px',
                      padding: '10px 12px',
                      borderRadius: 'var(--fasrun-radius-md)',
                      border: '1px solid var(--fasrun-color-border)',
                    }}
                  >
                    <div style={{ fontSize: '13px' }}>
                      <strong>{p.name}</strong>{' '}
                      <code style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>
                        {p.tokenPrefix}…
                      </code>
                      <div style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)' }}>
                        范围：{p.scopes.join(', ')} · 到期：{p.expiresAt}
                      </div>
                    </div>
                    {p.revoked ? (
                      <span style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>已吊销</span>
                    ) : (
                      <Button
                        variant="secondary"
                        data-testid={`pat-revoke-${p.id}`}
                        onClick={() => handleRevokePat(p.id)}
                      >
                        吊销
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </Card>

          <Card
            title="已授权客户端（CLI / MCP）与会话说明"
            subtitle="退出登录仅清除浏览器 OIDC 会话，不会撤销下方已授权客户端或已签发 PAT"
          >
            <div style={{ display: 'grid', gap: '8px' }}>
              {clients.map((c) => (
                <div
                  key={c.id}
                  data-testid={`client-row-${c.id}`}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '8px',
                    padding: '10px 12px',
                    borderRadius: 'var(--fasrun-radius-md)',
                    border: '1px solid var(--fasrun-color-border)',
                  }}
                >
                  <div style={{ fontSize: '13px' }}>
                    <strong>{c.clientName}</strong>{' '}
                    <span style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)' }}>
                      ({c.clientType.toUpperCase()})
                    </span>
                    <div style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)' }}>
                      权限：{c.scopes.join(', ')} · 最近使用：{c.lastUsedAt}
                    </div>
                  </div>
                  {c.revoked ? (
                    <span style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)' }}>已撤销</span>
                  ) : (
                    <Button variant="secondary" onClick={() => handleRevokeClient(c.id)}>
                      撤销授权
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </Card>
        </div>
      ) : null}
    </div>
  );
}

const dtStyle: React.CSSProperties = {
  fontSize: '11px',
  fontWeight: 600,
  color: 'var(--fasrun-color-text-muted)',
};

const ddStyle: React.CSSProperties = {
  margin: '4px 0 0',
  fontWeight: 600,
  color: 'var(--fasrun-color-text-primary)',
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '7px 10px',
  borderRadius: 'var(--fasrun-radius-md)',
  border: '1px solid var(--fasrun-color-border)',
  backgroundColor: 'var(--fasrun-color-surface)',
  color: 'var(--fasrun-color-text-primary)',
  fontSize: '13px',
};
