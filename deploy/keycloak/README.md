# Fasrun Team 初装与飞书登录

从仓库根目录运行已安装的 `fasrun»。源码环境构建 CLI 后可用 `node apps/fasrun-dev-cli/bin/run.js» 代替 `fasrun»。运行 `fasrun startup» 或加 `--plan-only» 只看计划，不启动向导，不写文件或数据库。

## 在本机解锁

1. 首次创建数据库账号前，准备已完成现有迁移的数据库。通过环境变量注入 `FASRUN_DATABASE_URL»（`fasrun_app» 用户）、`FASRUN_STARTUP_ADMIN_PASSWORD»（至少 16 个字符）及 `FASRUN_TOTP_MASTER_KEY»（32 字节随机密钥的 Base64 编码，妥善保管）。不设置数据库地址时只生成配置文件。
2. 运行 `fasrun startup --web --confirm»。打开终端提示的 `127.0.0.1» 地址。在安装机上读取终端提示的 `initialAdminPassword» 文件，把一次性解锁码粘贴到解锁页。文件权限为 `0600»，解锁成功后立即删除。向导在 15 分钟后、5 次解锁失败或提交成功后关闭。
3. 确认组织、门户和 Keycloak 地址。默认创建「灵控智能」与「核心研发组」。填入同一个飞书自建应用下的组织管理员及成员 Open ID。不同角色须使用不同人员，未绑定的飞书账号不能登录。网页只接收 App ID 和密钥所在的环境变量名。
4. 预览并确认。首次写入数据库时，立即在验证器中绑定只显示一次的应急管理员 TOTP。不要把绑定链接复制到日志或工单。Keycloak 里的 `fasrun-admin» 首次登录还会单独要求绑定 OTP。

再次执行同一命令会发放新解锁码，解锁后加载同一输出目录的 `startup.json» 供修改。不要更改已初始化组织的标识或替换已绑定的 Open ID。非交互方式可运行 `fasrun startup --confirm»，分别用 `FASRUN_FEISHU_ORG_ADMIN_SUBJECT»、`FASRUN_FEISHU_TEAM_LEAD_SUBJECT»、`FASRUN_FEISHU_MEMBER_SUBJECT» 与 `FASRUN_FEISHU_VIEWER_SUBJECT» 指定 Open ID。

## 登录联调

在飞书开放平台为企业自建应用开通登录和用户信息访问权限，确保成员在可用范围内。将输出目录中 `feishu.txt» 的地址加入重定向 URL，默认值为 `http://127.0.0.1:8080/realms/fasrun/broker/feishu/endpoint»。门户回调 `/auth/callback» 已单独登记在 Realm 中。

通过受信任的环境注入 `FASRUN_FEISHU_APP_ID»、`FASRUN_FEISHU_APP_SECRET»、`FASRUN_STARTUP_ADMIN_PASSWORD»。使用自定义密钥变量时为 `--env-file» 提供相应环境变量。以下命令适用于默认目录，使用 `--output-dir» 时需同步调整文件路径并将 `FASRUN_STARTUP_DIR» 指向输出目录的绝对路径。

```sh
docker compose --env-file deploy/keycloak/generated/.env.example -f deploy/keycloak/docker-compose.yml up --build -d
```

在已构建的门户进程中设置 `FASRUN_PORTAL_SESSION_SECRET»（至少 32 个字符的高熵随机值）。完整联调还需设置 `FASRUN_PORTAL_CORE_URL»，并在 Core 设置与下文相同的 `FASRUN_CORE_OIDC_ISSUER»。门户无需读取飞书密钥或应急密码。

```sh
export FASRUN_PORTAL_BASE_URL=http://127.0.0.1:7013
export FASRUN_OIDC_ISSUER=http://127.0.0.1:8080/realms/fasrun
pnpm --filter @fasrun/fasrun-portal-web start
```

打开 `http://127.0.0.1:7013/»，选择飞书登录，或使用 `/auth/login?idp_hint=feishu»。成员登录后进入工作台，只有平台管理权限的应急账号进入管理控制台。未配置 Core 时门户从已验证的角色声明计算内置权限，不提供业务 API 代理。会话保存在单个门户进程内，重启后需重新登录。

## 部署注意事项

- Compose 仅用于本机联调。镜像基于 Keycloak 26.8.2，内含与飞书 v1 接口交互的适配器，升级 Keycloak 时需重新构建并验证。适配器只处理 `fasrun» Realm 的 `feishu»，通过应用凭据换取授权并按 `open_id» 匹配预先绑定的账号。
- Helm 默认关闭 Realm 导入。启用 `keycloak.realmImport.enabled» 时，将 `keycloak.image» 指向本目录 Dockerfile 构建的镜像，配置 `keycloak.theme»、`keycloak.realmImport.configMapName»（键 `realm-fasrun.json»）和 `keycloak.realmImport.secretName»（以上三个 Keycloak 环境变量同名键）。
- [Keycloak 启动导入](https://www.keycloak.org/server/importExport)会跳过已有 Realm。向导更新本地文件和已连接的数据库后，需在 Keycloak 中同步修改已有客户端、身份源或用户绑定。请保留已有数据卷。
