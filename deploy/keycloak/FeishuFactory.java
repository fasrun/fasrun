package dev.fasrun.identity;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.ws.rs.core.UriBuilder;
import java.io.IOException;
import java.util.Map;
import org.keycloak.broker.oidc.OIDCIdentityProvider;
import org.keycloak.broker.oidc.OIDCIdentityProviderConfig;
import org.keycloak.broker.oidc.OIDCIdentityProviderFactory;
import org.keycloak.broker.provider.AuthenticationRequest;
import org.keycloak.broker.provider.BrokeredIdentityContext;
import org.keycloak.broker.provider.IdentityBrokerException;
import org.keycloak.broker.provider.UserAuthenticationIdentityProvider.AuthenticationCallback;
import org.keycloak.events.EventBuilder;
import org.keycloak.http.simple.SimpleHttp;
import org.keycloak.http.simple.SimpleHttpRequest;
import org.keycloak.models.FederatedIdentityModel;
import org.keycloak.models.IdentityProviderModel;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.RealmModel;
import org.keycloak.models.UserModel;
import org.keycloak.sessions.AuthenticationSessionModel;
import org.keycloak.util.JsonSerialization;

/**
 * Feishu's v1 OIDC endpoints use an application bearer and a JSON data envelope.
 * Keep Keycloak's state/session validation, dispatch only the configured Feishu alias here.
 */
public final class FeishuFactory extends OIDCIdentityProviderFactory {
    private static final String API = "https://open.feishu.cn/open-apis/";

    @Override public int order() { return 10; }

    @Override public OIDCIdentityProvider create(KeycloakSession session, IdentityProviderModel model) {
        if ("slack".equals(model.getAlias()) && "fasrun".equals(session.getContext().getRealm().getName())) {
            return new Slack(session, new OIDCIdentityProviderConfig(model));
        }
        if (!"feishu".equals(model.getAlias()) || !"fasrun".equals(session.getContext().getRealm().getName())) {
            return super.create(session, model);
        }
        return new Feishu(session, new OIDCIdentityProviderConfig(model));
    }

    public static final class Slack extends OIDCIdentityProvider {
        Slack(KeycloakSession session, OIDCIdentityProviderConfig config) { super(session, config); }

        @Override protected BrokeredIdentityContext extractIdentity(org.keycloak.representations.AccessTokenResponse response,
                String accessToken, org.keycloak.representations.JsonWebToken token) throws IOException {
            String team = getConfig().getConfig().get("fasrunTeam");
            if (team == null || team.isBlank() || !team.equals(token.getOtherClaims().get("https://slack.com/team_id"))) {
                throw new IdentityBrokerException("Unexpected Slack workspace");
            }
            String id = team + "." + token.getSubject();
            var linked = session.users().getUserByFederatedIdentity(session.getContext().getRealm(),
                new FederatedIdentityModel("slack", id, id));
            if (linked == null || !linked.isEnabled() || linked.getFirstAttribute("member_id") == null || linked.getFirstAttribute("member_id").isBlank()) {
                throw new IdentityBrokerException("Unregistered Slack account");
            }
            var identity = super.extractIdentity(response, accessToken, token);
            identity.setId(id);
            identity.setUsername(linked.getUsername());
            return identity;
        }
    }

    static String required(JsonNode object, String field) {
        String value = object.path(field).asText("");
        if (value.isBlank()) throw new IdentityBrokerException("Missing Feishu field: " + field);
        return value;
    }

    static JsonNode success(JsonNode response) {
        if (response.path("code").asInt(-1) != 0) throw new IdentityBrokerException("Feishu rejected the request");
        return response;
    }

    public static final class Feishu extends OIDCIdentityProvider {
        Feishu(KeycloakSession session, OIDCIdentityProviderConfig config) {
            super(session, config);
            if (!(API + "authen/v1/authorize").equals(config.getAuthorizationUrl())
                || !(API + "authen/v1/oidc/access_token").equals(config.getTokenUrl())
                || !(API + "authen/v1/user_info").equals(config.getUserInfoUrl())) {
                throw new IdentityBrokerException("Unexpected Feishu endpoint");
            }
        }

        @Override protected UriBuilder createAuthorizationUrl(AuthenticationRequest request) {
            // Feishu v1 sign-in needs no extra API permissions. Keycloak adds OIDC
            // scopes even for imported realms with empty defaults (Feishu error 20043).
            return super.createAuthorizationUrl(request)
                .replaceQueryParam("scope")
                .queryParam("app_id", getConfig().getClientId());
        }

        @Override public Object callback(RealmModel realm, AuthenticationCallback callback, EventBuilder event) {
            return new FeishuEndpoint(callback, realm, event, this);
        }

        @Override public BrokeredIdentityContext getFederatedIdentity(String response) {
            try {
                JsonNode grant = success(JsonSerialization.readValue(response, JsonNode.class)).path("data");
                String token = required(grant, "access_token");
                // Resolve the identity over the authenticated back channel, never from an unverified JWT.
                JsonNode profile = success(SimpleHttp.create(session).doGet(getConfig().getUserInfoUrl())
                    .auth(token).asJson()).path("data");
                String id = required(profile, "open_id");
                var link = new FederatedIdentityModel("feishu", id, id);
                var user = session.users().getUserByFederatedIdentity(session.getContext().getRealm(), link);
                if (user == null || !user.isEnabled() || user.getFirstAttribute("member_id") == null || user.getFirstAttribute("member_id").isBlank()) {
                    throw new IdentityBrokerException("Unregistered Feishu account");
                }
                var identity = new BrokeredIdentityContext(id, getConfig());
                identity.setUsername(user.getUsername());
                identity.setFirstName(required(profile, "name"));
                identity.setEmail(profile.path("email").asText(""));
                return identity;
            } catch (IOException e) {
                throw new IdentityBrokerException("Cannot read Feishu identity");
            }
        }

        @Override public void updateBrokeredUser(KeycloakSession session, RealmModel realm,
                                                  UserModel user, BrokeredIdentityContext identity) {
            user.setFirstName(identity.getFirstName());
            if (!identity.getEmail().isBlank() && !identity.getEmail().equals(user.getEmail())) {
                user.setEmail(identity.getEmail());
                user.setEmailVerified(false);
            }
        }

        // No upstream ID-token claims or Feishu tokens are used in the Keycloak session.
        @Override public void preprocessFederatedIdentity(KeycloakSession session, RealmModel realm, BrokeredIdentityContext user) {}
        @Override public void authenticationFinished(AuthenticationSessionModel session, BrokeredIdentityContext user) {}

        public static final class FeishuEndpoint extends Endpoint {
            private final OIDCIdentityProviderConfig config;

            FeishuEndpoint(AuthenticationCallback callback, RealmModel realm, EventBuilder event, Feishu provider) {
                super(callback, realm, event, provider);
                config = provider.getConfig();
            }

            @Override public SimpleHttpRequest generateTokenRequest(String code) {
                try {
                    var http = SimpleHttp.create(session);
                    var app = success(http.doPost(API + "auth/v3/app_access_token/internal")
                        .json(Map.of("app_id", config.getClientId(), "app_secret", config.getClientSecret())).asJson());
                    return http.doPost(config.getTokenUrl()).auth(required(app, "app_access_token"))
                        .json(Map.of("grant_type", "authorization_code", "code", code));
                } catch (IOException e) {
                    throw new IdentityBrokerException("Cannot authorize Feishu application");
                }
            }
        }
    }
}
