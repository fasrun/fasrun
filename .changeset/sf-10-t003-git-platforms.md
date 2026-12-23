---
'@fasrun/plugin-connect-backend': minor
'@fasrun/plugin-connect-common': minor
'@fasrun/plugin-knowledge-backend': minor
'@fasrun/plugin-knowledge-web': minor
'@fasrun/ui': patch
'@fasrun/plugin-identity-common': minor
---

支持通过接入网关使用 HTTPS 凭据登记 GitLab、Gitee 和自建 Git 仓库，从默认分支只读同步 Fasfile 与现行规格。升级前须运行接入插件的 0014 和 0015 迁移，网关需要 Git 和 HTTPS 支持。自建主机须显式加入 FASRUN_CONNECT_GIT_HOSTS。

按组织补齐 Node 24 与 PostgreSQL 17、Go 1.24 离线节点和 Node 24 与 Chrome 的执行环境模板。统一表单输入框的占位文字和焦点样式。

组织管理员负责本组织成员、连接器与开放接入。单独的平台管理员角色保留租户开通、遥测和平台运维权限。
