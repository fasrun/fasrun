// Keycloak 26 import. No credentials or fallback passwords in the generated document.
function mapper(name, protocolMapper, config) {
  return {
    name,
    protocol: 'openid-connect',
    protocolMapper,
    config: { 'id.token.claim': 'true', 'access.token.claim': 'true', ...config },
  };
}
export function buildRealm({ plan, portalUrl, env = process.env }) {
  const { organization, accounts, team } = plan;
  // A dual-role installation has one login and two scoped memberships. Never issue tenant roles in a platform token.
  const owner = plan.firstAdminIsPlatformAdmin && accounts.find((a) => a.role === 'org_admin');
  const protocolMappers = ['org_id', 'org_name', 'org_slug', 'member_id', 'team_id', 'team_name', 'roles'].map((name) =>
    mapper(name, 'oidc-usermodel-attribute-mapper', {
      'user.attribute': name,
      'claim.name': name,
      'jsonType.label': 'String',
      multivalued: String(name === 'roles'),
    }),
  );
  protocolMappers.push(
    mapper('fasrun-api', 'oidc-audience-mapper', {
      'included.custom.audience': 'fasrun-api',
      'id.token.claim': 'false',
    }),
    mapper('identity_provider', 'oidc-usersessionmodel-note-mapper', {
      'user.session.note': 'identity_provider',
      'claim.name': 'identity_provider',
      'jsonType.label': 'String',
    }),
  );
  const client = {
    enabled: true,
    protocol: 'openid-connect',
    publicClient: true,
    directAccessGrantsEnabled: false,
    implicitFlowEnabled: false,
    protocolMappers,
  };
  return {
    components: {
      'org.keycloak.userprofile.UserProfileProvider': [
        {
          providerId: 'declarative-user-profile',
          config: {
            'kc.user.profile.config': [
              JSON.stringify({
                attributes: [
                  ...['username', 'email', 'firstName', 'lastName'].map((name) => ({
                    name,
                    permissions: {
                      view: ['admin', 'user'],
                      edit: name === 'username' || name === 'email' ? ['admin'] : ['admin', 'user'],
                    },
                    ...(name === 'email' ? { validations: { email: {} } } : {}),
                  })),
                  ...['org_ids', 'org_id', 'org_name', 'org_slug', 'member_id', 'team_id', 'team_name', 'roles'].map(
                    (name) => ({
                      name,
                      multivalued: name === 'roles' || name === 'org_ids',
                      permissions: { view: ['admin'], edit: ['admin'] },
                    }),
                  ),
                ],
              }),
            ],
          },
        },
      ],
    },
    realm: 'fasrun',
    enabled: true,
    displayName: organization.name,
    loginTheme: 'fasrun',
    emailTheme: 'fasrun',
    ...(env.FASRUN_KEYCLOAK_SMTP_HOST?.trim() && env.FASRUN_KEYCLOAK_SMTP_FROM?.trim()
      ? {
          smtpServer: {
            host: '${env.FASRUN_KEYCLOAK_SMTP_HOST}',
            port: '${env.FASRUN_KEYCLOAK_SMTP_PORT:587}',
            from: '${env.FASRUN_KEYCLOAK_SMTP_FROM}',
            starttls: '${env.FASRUN_KEYCLOAK_SMTP_STARTTLS:true}',
            ssl: '${env.FASRUN_KEYCLOAK_SMTP_TLS:false}',
            ...(env.FASRUN_KEYCLOAK_SMTP_USER
              ? {
                  auth: 'true',
                  user: '${env.FASRUN_KEYCLOAK_SMTP_USER}',
                  password: '${env.FASRUN_KEYCLOAK_SMTP_PASSWORD}',
                }
              : {}),
          },
        }
      : {}),
    internationalizationEnabled: true,
    supportedLocales: ['zh-CN', 'zh-TW', 'en'],
    defaultLocale: 'zh-CN',
    registrationAllowed: false,
    // Pre-provisioned users have one display name. Do not interrupt SSO for a Western surname.
    requiredActions: [
      {
        alias: 'UPDATE_PASSWORD',
        name: 'Update Password',
        providerId: 'UPDATE_PASSWORD',
        enabled: true,
        defaultAction: false,
        priority: 10,
      },
      {
        alias: 'VERIFY_PROFILE',
        name: 'Verify Profile',
        providerId: 'VERIFY_PROFILE',
        enabled: false,
        defaultAction: false,
        priority: 90,
      },
    ],
    bruteForceProtected: true,
    clients: [
      ...(env.FASRUN_KEYCLOAK_ADMIN_CLIENT_SECRET
        ? [
            {
              clientId: env.FASRUN_KEYCLOAK_ADMIN_CLIENT_ID || 'fasrun-admin-sync',
              enabled: true,
              protocol: 'openid-connect',
              standardFlowEnabled: false,
              directAccessGrantsEnabled: false,
              publicClient: false,
              serviceAccountsEnabled: true,
              defaultClientScopes: ['basic', 'roles', 'kc-admin-api'],
              secret: '${env.FASRUN_KEYCLOAK_ADMIN_CLIENT_SECRET}',
            },
          ]
        : []),
      {
        ...client,
        clientId: 'fasrun-web',
        standardFlowEnabled: true,
        redirectUris: [portalUrl + '/auth/callback'],
        webOrigins: [portalUrl],
        attributes: { 'pkce.code.challenge.method': 'S256', 'post.logout.redirect.uris': portalUrl + '/auth/login' },
      },
      {
        ...client,
        clientId: 'fasrun-cli',
        standardFlowEnabled: false,
        attributes: { 'oauth2.device.authorization.grant.enabled': 'true' },
      },
    ],
    identityProviders:
      !plan.identityProvider.feishu.enabled && !plan.identityProvider.slack?.enabled
        ? []
        : plan.identityProvider.provider === 'slack'
          ? [
              {
                alias: 'slack',
                providerId: 'oidc',
                displayName: 'Slack',
                enabled: true,
                trustEmail: false,
                storeToken: false,
                config: {
                  issuer: 'https://slack.com',
                  authorizationUrl: 'https://slack.com/openid/connect/authorize',
                  tokenUrl: 'https://slack.com/api/openid.connect.token',
                  userInfoUrl: 'https://slack.com/api/openid.connect.userInfo',
                  jwksUrl: 'https://slack.com/openid/connect/keys',
                  validateSignature: 'true',
                  useJwksUrl: 'true',
                  disableUserInfo: 'true',
                  clientId: '${env.FASRUN_SLACK_CLIENT_ID}',
                  clientSecret: '${env.FASRUN_SLACK_CLIENT_SECRET}',
                  clientAuthMethod: 'client_secret_post',
                  defaultScope: 'openid profile email',
                  syncMode: 'IMPORT',
                  fasrunTeam: plan.identityProvider.slack.teamId,
                },
              },
            ]
          : [
              {
                alias: 'feishu',
                providerId: 'oidc',
                displayName: '飞书',
                enabled: true,
                trustEmail: false,
                storeToken: false,
                firstBrokerLoginFlowAlias: 'first broker login',
                config: {
                  authorizationUrl: 'https://open.feishu.cn/open-apis/authen/v1/authorize',
                  tokenUrl: 'https://open.feishu.cn/open-apis/authen/v1/oidc/access_token',
                  userInfoUrl: 'https://open.feishu.cn/open-apis/authen/v1/user_info',
                  clientId: '${env.FASRUN_FEISHU_APP_ID}',
                  clientSecret: '${env.FASRUN_FEISHU_APP_SECRET}',
                  clientAuthMethod: 'client_secret_post',
                  syncMode: 'IMPORT',
                },
              },
            ],
    users: [
      ...(env.FASRUN_KEYCLOAK_ADMIN_CLIENT_SECRET
        ? [
            {
              username: 'service-account-' + (env.FASRUN_KEYCLOAK_ADMIN_CLIENT_ID || 'fasrun-admin-sync'),
              enabled: true,
              serviceAccountClientId: env.FASRUN_KEYCLOAK_ADMIN_CLIENT_ID || 'fasrun-admin-sync',
              clientRoles: { 'realm-management': ['manage-users', 'view-users', 'query-users'] },
            },
          ]
        : []),
      ...accounts
        .filter((account) => account !== owner)
        .map(({ memberId, username, role, name, email, subject }) => {
          const local = role === 'platform_admin';
          const userOrg = local ? plan.platformOrganization : organization;
          const linkSubject = local ? (owner && owner.subject !== owner.memberId ? owner.subject : undefined) : subject;
          const linked = !!linkSubject && linkSubject !== memberId;
          return {
            id: local ? (subject ?? memberId) : memberId,
            username,
            enabled: local || linked,
            firstName: name,
            email,
            attributes: {
              org_id: [userOrg.id],
              ...(local && owner ? { org_ids: [userOrg.id, organization.id] } : {}),
              org_name: [userOrg.name],
              org_slug: [userOrg.slug],
              member_id: [memberId],
              roles: [role],
              ...(local ? {} : { team_id: [team.id], team_name: [team.name] }),
            },
            ...(linked
              ? {
                  federatedIdentities: [
                    { identityProvider: plan.identityProvider.provider, userId: linkSubject, userName: username },
                  ],
                }
              : {}),
            ...(local
              ? {
                  credentials: [{ type: 'password', value: '${env.FASRUN_STARTUP_ADMIN_PASSWORD}', temporary: true }],
                  requiredActions: ['UPDATE_PASSWORD'],
                }
              : {}),
          };
        }),
    ],
  };
}
