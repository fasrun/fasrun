<#import "template.ftl" as layout>
<@layout.registrationLayout step="fasrunDeviceConfirmTitle" number="2"; section>
  <#if section == "form">
    <div class="view-header"><h1 class="view-title">${msg("fasrunDeviceConfirmTitle")}</h1></div>
    <div class="meta-card">
      <div class="meta-row"><span class="meta-key">${msg("fasrunDeviceConfirmClientLabel")}</span><strong class="meta-val" data-testid="device-client-name">${client.name!client.clientId}</strong></div>
      <div class="meta-row"><span class="meta-key">${msg("fasrunDeviceConfirmScopesLabel")}</span><ul class="scope-list meta-val" data-testid="device-scopes"><#list oauth.clientScopesRequested as scope><li>${advancedMsg(scope.consentScreenText)}</li><#else><li>${msg("fasrunNoScopes")}</li></#list></ul></div>
    </div>
    <#if oauth.userCode?has_content><div class="device-code-wrap">
        <div class="field-label">${msg("fasrunDeviceConfirmCodeLabel")}</div>
        <div class="device-code-box">
          <span class="device-code-value" data-testid="device-user-code">${oauth.userCode}</span>
          <button hidden type="button" class="copy-code-btn" aria-live="polite" id="copy" data-done="${msg("fasrunCopied")}" data-manual="${msg("fasrunManual")}">${msg("fasrunCopy")}</button>
        </div>
      </div></#if>
    <p class="alert alert-warning">${msg("fasrunCheck")}</p>
    <form action="${url.oauthAction}" method="post">
      <input type="hidden" name="code" value="${oauth.code}" />
      <div class="btn-row-2">
        <button id="kc-cancel" name="cancel" class="btn btn-danger-outline" type="submit">${msg("fasrunDeviceDeny")}</button>
        <button id="kc-login" name="accept" class="btn btn-primary" type="submit">${msg("fasrunDeviceApprove")}</button>
      </div>
    </form>
  </#if>
</@layout.registrationLayout>
