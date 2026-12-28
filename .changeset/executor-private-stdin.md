---
'@fasrun/plugin-environment-node': minor
'@fasrun/plugin-environment-backend': patch
'@fasrun/plugin-environment-backend-module-agy': patch
'@fasrun/plugin-environment-backend-module-codex': patch
'@fasrun/plugin-environment-backend-module-claude-code': patch
---

三个执行器通过私有标准输入接收提示词。沙箱剥离截图数据并区分网络、鉴权和额度故障，仅在无执行痕迹且工作树干净时对启动断连或空响应重试一次。
