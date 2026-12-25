---
'@fasrun/plugin-connect-backend': patch
'@fasrun/plugin-connect-backend-module-github': patch
'@fasrun/plugin-environment-backend': patch
'@fasrun/plugin-knowledge-common': patch
'@fasrun/plugin-knowledge-web': patch
'@fasrun/plugin-orchestration-backend': patch
'@fasrun/plugin-orchestration-common': patch
'@fasrun/plugin-orchestration-web': patch
'@fasrun/plugin-spec-common': patch
---

支持按阶段选择执行器与模型。规格 PR 合入后解锁编码，节点校验提交并只读复用依赖缓存。CI 失败或评审打回时，在原 PR 分支限次续修。
