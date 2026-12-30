# 主动工作事件接入与试跑

先将团队接收模式设为「观察」，在「主动工作规则」里选择仓库与来源。三组条件共用 32 条上限，支持事件字段、标签、标题、来源、仓库、置信度和指纹。启用「任一满足」后至少要命中其中一条。任一排除条件命中就跳过。首次给旧规则追加排除条件时，系统会把原有标签和字段保留在「全部满足」。

## 事件来源

- GitHub 连接器需要绑定团队仓库。在 GitHub 端订阅 Issues、Dependabot alerts、Code scanning alerts、Workflow runs 或 Check runs。只有默认分支失败才作为主干 CI 事件。Fasrun 工作分支继续走原 PR 续修流程。
- Jira 接入可选填 `teamId` 和 `botAccountId`。组件名、仓库短名或 `repo:组织/仓库` 标签可以帮助定位仓库。无明确提示时按命中规则的优先级选择，最高分并列时返回未匹配。指派人的 Jira 账号要已关联当前组织的在职成员，并具有目标团队创建工作权限。
- 飞书群只进入观察队列。
- 告警接入由具有 `integration.manage` 权限的管理员调用 `POST /api/connect/v1/integrations/alert`。请求包含 `name`、`teamId`、`repo` 和至少 16 字符的 `webhookSecret`，可选填 `project` 限制来源项目。仓库必须属于指定团队。密钥请通过安全通道传递。

将发送地址设为 `/webhooks/alert/{orgId}/{integrationId}`，其中接入 ID 使用注册返回的 `id`。经门户转发时需配置 `FASRUN_PORTAL_CONNECT_URL` 或 `FASRUN_CORE_CONNECT_URL`。发送 JSON 时对原始请求体计算 HMAC-SHA256，使用 `X-Hub-Signature-256: sha256=<hex>` 或 `Sentry-Hook-Signature: <hex>`。支持 Sentry 的 `data.event`、`data.issue` 和普通 JSON，例如

```json
{
  "title": "支付接口超时",
  "severity": "high",
  "project": "payments",
  "culprit": "checkout",
  "fingerprint": "checkout-timeout",
  "eventId": "event-1242"
}
```

相同原文的重投按一次入箱。不同事件应有不同的事件 ID，同一故障保留相同指纹。

## 对账和回放

Connect 启动时对已启用对账的健康 GitHub、Jira 连接器执行一次同步，此后默认每 15 分钟同步 GitHub 未关闭工单及 Jira 更新。可通过 `FASRUN_RECONCILIATION_INTERVAL_MS` 调整周期（至少 1000 毫秒），设置 `FASRUN_RECONCILIATION_ENABLED=false` 可关闭定时任务。安全告警和 CI 失败由 Webhook 推送。

「Dry-Run 回放试跑」使用最近 7 天内最多 200 条团队样本，显示最近 20 条命中明细。结果假设启用自动模式，按事件发生时间模拟冷却和滚动 24 小时配额，并参考当前预算。实际执行还要通过实时接收模式、待决定水位、仓库归属与预授权检查。试跑不会修改规则、观察记录或工作。

默认仅自动接收高置信度事件，冷却 24 小时，每条规则每 24 小时最多自动创建 20 项工作。普通工单默认为中置信度。建议先查看试跑结果，再决定是否放宽门槛。
