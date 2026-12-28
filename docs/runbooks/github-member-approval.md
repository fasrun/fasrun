# 工作台 GitHub 个人审批授权

## 上线

1. 先执行 Connect 的数据库迁移 `0018_member_oauth_credential`。未配置 OAuth 时，受保护的 PR 仍可走 GitHub 独立评审流程。
2. 在 GitHub App 中为目标仓库启用 [Pull requests 写权限](https://docs.github.com/en/rest/pulls/reviews#create-a-review-for-a-pull-request)，并确认审批人本人有评审权限。按 [GitHub App 用户授权指南](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app) 注册回调，例如 `https://portal.example.com/api/connect/v1/me/github-oauth/callback`。回调使用工作台登录会话。反向代理访问日志应去掉此路径的查询参数。
3. 仅在 Connect 服务中设置以下变量。Helm 安装可在 `connect.secretsName` 指向的 Secret 中设置对应键。所有 Connect 副本需使用相同的密钥和应用配置。

| Connect 环境变量                    | Secret 键                    | 说明                                                         |
| ----------------------------------- | ---------------------------- | ------------------------------------------------------------ |
| `FASRUN_GITHUB_OAUTH_CLIENT_ID`     | `github-oauth-client-id`     | GitHub App 的 Client ID                                      |
| `FASRUN_GITHUB_OAUTH_CLIENT_SECRET` | `github-oauth-client-secret` | 仅向 Connect 提供的客户端密钥                                |
| `FASRUN_GITHUB_OAUTH_REDIRECT_URI`  | `github-oauth-redirect-uri`  | 可选，须与注册的回调地址一致，省略时使用 GitHub App 默认回调 |

## 验证与撤销

- 审批人在个人设置中授权，或从受保护 PR 的审批卡片发起授权。授权链接限当前组织和成员使用，10 分钟内有效，重新发起后旧链接失效。若已有 GitHub 关联，请登录相同账号。
- 回到待审批工作，确认 CI 已通过、没有待解决的修改请求。点击「一键批准并合并」后，个人账号对当前提交发出评审，仓库连接器执行合并或入队。若评审成功但合并失败，先同步 PR 并检查剩余的分支保护要求。
- 在个人设置中解除授权会清除 Fasrun 保存的令牌信封与未完成的授权请求，保留 GitHub 身份关联和历史审计。若需撤销整个 GitHub App 的访问权，请同时在 GitHub 账号设置中撤销。
- 个人令牌的加密同时依赖 Connect 主密钥、OAuth 客户端密钥与成员身份。更换 OAuth 客户端密钥后需重新授权。轮换 Connect 主密钥时保留仍在使用的旧密钥版本。
