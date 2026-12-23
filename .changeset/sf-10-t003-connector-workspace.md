---
'@fasrun/ui': patch
'@fasrun/plugin-connect-common': patch
'@fasrun/plugin-connect-backend': patch
'@fasrun/plugin-connect-web': patch
'@fasrun/plugin-knowledge-backend': patch
'@fasrun/plugin-knowledge-web': patch
---

统一租户连接器的表格、卡片和详情抽屉，支持批量验证与启停、修改授权范围和同步策略，并展示最近事件及验证记录。

增加定时连接探测，过期的验证结果不再显示为健康。支持在详情中通过对话框轮换凭据，并在编辑时验证新凭据、修改字段和团队状态映射。

新增抽屉按平台、授权范围和凭据策略分组，提交按钮与仓库指引统一为「创建并接入」。列表与详情自动显示平台后缀，编辑时保留原名，并在抽屉内提示接口缺失或版本冲突。概览取仓库、工单和对账中最近的同步时间，入站延迟与验证耗时分开显示。

仓库页移除重复的组织名称，与连接器共用抽屉标题。仓库新增和编辑表单采用分组卡片，支持放弃草稿并返回原详情页签。
