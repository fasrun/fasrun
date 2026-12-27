<#import "template.ftl" as layout>
<@layout.registrationLayout step="fasrunSso" number="1"; section>
  <#if section == "form">
    <div class="view-header"><h1 class="view-title">${msg("fasrunReset")}</h1></div><form method="post" action="${url.loginAction}"><label for="username">${msg("fasrunAccount")}</label><input required name="username" id="username" class="field-input" autocomplete="username" value="${(auth.attemptedUsername)!''}"/><button id="reset" class="btn btn-primary btn-full" type="submit">${msg("fasrunSend")}</button></form><a href="${url.loginUrl}">${msg("fasrunBack")}</a>
  </#if>
</@layout.registrationLayout>
