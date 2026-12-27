<#import "template.ftl" as layout>
<@layout.registrationLayout step="fasrunSso" number="1"; section>
  <#if section == "form">
    <#if !skipLink??><#if pageRedirectUri?has_content><a class="btn btn-primary" href="${pageRedirectUri}">${msg("fasrunContinue")}</a><#elseif actionUri?has_content><a class="btn btn-primary" href="${actionUri}">${msg("fasrunContinue")}</a><#elseif (client.baseUrl)?has_content><a href="${client.baseUrl}">${msg("fasrunBack")}</a></#if></#if>
  </#if>
</@layout.registrationLayout>
