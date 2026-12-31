import { FeishuGroupSettings } from './FeishuGroupSettings.js';
import { useState } from 'react';
import { Button, Input, Select, SlideOverDrawer } from '@fasrun/ui';
import type { AutomationApi, Catalog } from './AutomationPanel.js';
import { sourceInfo, sourceReady, type Source } from './ProactiveOverview.js';
import type { ProactiveNotify, Run } from './proactive-shared.js';

interface SourceProps {
  api: AutomationApi;
  source: Source;
  data: Pick<Catalog, 'sources' | 'repos'>;
  busy: boolean;
  run: Run;
  notify: ProactiveNotify | undefined;
  onNavigate: ((path: string) => void) | undefined;
  close: () => void;
}

function generateSecret() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function EventSourceDrawer({
  api,
  source,
  data: { sources, repos },
  busy,
  run,
  notify,
  onNavigate,
  close,
}: SourceProps) {
  const [name, description] = sourceInfo[source];
  const detail = sources?.details?.[source];
  const ready = sourceReady(sources, source);
  const [repo, setRepo] = useState(repos[0]?.repo ?? '');
  const [secret, setSecret] = useState('');
  const [revealed, reveal] = useState(false);
  const [notice, setNotice] = useState('');
  const { canManageIntegrations, createAlertWebhook, teamId } = api;
  const feishu = source === 'feishu';
  const canConfigure = canManageIntegrations || (feishu && api.admin);
  const path = (feishu ? '/admin/accounts' : '/admin/integrations') + '?org=' + encodeURIComponent(api.orgId);
  const contact = feishu
    ? '请联系组织管理员前往「组织配置 → 账号集成」配置飞书'
    : '请联系组织管理员前往「组织配置 → 系统集成」配置';
  async function register(form: HTMLFormElement) {
    if (busy || !canManageIntegrations || !createAlertWebhook || !repos.some((r) => r.repo === repo)) return;
    const fields = new FormData(form);
    const name = fields.get('name');
    const project = fields.get('project');
    if (typeof name !== 'string' || !name.trim() || secret.trim().length < 16) return;
    const payload = {
      name: name.trim(),
      repo,
      teamId,
      ...(typeof project === 'string' && project.trim() ? { project: project.trim() } : {}),
      webhookSecret: secret.trim(),
    };
    if (await run(() => createAlertWebhook(payload), '告警 Webhook 已注册')) {
      form.reset();
      setSecret('');
      reveal(false);
      setNotice('');
    }
  }
  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      if (notify) notify(label + '已复制', 'success');
      else setNotice(label + '已复制');
    } catch {
      const message = '无法访问剪贴板，请手动复制' + label;
      if (notify) notify(message, 'error');
      else setNotice(message);
    }
  }
  return (
    <SlideOverDrawer title={'事件源详情 · ' + name} size="md" onClose={close} closeDisabled={busy}>
      <div className="pw-form">
        <dl className="pw-detail">
          <dt>连接状态</dt>
          <dd>{ready ? '已连接' : '未就绪'}</dd>
          {detail?.reason && <dd>{detail.reason}</dd>}
          <dt>{feishu ? '功能范围' : '支持事件'}</dt>
          <dd>{description}</dd>
          {!feishu && (
            <>
              <dt>回调配置</dt>
              <dd>将回调路径附加到 Portal 的公网 HTTPS 地址，使用 POST 发送 JSON 事件。</dd>
              {source === 'github' && (
                <dd>
                  在 GitHub 订阅 Issues、Dependabot alerts、Code scanning alerts、Workflow runs 与 Check runs，格式选择
                  application/json。
                </dd>
              )}
              {source === 'jira' && <dd>在 Jira 中订阅工单事件，并填写与连接器相同的 Webhook 密钥。</dd>}
              <dd>
                使用 HMAC-SHA256 对原始请求体签名，签名头为 X-Hub-Signature-256
                {source === 'alert' && ' 或 Sentry-Hook-Signature'}。
              </dd>
            </>
          )}
        </dl>
        {detail?.webhookUrls?.map((hook) => (
          <section className="pw-box pw-form" key={hook.url + '#' + hook.repo}>
            <div className="pw-line">
              <strong>{hook.name}</strong>
              {hook.repo && <span>{hook.repo}</span>}
              <Button type="button" size="sm" onClick={() => void copy(hook.url, '回调路径')}>
                复制回调路径
              </Button>
            </div>
            <code>{hook.url}</code>
          </section>
        ))}
        {notice && <small role="status">{notice}</small>}
        {feishu && detail?.appConnected ? (
          <FeishuGroupSettings groups={detail.groups ?? []} repos={repos} api={api} busy={busy} run={run} />
        ) : source !== 'alert' ? (
          canConfigure ? (
            <a
              href={path}
              onClick={(event) => {
                if (onNavigate && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
                  event.preventDefault();
                  onNavigate(path);
                }
              }}
            >
              {feishu ? '前往账号集成（飞书）↗' : '前往系统集成配置 ↗'}
            </a>
          ) : (
            <p>{contact}</p>
          )
        ) : (
          <>
            {!repos.length && <p>请先前往「代码仓库」绑定团队仓库。</p>}
            {!canManageIntegrations || !createAlertWebhook ? (
              <p>请联系组织管理员为当前团队注册告警 Webhook。</p>
            ) : (
              repos.length > 0 && (
                <form
                  className="pw-form pw-box"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void register(event.currentTarget);
                  }}
                >
                  <strong>新增告警 Webhook</strong>
                  <label>
                    名称
                    <Input name="name" required pattern=".*\S.*" maxLength={120} disabled={busy} />
                  </label>
                  <label>
                    目标仓库
                    <Select value={repo} onValueChange={setRepo} disabled={busy}>
                      {repos.map((r) => (
                        <option key={r.id} value={r.repo}>
                          {r.repo}
                        </option>
                      ))}
                    </Select>
                  </label>
                  <label>
                    外部项目标识（选填）
                    <Input name="project" maxLength={240} disabled={busy} />
                  </label>
                  <label>
                    HMAC 签名密钥
                    <Input
                      type={revealed ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      minLength={16}
                      maxLength={4096}
                      value={secret}
                      onChange={(e) => setSecret(e.target.value)}
                      disabled={busy}
                      placeholder="至少 16 个字符"
                    />
                  </label>
                  <div className="pw-line">
                    <Button type="button" size="sm" disabled={busy} onClick={() => setSecret(generateSecret())}>
                      随机生成密钥
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={!secret.trim()}
                      onClick={() => void copy(secret.trim(), '签名密钥')}
                    >
                      复制密钥
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={!secret || busy}
                      aria-pressed={revealed}
                      onClick={() => reveal(!revealed)}
                    >
                      {revealed ? '隐藏密钥' : '显示密钥'}
                    </Button>
                  </div>
                  <small>仅展示本次，请妥善保存至 Sentry/监控系统。</small>
                  <div>
                    <Button
                      variant="primary"
                      type="submit"
                      disabled={busy || secret.trim().length < 16 || !repos.some((r) => r.repo === repo)}
                    >
                      注册告警 Webhook
                    </Button>
                  </div>
                </form>
              )
            )}
          </>
        )}
      </div>
    </SlideOverDrawer>
  );
}
