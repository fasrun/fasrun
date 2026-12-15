# insight

洞察与度量：全链路可观测、交付度量、token 与成本统计、客户侧使用洞察与产品遥测（技术方案 2.1、2.8、2.18）。需求条目与场景的写法与规格增量相同（SF-1 D-12）。

## Requirements

### Requirement: R-insight-001 全链路 OpenTelemetry 采集、最小可观测集与节点遥测复用
控制平面、接入网关与执行节点必须统一输出 OpenTelemetry 链路、指标与结构化 pino 日志：跨度必须携带 `fasrun.work.id`、`fasrun.execution.id`、`fasrun.control_flow.version`、`fasrun.step.id`、`fasrun.team` 属性，模型调用跨度采用 OpenTelemetry GenAI 语义约定记录模型与 token；日志必须携带时间、级别、组件、插件与链路/跨度标识，写入前自动遮蔽令牌、密钥与凭据，且绝不写入工单正文、源代码或模型输入/输出原文；单次执行的链路必须覆盖可观测最小集四类记录——控制流步骤运行跨度、数据引用读写跨度事件（含引用、版本与标签，不含内容）、执行节点状态变化跨度事件（派发/开始/心跳丢失/结束）与人工关卡等待跨度（含等待时长并计入指标 `fasrun.gate.wait_duration`）；`FASRUN-NODE-SVC` 遥测必须复用既有双向 TLS gRPC 节点流回传控制平面（不另开连接），离线时在本机磁盘缓存（上限 1 GB，超限时优先丢弃 debug/info 日志并保留错误与链路），重连后按序补发。
#### Scenario: R-insight-001.S1 示例工作产出完整最小可观测集且日志零敏感信息与原文泄漏
- GIVEN 一项完整工作依次经历步骤运行、数据引用读写、节点派发与人工关卡等待
- WHEN 检索该工作对应的执行链路、指标与结构化日志输出
- THEN 链路中可查到全部四类最小可观测记录且 `fasrun.gate.wait_duration` 已记录等待时长；日志包含全部必需 `fasrun.*` 与 trace/span 字段，且不包含任何明文密钥、工单正文、代码或模型原文
#### Scenario: R-insight-001.S2 节点离线遥测落盘缓存、超限分级淘汰并在重连后经既有 mTLS 流补发
- GIVEN `FASRUN-NODE-SVC` 与控制平面的双向 TLS gRPC 连接暂时中断
- WHEN 节点在断线期间持续产生 debug/info 日志、error 日志与执行跨度直至触发缓存上限，随后恢复连接
- THEN 离线遥测被写入本机缓存且超限时优先淘汰 debug/info 日志、保留 error 与链路跨度；重连后复用既有 mTLS 流完成补发且无新增外部连接

### Requirement: R-insight-002 内置可观测后端装配与权限过滤链路查询服务
Helm chart（`deploy/helm/fasrun`）必须提供默认关闭的可选内置可观测后端装配（OpenTelemetry Collector + Jaeger v2 嵌入式 Badger 存储 + VictoriaMetrics 单机版 + VictoriaLogs 单机版，均为 Apache-2.0 许可、仅集群内访问，默认关闭不影响 M0 k3d 一键部署）；`insight` 插件必须提供统一的链路搜索、跨度详情（兼容 Jaeger `/api/v3` 查询接口）与关联日志/指标查询 HTTP 接口，支撑管理控制台 C2 从工作下钻至单次执行、单个跨度与关联日志，并严格按当前用户的组织、团队与工作权限过滤结果，确保链路展示的 token、个人订阅用量与治理审计事件和实际执行一致。
#### Scenario: R-insight-002.S1 管理控制台按工作与执行下钻链路、跨度与关联日志并核对用量一致
- GIVEN 已完成一次带步骤、模型调用与审计记录的工作执行且遥测数据已写入可观测存储
- WHEN 具 `observe.view` 权限的运维或管理员通过 `insight` 查询接口按工作编号检索链路并下钻至具体跨度与关联日志
- THEN 返回完整的根跨度与子跨度树、跨度事件、关联日志以及与数据库执行/审计记录一致的 token 与个人订阅用量
#### Scenario: R-insight-002.S2 链路查询严格执行组织与角色权限隔离且 Helm 可观测后端默认关闭
- GIVEN 组织 A 与组织 B 均有已采集的执行链路数据，且存在无 `observe.view` 权限的成员
- WHEN 无权限成员或组织 A 成员查询组织 B 的链路，并分别以默认参数与 `observability.enabled=true` 渲染 Helm chart
- THEN 无权限请求返回 403、跨组织查询不返回组织 B 任何跨度或日志；Helm 默认渲染不引入可观测后端组件，开启 `observability.enabled=true` 时完整渲染且 `helm lint` 零错误
