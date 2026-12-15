<#import "template.ftl" as layout>
<@layout.registrationLayout>
  <#if section == "form">
    <p class="fasrun-auth-subtitle">${msg("fasrunLoginSubtitle")}</p>
    <#if social.providers??>
      <#list social.providers as p>
        <a id="social-${p.alias}" class="fasrun-btn-primary" href="${p.loginUrl}">
          <#if p.alias == "feishu">${msg("fasrunFeishuLogin")}<#else>${p.displayName!p.alias}</#if>
        </a>
      </#list>
    <#else>
      <a id="social-feishu" class="fasrun-btn-primary" href="${url.loginUrl}">${msg("fasrunFeishuLogin")}</a>
    </#if>

    <#if realm.password>
      <details class="fasrun-local-emergency" data-testid="local-emergency-login">
        <summary>${msg("fasrunLocalEmergencySummary")}</summary>
        <form id="kc-form-login" action="${url.loginAction}" method="post">
          <div class="fasrun-field">
            <label for="username">${msg("usernameOrEmail")}</label>
            <input id="username" name="username" type="text" autocomplete="username" value="${(login.username!'')}" />
          </div>
          <div class="fasrun-field">
            <label for="password">${msg("password")}</label>
            <input id="password" name="password" type="password" autocomplete="current-password" />
          </div>
          <div class="fasrun-field">
            <button id="kc-login" class="fasrun-btn-secondary" type="submit">${msg("doLogIn")}</button>
          </div>
        </form>
      </details>
    </#if>
  </#if>
</@layout.registrationLayout>
