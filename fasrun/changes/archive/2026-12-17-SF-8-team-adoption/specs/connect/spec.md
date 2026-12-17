## ADDED Requirements

### Requirement: R-connect-008 Jira Cloud 第二个工单系统适配、JiraSimulator 与外部接入管理
`connect` 插件必须提供第二个工单系统适配模块 `@fasrun/plugin-connect-backend-module-jira` 及 `@fasrun/test-utils` 工单系统模拟器 `JiraSimulator`（严禁自动化测试触及真实 Jira 环境）：Jira 适配模块运行于零数据库的 `FASRUN-CONNECT-SVC`，凭据（API Token / Webhook Secret）采用 AES-256-GCM 信封加密存储且永不离开接入网关；支持将 Jira Cloud Issue、评论与状态变更映射为统一工单与讨论模型（支持可配置字段映射与各团队状态对应），通过收件箱按投递标识幂等接收 Webhook、通过带幂等键的对外写回向 Jira 评论与流转状态、并接入每 15 分钟定时对账补漏；Jira 工单正文与评论必须强制标记为不可信数据引用，混入提示注入指令时绝不改变控制流结构或触发越权操作；同时提供外部系统接入状态查询/健康检查与 MCP 预登记客户端（OAuth 客户端登记与停用）管理接口（支撑 C9）。
#### Scenario: R-connect-008.S1 Jira Cloud 工单受理、字段状态映射、幂等写回与定时对账
- GIVEN 已通过 `JiraSimulator` 在 `FASRUN-CONNECT-SVC` 登记信封加密的 Jira Cloud 接入并配置团队状态映射
- WHEN Jira 工单指派给 Fasrun、重复投递同一 Webhook、写回进度评论并模拟丢弃一条状态更新 Webhook 后执行定时对账
- THEN 统一工单模型准确映射字段与状态且重复 Webhook 被幂等忽略；对外写回带幂等键不产生重复评论；定时对账自动补齐丢失状态事件
#### Scenario: R-connect-008.S2 Jira 工单混入注入指令被隔离且未登记 MCP 客户端被拒签
- GIVEN 一张正文含提示注入指令的 Jira 工单，以及一个已停用或未在 C9 登记的 MCP 客户端
- WHEN 处理该 Jira 工单并由未登记 MCP 客户端尝试获取令牌
- THEN Jira 工单正文仅作为不可信数据引用传递、控制流结构与正常工单一致且零越权动作；未登记或已停用的 MCP 客户端取不到有效令牌并记入审计
