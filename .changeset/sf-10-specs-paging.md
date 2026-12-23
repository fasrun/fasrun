---
'@fasrun/plugin-connect-backend': patch
'@fasrun/plugin-knowledge-backend': patch
'@fasrun/ui': patch
'@fasrun/plugin-entry-web': patch
'@fasrun/plugin-knowledge-web': patch
'@fasrun/plugin-spec-web': patch
'@fasrun/plugin-spec-common': patch
'@fasrun/plugin-spec-backend': patch
---

现行规格、仓库概览和跨仓搜索默认每页 10 条，表格在内容区域内翻页。仓库能力树和需求行展示关联变更、场景追溯与异常，漂移提示可展开核对。详情抽屉显示实际同步分支、来源工作、场景与主干报告。
共享抽屉统一使用右侧滑入和遮罩淡入效果，遵循系统减少动态效果偏好。
没有待处理漂移时隐藏提示，保留核对与历史记录入口。统一提示条内的操作按钮高度。
同步大仓库时批量采集测试追溯，保留同一提交的完整数据。区分默认分支工作流结果与逐场景测试报告。
失败与异常项按来源及严重程度显示诊断卡片，可查看证据、跳转追溯和确认修正。
现行规格列表展示关联工作及状态，分页标明当前能力和仓库。新增规格时按能力预填编号和来源路径，分步填写 BDD 场景。
规格抽屉使用站内对话框确认放弃修改，漂移操作按记录显示查看差异或查看提交。
