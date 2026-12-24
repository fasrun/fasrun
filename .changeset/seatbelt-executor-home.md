---
'@fasrun/plugin-environment-backend': patch
'@fasrun/plugin-environment-backend-module-codex': patch
---

修复 macOS 执行器无法解析工作树内私有目录的问题。仅允许读取必要祖先目录的元数据，分离临时目录和执行器主目录，并在退出时清除本次使用的凭据副本。非交互式 Codex 执行不再等待人工审批。
