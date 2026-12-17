---
'@fasrun/frontend-app': minor
'@fasrun/plugin-insight-web': minor
'@fasrun/plugin-identity-web': minor
---

SF-8 T012: 实现管理控制台使用洞察（C13 四组价值/依赖/广度/成本产出指标与审计 CSV 导出）及独立「平台设置」二级导航页面（C14 组织开通、C15 五类平台配置与数据保留下限校验、C16 三级别产品遥测、C17 版本升级验证环境验收门禁、C18 备份恢复演练与 WAL 归档失败全局告警条），在 `@fasrun/frontend-app` 与 `fasrun-portal-web` 完成「平台设置」入口角色隔离（仅平台管理员见 C14–C18、运维仅见 C18；平台管理员不可见组织工作与使用洞察）与 `TC-UI-007` 浅色/深色 `axe-core` 零违规校验。
