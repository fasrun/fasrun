// B19 Personal Settings 4-Tab Page (Profile, Roles & Permissions, Preferences, Connections & Notifications with <= 90d one-time PAT) (SF-8 T010, D-9, R-identity-008, TC-UI-005).
import { useState, type FormEvent } from 'react';
import {
  PageHeader,
  Descriptions,
  Input,
  Button,
  Card,
  Check,
  Copy,
  KeyRound,
  Moon,
  ShieldCheck,
  Sun,
  TabBar,
  TabularNumber,
  Terminal,
  type ResolvedTheme,
} from '@fasrun/ui';
import { pageStyles } from './personal-settings-styles.js';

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
  readonly externalLinks?: readonly {
    provider: string;
    status: string;
    externalUserId: string;
    externalUsername?: string | null;
  }[];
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
  externalLinks = [],
  roleSummary,
  effectivePermissions,
  theme,
  onToggleTheme,
  onLogout,
}: PersonalSettingsPageProps) {
  const bound = (kind: string) => {
    const account = externalLinks.find((l) => l.provider === kind && l.status === 'linked');
    return account?.externalUsername || account?.externalUserId || '未绑定';
  };
  const [activeTab, setActiveTab] = useState<SettingsTabKey>('profile');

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
    <div data-testid="page-personal-settings" className="personal-settings-page">
      <style>{pageStyles}</style>
      <PageHeader
        title="个人设置"
        subtitle={
          <>
            {orgName} · {memberDisplayName}（{memberEmail}）
          </>
        }
        actions={
          <div data-fasrun-page-actions="">
            <Button variant="danger" data-testid="settings-logout-btn" onClick={onLogout}>
              退出登录
            </Button>
          </div>
        }
      />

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
          <Descriptions
            columns={3}
            items={[
              { label: '姓名', value: memberDisplayName },
              { label: '工作邮箱', value: memberEmail },
              { label: '当前组织', value: orgName },
              {
                label: '身份同步源',
                value:
                  provider === 'local_admin'
                    ? '本地应急账号'
                    : provider === 'feishu'
                      ? '飞书'
                      : provider === 'slack'
                        ? 'Slack'
                        : '企业身份目录（只读）',
              },
              {
                label: provider === 'slack' ? 'Slack 账号' : '已绑定飞书账号',
                value: <code>{bound(provider === 'slack' ? 'slack' : 'feishu')}</code>,
              },
              { label: '已绑定 GitHub', value: <code>{bound('github')}</code> },
            ]}
          />
        </Card>
      ) : null}

      {activeTab === 'roles' ? (
        <Card
          title="我的角色与服务端有效权限（只读）"
          subtitle="界面可见性与接口授权统一由服务端 RBAC 实时计算"
          testId="settings-tab-roles"
        >
          <div className="personal-settings-sections">
            <div>
              <div className="personal-settings-caption">当前角色</div>
              <div className="personal-settings-role">{roleSummary}</div>
            </div>
            <div>
              <div className="personal-settings-caption">
                有效权限点（
                <TabularNumber value={effectivePermissions.size} /> 项）
              </div>
              <div className="personal-settings-permissions">
                {[...effectivePermissions].map((perm) => (
                  <span key={perm} className="personal-settings-permission">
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
          <div className="personal-settings-sections">
            <div className="personal-settings-preference">
              <div>
                <div className="personal-settings-heading">外观主题</div>
                <div className="personal-settings-hint">当前：{theme === 'light' ? '浅色模式' : '深色模式'}</div>
              </div>
              <Button variant="secondary" data-testid="settings-theme-toggle" onClick={onToggleTheme}>
                {theme === 'light' ? <Moon size={14} aria-hidden="true" /> : <Sun size={14} aria-hidden="true" />}
                <span>切换为{theme === 'light' ? '深色' : '浅色'}模式</span>
              </Button>
            </div>

            <div className="personal-settings-note">
              <p>请在个人中心的「通知」中管理邮件、飞书与静默时段。</p>
              <div className="personal-settings-details">
                <ShieldCheck size={14} aria-hidden="true" />
                <span>审批门禁与安全确认事件强制送达工作台收件箱，确保不遗漏。</span>
              </div>
            </div>
          </div>
        </Card>
      ) : null}

      {activeTab === 'connections' ? (
        <div data-testid="settings-tab-connections" className="personal-settings-page">
          <Card
            title="个人访问令牌（PAT · 最长 90 天）"
            subtitle="数据库仅保存令牌哈希，创建成功后明文仅展示一次；退出登录不会撤销有效 PAT"
          >
            <div className="personal-settings-sections">
              <form onSubmit={handleCreatePat} className="personal-settings-create" hidden={!!provider}>
                <div className="personal-settings-fields">
                  <label className="personal-settings-field">
                    <span>令牌名称</span>
                    <Input
                      type="text"
                      aria-label="令牌名称"
                      data-testid="pat-name-input"
                      placeholder="例如：CLI 脚本访问令牌"
                      value={patName}
                      onChange={(e) => setPatName(e.target.value)}
                    />
                  </label>
                  <label className="personal-settings-field">
                    <span>有效期（1–90 天）</span>
                    <Input
                      type="number"
                      aria-label="令牌有效期天数"
                      data-testid="pat-days-input"
                      value={patDays}
                      onChange={(e) => setPatDays(Number(e.target.value))}
                      className="personal-settings-mono"
                    />
                  </label>
                  <Button type="submit" variant="primary" data-testid="pat-create-btn">
                    <KeyRound size={14} aria-hidden="true" />
                    <span>创建令牌</span>
                  </Button>
                </div>

                {patError ? (
                  <div role="alert" data-testid="pat-error" className="personal-settings-error">
                    {patError}
                  </div>
                ) : null}
              </form>

              {createdPlaintextPat ? (
                <div role="status" data-testid="pat-plaintext-once-box" className="personal-settings-secret">
                  <div className="personal-settings-warning">
                    令牌明文仅显示一次，请立即复制保存（离开此页后无法再次查看）：
                  </div>
                  <div className="personal-settings-reveal">
                    <code data-testid="pat-plaintext-value" className="personal-settings-value">
                      {createdPlaintextPat}
                    </code>
                    <Button variant="secondary" data-testid="pat-copy-btn" onClick={() => setCopiedPat(true)}>
                      {copiedPat ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                      <span>{copiedPat ? '已复制' : '复制令牌'}</span>
                    </Button>
                  </div>
                  <div className="personal-settings-copy">
                    <Terminal size={13} aria-hidden="true" />
                    <span>命令行用法：fasrun auth login --token {createdPlaintextPat}</span>
                  </div>
                </div>
              ) : null}

              <div className="personal-settings-list">
                {pats.map((p) => (
                  <div key={p.id} data-testid={`pat-row-${p.id}`} className="personal-settings-row">
                    <div className="personal-settings-name">
                      <strong>{p.name}</strong> <code className="personal-settings-hint">{p.tokenPrefix}…</code>
                      <div className="personal-settings-meta">
                        范围：{p.scopes.join(', ')} · 到期：{p.expiresAt}
                      </div>
                    </div>
                    {p.revoked ? (
                      <span className="personal-settings-hint">已吊销</span>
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
            <div className="personal-settings-list">
              {clients.map((c) => (
                <div key={c.id} data-testid={`client-row-${c.id}`} className="personal-settings-row">
                  <div className="personal-settings-name">
                    <strong>{c.clientName}</strong>{' '}
                    <span className="personal-settings-meta">({c.clientType.toUpperCase()})</span>
                    <div className="personal-settings-meta">
                      权限：{c.scopes.join(', ')} · 最近使用：{c.lastUsedAt}
                    </div>
                  </div>
                  {c.revoked ? (
                    <span className="personal-settings-hint">已撤销</span>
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
