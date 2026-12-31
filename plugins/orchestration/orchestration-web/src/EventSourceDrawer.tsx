import { FeishuGroupSettings } from './FeishuGroupSettings.js';
import { useState } from 'react';
import { Button, SlideOverDrawer } from '@fasrun/ui';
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
  close: () => void;
}

export function EventSourceDrawer({ api, source, data: { sources, repos }, busy, run, notify, close }: SourceProps) {
  const [name, description] = sourceInfo[source];
  const detail = sources?.details?.[source];
  const ready = sourceReady(sources, source);
  const [notice, setNotice] = useState('');
  const feishu = source === 'feishu';
  const canConfigure = api.canManageIntegrations || (feishu && api.admin);
  const owner = feishu ? '账号集成' : '系统集成';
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
    <SlideOverDrawer title={'信号详情 · ' + name} size="md" onClose={close} closeDisabled={busy}>
      <div className="pw-form">
        <p>复用组织「系统集成」与「账号集成」连接，团队按需接收并配置过滤规则。</p>
        <dl className="pw-detail">
          {feishu && (
            <>
              <dt>组织飞书</dt>
              <dd>{detail?.appConnected ? '已连接' : '未连接'}</dd>
            </>
          )}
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
        ) : (
          !ready && (
            <p>
              {canConfigure ? '请在组织' : '请联系组织管理员在组织'}「{owner}」中
              {source === 'alert'
                ? '为本团队的仓库注册告警 Webhook。'
                : feishu
                  ? '配置飞书应用。'
                  : '检查连接器和 Webhook 签名密钥。'}
            </p>
          )
        )}
      </div>
    </SlideOverDrawer>
  );
}
