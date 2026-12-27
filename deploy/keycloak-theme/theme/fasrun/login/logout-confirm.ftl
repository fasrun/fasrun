<#import "template.ftl" as layout>
<@layout.registrationLayout step="fasrunSso" number="1"; section>
  <#if section == "form">
    <div class="view-header"><h1 class="view-title">${msg("fasrunLogout")}</h1></div><form method="post" action="${url.logoutConfirmAction}"><input type="hidden" name="session_code" value="${logoutConfirm.code}"/><button class="btn btn-primary btn-full" name="confirmLogout" value="true">${msg("fasrunLogout")}</button></form>
  </#if>
</@layout.registrationLayout>
