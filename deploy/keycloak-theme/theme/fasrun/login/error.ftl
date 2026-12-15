<#import "template.ftl" as layout>
<@layout.registrationLayout displayMessage=false>
  <#if section == "form">
    <h2 class="fasrun-auth-subtitle">${msg("fasrunErrorTitle")}</h2>
    <div class="fasrun-alert-error" role="alert">${kcSanitize(message.summary)?no_esc}</div>
    <#if client?? && client.baseUrl?has_content>
      <a class="fasrun-btn-secondary" href="${client.baseUrl}">${msg("backToApplication")}</a>
    </#if>
  </#if>
</@layout.registrationLayout>
