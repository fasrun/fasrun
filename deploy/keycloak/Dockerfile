FROM quay.io/keycloak/keycloak:26.8.2 AS builder
COPY FeishuFactory.java /tmp/
RUN mkdir -p /tmp/classes/META-INF/services && \
    java -cp '/opt/keycloak/lib/lib/main/*' -m jdk.compiler/com.sun.tools.javac.Main -proc:none -d /tmp/classes /tmp/FeishuFactory.java && \
    echo dev.fasrun.identity.FeishuFactory > /tmp/classes/META-INF/services/org.keycloak.broker.provider.IdentityProviderFactory && \
    java -m jdk.jartool/sun.tools.jar.Main cf /tmp/feishu.jar -C /tmp/classes .

FROM quay.io/keycloak/keycloak:26.8.2
COPY --from=builder /tmp/feishu.jar /opt/keycloak/providers/feishu.jar
