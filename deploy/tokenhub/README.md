# 为团队执行配置 TokenHub

每个 FASRUN-CONNECT-SVC 实例将一组网关管理凭据绑定到一个组织。FASRUN-CORE-SVC 通过 `FASRUN_CORE_CONNECT_URL` 访问连接器。两个服务需配置匹配的内部服务令牌，连接器还需配置主密钥和 `FASRUN_CONNECT_CORE_URL`。

| FASRUN-CONNECT-SVC 环境变量 | Helm 配置 | 用途 |
| --- | --- | --- |
| `FASRUN_CONNECT_MODEL_GATEWAY_URL` | `connect.modelGatewayUrl` | 连接器与执行节点均可访问的网关根地址，不含凭据、查询参数或管理路径 |
| `FASRUN_CONNECT_MODEL_GATEWAY_ORG_ID` | `connect.modelGatewayOrgId` | 允许签发的组织 ID |
| `FASRUN_CONNECT_MODEL_GATEWAY_ADMIN_TOKEN` | `tokenhub.secretName` 指向的 Secret 中的 `admin-token` | 通过密钥管理系统注入与 TokenHub 的 `TOKENHUB_ADMIN_TOKEN` 一致的管理令牌 |

仅在受信网络中开放服务间接口。跨主机时使用 TLS，并确保网关的管理端点仅允许连接器访问。本目录的 Compose 示例只监听本机回环地址，其他主机的节点不能直接使用该地址。

在执行环境中将执行链的模型设为网关允许的模型，并核对组织策略与环境白名单。未指定模型时，按环境白名单首项或对应执行器的默认模型签发。短时凭据的有效期取执行超时与一小时中的较短值。完成、取消、暂停、失败及节点离线均会触发吊销。可通过执行 ID 核对模型调用记录的状态和吊销时间。若网关不可达，请检查 `connect.model_gateway.revoke_failed` 审计事件，并在网关核对残留密钥。

网关未配置或租户不匹配时，工作转入「需人处理」。配置完成后选择「重试」。个人订阅模式不请求网关凭据。
