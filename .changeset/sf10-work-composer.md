---
"@fasrun/ui": patch
"@fasrun/plugin-orchestration-web": patch
"@fasrun/plugin-orchestration-common": patch
"@fasrun/plugin-environment-backend": patch
"@fasrun/plugin-orchestration-backend": patch
---

拆分快捷发起、完整向导与分阶段编辑，保存可编辑的发起配置并保留版本历史。

完整向导和编辑工作支持 Markdown 分栏预览、清单回写及按仓库引用规格，快捷发起与向导支持保留会话草稿。

已完成和已取消工作封存为只读，支持复用配置新建工作。

快捷弹窗记忆仓库与调用偏好，支持搜索引用、连续发起和全局通知操作。

新建工作向导支持按平台筛选已授权工单、选择会话和定时或 Webhook 来源，展示规则服务账号与提交幂等键，并修复未修改草稿时的离开提醒。

发起工作时可选择自动调度的节点范围，打开全览抽屉时保留页内列表。
