---
'@fasrun/plugin-connect-backend': patch
'@fasrun/plugin-entry-web': patch
'@fasrun/plugin-environment-backend': patch
'@fasrun/plugin-environment-backend-module-agy': patch
'@fasrun/plugin-environment-backend-module-codex': patch
'@fasrun/plugin-environment-node': patch
'@fasrun/plugin-knowledge-common': patch
'@fasrun/plugin-knowledge-web': patch
'@fasrun/plugin-orchestration-web': patch
---

新增自举研发双执行器工作流和 GitHub PR 合并操作。单人组织管理员可在检查通过后确认合并，多人组织继续要求独立审批。

保留手工评审失败前的有效结果，修复多提交 DCO 补签、Linux 沙箱隔离、高级搜索特殊字符和工作流选项切换。
