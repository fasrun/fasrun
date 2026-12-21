<#import "template.ftl" as layout>
<@layout.registrationLayout step="fasrunExpired" number="!"; section>
  <#if section == "form">
    <div class="view-header"><h1 class="view-title">${msg("fasrunExpired")}</h1></div>
    <#if url.loginRestartFlowUrl?has_content>
      <a class="btn btn-primary btn-full" href="${url.loginRestartFlowUrl}">${msg("fasrunRestart")}</a>
    </#if>
  </#if>
</@layout.registrationLayout>
