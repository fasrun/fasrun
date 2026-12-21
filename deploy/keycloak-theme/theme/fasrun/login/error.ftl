<#import "template.ftl" as layout>
<@layout.registrationLayout step="fasrunErrorTitle" number="!"; section>
  <#if section == "form">
    <div class="view-header"><h1 class="view-title"><#if message?has_content && (message.summary == msg("expiredCodeMessage") || message.summary == msg("loginTimeout"))>${msg("fasrunExpired")}<#else>${msg("fasrunErrorTitle")}</#if></h1></div>
    <#if !(skipLink?? && skipLink)>
      <#if client?? && client.baseUrl?has_content>
        <a class="btn btn-primary btn-full" href="${client.baseUrl}">${msg("fasrunReturn")}</a>
      </#if>
    </#if>
  </#if>
</@layout.registrationLayout>
