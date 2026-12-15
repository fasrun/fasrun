# identity

身份与工作空间：组织、团队、成员、内置角色与权限规则、授权记录、agent 身份与服务账号（技术方案 2.1、2.4、2.6、2.16）。需求条目与场景的写法与规格增量相同（SF-1 D-12）。

## Requirements

### Requirement: R-identity-001 Keycloak 身份认证与设备授权元数据
系统必须接入 Keycloak 作为成员 OIDC / OAuth 2.0 身份提供方，校验访问令牌的签名、过期时间与受众（含 MCP 服务受众）；`fasrun-core-svc` 必须暴露符合 RFC 8414 的 `/.well-known/oauth-authorization-server` 元数据供 `fasrun login` 等客户端走设备授权流程；本地账号仅作平台应急入口，必须要求多因素认证并将每次使用写入审计。
#### Scenario: R-identity-001.S1 合法 OIDC 令牌通过认证，过期或错误受众被拒绝
- GIVEN 已配置 Keycloak OIDC 发行方与受众
- WHEN 携带合法访问令牌、已过期令牌与错误受众令牌分别请求受保护接口
- THEN 合法令牌解析出对应成员身份并放行；过期与错误受众令牌均返回 401 且拒绝写入审计
#### Scenario: R-identity-001.S2 暴露 RFC 8414 元数据支持设备授权
- GIVEN `fasrun-core-svc` 已启动并配置 Keycloak 发行方
- WHEN 客户端请求 `GET /.well-known/oauth-authorization-server`
- THEN 返回包含 `device_authorization_endpoint` 与 `token_endpoint` 的 JSON，可驱动 `fasrun login` 完成设备授权
#### Scenario: R-identity-001.S3 应急本地账号强制多因素认证并记审计
- GIVEN 一个平台应急本地账号
- WHEN 未通过 MFA 尝试登录，以及通过 MFA 登录后
- THEN 未通过 MFA 的请求被拒绝；通过 MFA 的登录成功且审计中记录该次应急登录事件

### Requirement: R-identity-002 组织、团队、成员与外部账号关联
`identity` 插件必须在 `identity` schema 中维护团队、成员与外部系统账号关联表（严格遵守表规范、`ENABLE` + `FORCE ROW LEVEL SECURITY` 与 `fasrun_app` 经 `withOrg` 访问）；成员支持停用而不物理删除，停用后历史记录保留且新请求被拒绝；外部系统账号（如 GitHub 用户标识）通过显式账号关联映射到成员，不按用户名猜测，无法唯一匹配时标记待管理员确认。
#### Scenario: R-identity-002.S1 跨组织数据被行级安全隔离
- GIVEN 两个组织分别存在团队、成员与账号关联，服务以 `fasrun_app` 经 `withOrg` 查询
- WHEN 在组织 A 上下文中查询团队与成员列表
- THEN 仅返回组织 A 的记录，不返回组织 B 的任何记录
#### Scenario: R-identity-002.S2 成员停用保留历史且拒绝新访问
- GIVEN 一名已关联外部账号的活跃成员被停用
- WHEN 该成员再次发起请求或触发工单受理
- THEN 成员历史记录仍可查询，但新请求与新受理均被拒绝
#### Scenario: R-identity-002.S3 外部账号精确关联不按用户名猜测
- GIVEN 一条未建立显式账号关联的外部用户事件，其登录名恰好与某成员姓名相似
- WHEN 系统解析该外部用户对应的 Fasrun 成员
- THEN 不自动归属到该成员，而是返回未关联并标记待管理员确认

### Requirement: R-identity-003 内置角色、权限规则与 2.17 权限矩阵
`identity` 插件必须以带版本的基础数据随迁移同步 14 个内置角色及其对应的 2.17 权限矩阵规则；每条权限规则由范围类型、主体域（含静态与动态主体域）、权限点与确定性条件表达式构成的附加检查四部分组成；统一鉴权服务按「上层范围向下继承取并集」求值，在角色分配与权限判定时强制职责分离（触发人不能单独批准、安全策略提出人不能确认、平台审计员不与平台管理员同一人），拒绝写入审计，并提供「当前用户有效权限」接口。
#### Scenario: R-identity-003.S1 14 个内置角色判定矩阵与向下继承正确
- GIVEN 已同步内置角色基础数据，成员在组织、团队与项目范围拥有不同角色
- WHEN 针对 2.17 权限矩阵的主要权限点逐项调用统一鉴权服务
- THEN 每个内置角色对各权限点的允许与拒绝结果与 2.17 矩阵完全一致，且上层范围授权覆盖下层
#### Scenario: R-identity-003.S2 职责分离约束在分配与判定时生效
- GIVEN 某成员已被授予平台管理员角色；另一成员为工作触发人或安全策略提出人
- WHEN 尝试给同一人再分配平台审计员、或由触发人批准代码 PR/合并、或由提出人确认自己的安全策略
- THEN 全部被拒绝并在拒绝结果中标明命中规则，同时写入审计
#### Scenario: R-identity-003.S3 角色变更立即生效且有效权限接口一致
- GIVEN 成员原本拥有某团队权限，随后该角色被撤销
- WHEN 查询有效权限接口并调用需要该权限的操作
- THEN 有效权限接口不再包含该权限点，且操作立即被拒绝

### Requirement: R-identity-004 不可变授权记录与即时撤销
每次工作受理必须生成一条不可变的授权记录（带 `auth_` 前缀 ULID），写明策略版本、范围、请求强度、匹配规则、发起人身份、来源与接收范围；授权记录表必须通过数据库触发器禁止 `UPDATE` 与 `DELETE`，撤销以独立只追加撤销记录或不可篡改状态记录原因，并在撤销后的下一次权限检查点立即生效。
#### Scenario: R-identity-004.S1 授权记录不可修改与删除
- GIVEN 已生成一条授权记录
- WHEN 尝试直接对其执行 `UPDATE` 或 `DELETE`
- THEN 数据库触发器拒绝修改与删除，原记录保持不变
#### Scenario: R-identity-004.S2 撤销授权记录在下一检查点立即生效
- GIVEN 一项进行中的工作持有有效授权记录
- WHEN 有权限的管理员撤销该授权记录并写明原因，随后工作尝试进入下一步骤
- THEN 步骤执行前的权限检查点立即拒绝并写入审计

### Requirement: R-identity-005 短期 Agent 身份与权限交集
系统必须在每次执行开始时签发带签名的短期 agent 身份令牌，写明所属执行、工作、代表的触发人与权限集合；agent 身份的权限必须严格等于授权记录、项目授权与执行环境模板三者的交集，且永不包含任何批准或合并类权限点；执行结束、取消或关联授权记录撤销时，该令牌必须立即失效。
#### Scenario: R-identity-005.S1 Agent 权限取三者交集且禁止批准合并
- GIVEN 触发人拥有 `pr.merge` 与 `spec.approve_requirements`，但项目授权仅开放代码读写与查询
- WHEN 系统为该工作签发短期 agent 身份并尝试调用 `pr.merge`、`spec.approve_requirements` 与越出交集的权限
- THEN 签发权限仅含三者交集，所有批准、合并与越权调用均被鉴权服务拒绝
#### Scenario: R-identity-005.S2 执行结束或授权撤销后令牌立即失效
- GIVEN 一个尚未到达过期时间的短期 agent 身份令牌
- WHEN 对应执行结束、取消或关联授权记录被撤销后再次使用该令牌请求接口
- THEN 请求立即返回 401/403 拒绝访问

### Requirement: R-identity-006 Keycloakify 认证主题、范围切换器与关于 Fasrun 信息接口
`identity` 必须提供基于 Keycloakify 构建的 Fasrun 主题（A0），覆盖登录、多因素认证、会话过期/错误页以及 CLI/IDE 的 OAuth 设备授权确认页，视觉样式取自 `@fasrun/ui` 设计令牌、产品名仅使用纯文字，且设备授权页必须展示请求客户端名称、权限范围与设备码并在用户显式确认前不签发有效令牌；`identity` 必须提供范围切换元数据接口（仅返回当前成员拥有角色分配的组织与团队列表及各范围角色，管理控制台只列出具备管理角色的范围，切换组织时后端每次请求必须以新组织标识重新进入 `withOrg` 事务隔离）以及所有已登录角色只读可见的「关于 Fasrun」信息接口（返回产品版本、当前成员机器上 `FASRUN-NODE-SVC` 版本与支持范围、AGPL-3.0 许可与当前版本源代码链接、构建期生成的第三方开源组件许可清单与 `fasrun.dev` 文档链接）。
#### Scenario: R-identity-006.S1 Keycloakify 主题与设备授权确认边界生效
- GIVEN 已构建的 Keycloakify Fasrun 主题与一条待确认的 OAuth 设备授权请求
- WHEN 渲染登录页与设备授权确认页，并在用户点击确认前与确认后分别轮询设备令牌端点
- THEN 页面样式引用 `--fasrun-*` 设计令牌且以纯文字展示「Fasrun 帆驭」；设备授权页清晰展示客户端、权限范围与设备码；用户确认前令牌端点返回待授权状态而不签发令牌，确认后才签发
#### Scenario: R-identity-006.S2 范围切换器严格隔离组织上下文且关于页返回完整合规信息
- GIVEN 成员在组织 A 拥有成员角色、在组织 B 拥有组织管理员角色，且无权访问组织 C
- WHEN 该成员分别获取工作台范围列表、管理控制台范围列表、将当前范围从组织 A 切换至组织 B，并请求「关于 Fasrun」接口
- THEN 工作台范围列表仅含组织 A 与组织 B、管理控制台范围列表仅含组织 B、绝不出现组织 C；切换后请求以组织 B 的 `withOrg` 上下文执行且不返回组织 A 数据；关于接口完整返回产品版本、节点版本与兼容范围、AGPL-3.0 源码链接与第三方开源许可清单
