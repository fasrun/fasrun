# entry

入口与交互：开放 API、MCP 入口、待办事项与通知（技术方案 2.1、2.12）。需求条目与场景的写法与规格增量相同（SF-1 D-12）。

## Requirements

### Requirement: R-entry-001 统一资源化 HTTP 接口、RFC 9457 错误与 OpenAPI 3.1
`entry` 插件与各 M1 领域插件的 HTTP 接口必须以 `/api/<插件>/v1/<资源复数>` 组织，契约统一在各插件 `-common` 包用 Zod 定义；每个接口必须显式声明所需权限点并接入统一鉴权检查点；错误响应采用 RFC 9457 问题详情格式（带 `<插件>.<名称>` 错误码与请求标识）；列表接口采用游标分页；创建与触发类接口支持 `Idempotency-Key`，修改类接口支持 `ETag`/`If-Match`；`entry` 插件必须汇总发布 OpenAPI 3.1 描述。
#### Scenario: R-entry-001.S1 全部 HTTP 接口声明权限且鉴权拦截未登录与越权
- GIVEN `fasrun-core-svc` 已装配全部 M1 插件
- WHEN 枚举所有注册的业务 HTTP 路由，并分别以未登录、无权限、跨组织身份调用
- THEN 每条业务路由均声明了所需权限点；未登录返回 401、无权限与跨组织返回 403，且错误体均符合 RFC 9457 格式
#### Scenario: R-entry-001.S2 幂等键、并发 ETag 与 OpenAPI 3.1 汇总生效
- GIVEN 已认证且有权限的调用方
- WHEN 使用同一 `Idempotency-Key` 重复发起创建、携带过期 `If-Match` 修改资源，并请求 OpenAPI 文档接口
- THEN 重复创建返回首次结果；过期 `If-Match` 返回 412 冲突；OpenAPI 端点返回合法的 OpenAPI 3.1 JSON 文档

### Requirement: R-entry-002 无状态可流式 HTTP MCP 服务与工具分组
`entry` 插件必须提供符合 MCP 2026-07-28 规范的无状态可流式 HTTP MCP 服务（不依赖会话粘连），暴露查询、操作与数据三类工具（命名 `<插件>.<动词>_<名词>`，与 HTTP 共用契约与权限检查点）；每个工具必须声明只读、破坏性与幂等风险属性；支持按分组端点 `/api/entry/v1/mcp/<组>` 访问且默认端点不含管理组；支持只读模式拒绝所有非只读工具；返回结果中来自工单原文或外部系统的字段必须带不可信数据标签。
#### Scenario: R-entry-002.S1 工具分组、默认端点不含管理组与只读模式拦截写工具
- GIVEN 已认证成员分别访问默认 MCP 端点、管理分组端点与开启只读模式的端点
- WHEN 列出可用工具并尝试在只读模式下调用发起工作工具
- THEN 默认端点不包含管理组工具；每个工具均带风险属性标注；只读模式下写工具调用被拒绝
#### Scenario: R-entry-002.S2 不可信字段带标签且未声明权限工具不允许注册
- GIVEN 经 MCP 查询包含工单正文的工作详情
- WHEN 客户端调用查询工具并枚举全部 MCP 工具声明
- THEN 返回结果中的工单原文与外部字段明确携带不可信数据标签；每个 MCP 工具都声明了所需权限点

### Requirement: R-entry-003 MCP 长任务句柄、人工确认边界与代办审计
通过 MCP 发起工作必须返回符合 MCP 任务扩展的长任务句柄，其任务状态与工作状态保持一致（`working`、`input_required`、`completed`、`failed`、`cancelled`），客户端无需保持长连接即可轮询跟进；需要人工确认的操作（如规格评审确认、合并批准）必须返回 `input_required` 并附工作台链接由人完成，绝不向 agent 授予批准权限；经 OAuth 代表成员发起的 MCP 操作必须在审计与时间线中记为「`<成员> 经 <客户端名>`」。
#### Scenario: R-entry-003.S1 MCP 发起工作返回长任务句柄且状态与工作同步
- GIVEN 已认证成员通过 MCP 工具发起工作
- WHEN 工作依次进入运行中、等待规格评审/等待输入与完成状态，客户端轮询任务句柄
- THEN 任务句柄状态依次返回 `working`、`input_required` 与 `completed`，与工作状态严格一致
#### Scenario: R-entry-003.S2 需人确认操作不授批准权且代办审计记录客户端名
- GIVEN 已登记的 MCP 客户端代表成员调用需人工确认的操作与普通写操作
- WHEN 请求到达 MCP 服务
- THEN 需人工确认操作返回 `input_required` 与工作台链接而不直接批准；已执行操作在审计中记录为「`<成员> 经 <客户端名>`」
