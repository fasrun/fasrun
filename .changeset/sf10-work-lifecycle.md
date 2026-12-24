---
'@fasrun/backend-defaults': patch
'@fasrun/contracts-core': patch
'@fasrun/plugin-connect-backend': patch
'@fasrun/plugin-connect-common': patch
'@fasrun/plugin-connect-web': patch
'@fasrun/plugin-entry-backend': patch
'@fasrun/plugin-entry-common': patch
'@fasrun/plugin-entry-node': patch
'@fasrun/plugin-entry-web': patch
'@fasrun/plugin-environment-backend': patch
'@fasrun/plugin-environment-backend-module-agy': patch
'@fasrun/plugin-environment-backend-module-claude-code': patch
'@fasrun/plugin-environment-backend-module-codex': patch
'@fasrun/plugin-environment-common': patch
'@fasrun/plugin-environment-node': patch
'@fasrun/plugin-environment-web': patch
'@fasrun/plugin-governance-backend': patch
'@fasrun/plugin-governance-common': patch
'@fasrun/plugin-governance-web': patch
'@fasrun/plugin-identity-backend': patch
'@fasrun/plugin-insight-backend': patch
'@fasrun/plugin-insight-common': patch
'@fasrun/plugin-insight-node': patch
'@fasrun/plugin-insight-web': patch
'@fasrun/plugin-knowledge-backend': patch
'@fasrun/plugin-knowledge-common': patch
'@fasrun/plugin-knowledge-web': patch
'@fasrun/plugin-orchestration-backend': patch
'@fasrun/plugin-orchestration-common': patch
'@fasrun/plugin-orchestration-web': patch
'@fasrun/plugin-spec-backend': patch
'@fasrun/plugin-spec-common': patch
'@fasrun/plugin-spec-web': patch
'@fasrun/ui': patch
---

工作受理和规格确认后自动调度节点，支持排队唤醒、人工介入、执行日志、验收与 GitHub 回写。节点重连时更新运行时标签和个人订阅状态，工作详情可按执行 ID 和 Trace ID 下钻到跨度、日志和审计。修正预算权限检查，迁移旧流程默认绑定，未配置 OAuth 的组织可用健康连接器验证 GitHub 账号。

修正 macOS 双层沙箱和 agy 非交互模式，隔离执行器状态目录。团队 API 模式按执行签发并吊销模型凭据，未配置网关时转人工处理。工作详情支持直接审批规格与验收。

节点重启或升级后重置双向帧序号，同一进程断线时继续按确认序号续传。执行日志在运行期间每 1.5 秒刷新，并区分等待回传、无日志和搜索无匹配三种状态。

调整工作快览抽屉的标题、阶段进度和底部操作。运行中的阶段显示旋转进度环，并尊重系统的减少动态效果设置。

工作列表、快览和执行详情统一显示组织内持久化的 WRK 工作编号和 EXE 执行编号，支持在待办、个人洞察和调用链路中检索。执行抽屉调整为阶段栏和终端双栏布局，支持搜索、刷新和导出脱敏日志。

为待办、节点、连接器、模板、漂移、观察、提议及审查分配组织内编号。全局搜索与调用链路支持按业务编号、原始 ID 和关联的外部工单号检索。

工作详情抽屉的执行页改为通栏统计和执行记录表，每次执行仅占一行，点击执行编号或「查看终端」可查看日志。累计成本汇总各次执行已上报的 token 用量，当前执行显示执行编号和状态。终端高度随抽屉内容区调整。

修复执行详情中机器信息缺失，按执行保留节点上报的用量，个人订阅显示零费用，并调整终端布局与状态样式。

统一执行详情、终端和执行列表的状态标签，按选中的执行记录展示阶段进度，避免已取消的执行误显为失败。

工作快览和完整详情的累计成本同步显示任务总用量。失败提示保留在快览，规格页展示工作目标和参与人，计划与活动使用通栏，评审页集中展示 PR、合并条件和评审人。

工作详情的计划页按顺序展示工作目标、步骤和状态。调整执行记录表头配色与评审页的托管平台外链按钮。执行器与机器信息保持单行，超长机器名可悬停查看全称。
