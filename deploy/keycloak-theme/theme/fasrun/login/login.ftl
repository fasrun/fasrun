<#import "template.ftl" as layout>
<@layout.registrationLayout step="fasrunSso" number="1"; section>
  <#if section == "form">
    <#assign hasFeishu = false>
    <#list (social.providers)![] as provider><#if provider.alias == "feishu"><#assign hasFeishu=true></#if></#list>
    <div class="providers">
      <div class="view-header"><h1 class="view-title"><#if realm.displayName?has_content>${msg("fasrunOrg",realm.displayName)}<#else>${msg("fasrunSignIn")}</#if></h1><p class="view-subtitle"><#if hasFeishu>${msg("fasrunLoginSubtitle")}<#elseif (social.providers)?has_content>${msg("fasrunProviderHint")}</#if></p></div>
      <#if (social.providers)?has_content>
        <#list social.providers as p>
          <a id="social-${p.alias}" class="btn btn-full btn-primary <#if p.alias == 'feishu'>feishu<#elseif p.alias == 'slack'>slack<#elseif p.alias == 'github'>github<#else>oidc</#if>" href="${p.loginUrl}">
<#if p.alias == 'feishu'>${msg("fasrunFeishuLogin")}<#elseif p.alias == 'slack'>${msg("fasrunSlackLogin")}<#elseif p.alias == 'github'>${msg("fasrunGitHubLogin")}<#else>${msg("fasrunOidcLogin",p.displayName!p.alias)}</#if>
          </a>
        </#list>
      </#if>
      <p class="soft-caption"><#if hasFeishu>${msg("fasrunCaption")}</#if></p>
      <#if (social.providers)?has_content><div class="divider">${msg("fasrunOr")}</div></#if>
    </div>
    <#if realm.password>
      <details class="fasrun-local-emergency" data-testid="local-emergency-login"<#if !((social.providers)?has_content) || (message?has_content && message.type == "error" && (login.username)?has_content)> open</#if>>
      <summary class="btn btn-ghost-entry btn-full">${msg("fasrunLocalEmergencySummary")}</summary>
      <div class="view-header"><h1 class="view-title">${msg("fasrunLocal")}</h1></div>
      <form id="kc-form-login" action="${url.loginAction}" method="post">
        <div class="field-group">
          <label class="field-label" for="username">${msg("fasrunAccount")}</label>
          <input class="field-input" id="username" name="username" type="text" autocomplete="username" required value="${(login.username)!''}" placeholder="${msg("fasrunUsername")}" />
        </div>
        <div class="field-group">
          <label class="field-label" id="label-password" for="password">${msg("fasrunPassword")}</label>
          <div class="input-wrap">
            <input class="field-input has-suffix" id="password" name="password" type="password" required autocomplete="current-password" placeholder="${msg("fasrunPassHint")}" />
            <button type="button" hidden id="reveal" class="input-suffix-btn" aria-controls="password" aria-describedby="label-password" aria-pressed="false" aria-label="${msg("fasrunShow")}" data-show="${msg("fasrunShow")}" data-hide="${msg("fasrunHide")}"></button>
          </div>
        </div>
        <button id="kc-login" class="btn btn-primary btn-full" type="submit">${msg("fasrunSignIn")}</button>
      </form>
      <#if realm.resetPasswordAllowed><a href="${url.loginResetCredentialsUrl}">${msg("fasrunReset")}</a></#if>
      <p class="alert alert-warning">${msg("fasrunEmergency")}</p>
      <button hidden type="button" id="back" class="btn btn-link btn-full">← ${msg("fasrunBack")}</button>
    </details>
    </#if>
  </#if>
</@layout.registrationLayout>
