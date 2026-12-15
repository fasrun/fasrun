<#import "template.ftl" as layout>
<@layout.registrationLayout>
  <#if section == "form">
    <h2 class="fasrun-auth-subtitle">${msg("fasrunDeviceConfirmTitle")}</h2>
    <div class="fasrun-field">
      <label>${msg("fasrunDeviceConfirmClientLabel")}</label>
      <strong data-testid="device-client-name">${client.name!client.clientId}</strong>
    </div>
    <#if oauth.userCode?has_content>
      <div class="fasrun-field">
        <label>${msg("fasrunDeviceConfirmCodeLabel")}</label>
        <div class="fasrun-device-code" data-testid="device-user-code">${oauth.userCode}</div>
      </div>
    </#if>
    <div class="fasrun-field">
      <label>${msg("fasrunDeviceConfirmScopesLabel")}</label>
      <ul class="fasrun-scope-list" data-testid="device-scopes">
        <#list oauth.clientScopesRequested as clientScope>
          <li>${advancedMsg(clientScope.consentScreenText)}</li>
        </#list>
      </ul>
    </div>
    <form action="${url.oauthAction}" method="post">
      <input type="hidden" name="code" value="${oauth.code}" />
      <div class="fasrun-actions-row">
        <button id="kc-cancel" name="cancel" class="fasrun-btn-secondary" type="submit">${msg("fasrunDeviceDeny")}</button>
        <button id="kc-login" name="accept" class="fasrun-btn-primary" type="submit">${msg("fasrunDeviceApprove")}</button>
      </div>
    </form>
  </#if>
</@layout.registrationLayout>
