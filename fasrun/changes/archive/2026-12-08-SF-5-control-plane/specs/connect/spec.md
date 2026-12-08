## ADDED Requirements

### Requirement: R-connect-001 外部系统接入与信封加密凭据
`connect` 插件必须允许平台管理员登记、查询与停用外部系统接入（M1 首个实现为 GitHub App 接入），记录类别、生效范围与健康状态；外部系统的私钥、webhook 密钥与访问凭据必须仅存放在接入网关一侧并以 AES-256-GCM 信封加密落库（主密钥位于数据库之外），接口响应、日志与审计中绝不输出明文凭据。
#### Scenario: R-connect-001.S1 平台管理员登记 GitHub 接入且凭据信封加密
- GIVEN 平台管理员提交 GitHub App 接入配置与私钥、webhook 密钥
- WHEN 系统保存接入配置并随后查询接入详情与数据库原始行
- THEN 数据库中仅存密文与加密数据密钥，不含明文私钥；接口响应与日志中均不出现明文凭据
#### Scenario: R-connect-001.S2 非平台管理员无权管理外部系统接入
- GIVEN 一名普通成员或组织管理员
- WHEN 请求创建或修改外部系统接入
- THEN 统一鉴权服务以缺少 `integration.manage` 拒绝并写入审计

### Requirement: R-connect-002 统一工单讨论模型与收件箱幂等接收
`connect` 插件必须将外部工单、评论、PR 与 PR 评审归一化为统一工单与讨论模型，正文与评论原文必须以不可信数据引用保存；`fasrun-connect-svc` 接收 GitHub webhook 时必须校验 HMAC 签名并先按投递标识写入收件箱表，重复投递直接幂等忽略，写入成功后立即应答并异步转发为领域事件。
#### Scenario: R-connect-002.S1 合法 webhook 验签入箱且重复投递幂等忽略
- GIVEN 已配置 webhook 密钥的 GitHub 接入
- WHEN 携带合法签名的同一投递标识 webhook 连续到达两次
- THEN 第一次写入收件箱、归一化工单并产生一次事件；第二次直接应答 200 且不产生重复事件
#### Scenario: R-connect-002.S2 非法签名被拒且原文标记为不可信
- GIVEN 携带错误 HMAC 签名的 webhook 请求，以及一条含正文内容的合法工单事件
- WHEN 两者分别到达接入网关
- THEN 非法签名请求返回 401 且不入箱；合法工单正文以不可信数据引用保存

### Requirement: R-connect-003 带幂等键的对外写回
`connect` 插件必须提供供 `fasrun-core-svc` 经内部契约调用的 GitHub 写回能力（工单确认评论、创建或更新规格 PR、请求评审人），所有对外写回必须携带幂等键并记录回执；同一幂等键重复调用时必须返回既有结果而不再向 GitHub 发起重复写入；对不支持服务端幂等键的操作必须在写入前先查询外部状态兜底。
#### Scenario: R-connect-003.S1 同一幂等键重复写回只产生一次外部效果
- GIVEN 一条针对 GitHub 工单的确认评论写回请求携带固定幂等键
- WHEN 写回接口以同一幂等键连续调用两次
- THEN GitHub 模拟器或目标仓库只收到一次评论创建，两次调用返回相同的外部评论标识
#### Scenario: R-connect-003.S2 对外写入后检查点前中断重跑由先查后写兜底
- GIVEN 一次创建规格 PR 的对外调用已在外部生效但本地尚未落回执
- WHEN 同一幂等键触发重跑
- THEN 适配器先按分支与工作标识查询已存在 PR 并复用之，不创建第二个 PR

### Requirement: R-connect-004 外部系统定时对账补漏
`connect` 插件必须提供按更新时间拉取已接入 GitHub 仓库工单、PR 与评审状态的对账能力（默认每 15 分钟周期执行，并支持恢复或重连后立即触发），为未出现在收件箱中的遗漏对象补发统一事件，已处理对象按外部事件标识去重，不重复创建工作或重复同步评审。
#### Scenario: R-connect-004.S1 对账补齐丢失的 webhook 工单与评审事件
- GIVEN 一条工单指派事件与一条规格 PR 批准评审因 webhook 丢失未到达收件箱
- WHEN 触发 GitHub 对账
- THEN 对账拉取并补发两条遗漏事件，驱动对应工作创建与规格 PR 确认状态同步
#### Scenario: R-connect-004.S2 重复运行对账不产生重复事件
- GIVEN 对账已补齐上述工单与评审
- WHEN 立即再次执行对账
- THEN 不产生任何重复事件，也不创建重复工作
