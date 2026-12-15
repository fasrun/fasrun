<#import "template.ftl" as layout>
<@layout.registrationLayout>
  <#if section == "form">
    <h2 class="fasrun-auth-subtitle">${msg("fasrunMfaTitle")}</h2>
    <p class="fasrun-auth-subtitle">${msg("fasrunMfaSubtitle")}</p>
    <form id="kc-otp-login-form" action="${url.loginAction}" method="post">
      <div class="fasrun-field">
        <label for="otp">${msg("loginOtpOneTime")}</label>
        <input id="otp" name="otp" type="text" inputmode="numeric" autocomplete="one-time-code" class="fasrun-tabular-nums" />
      </div>
      <div class="fasrun-field">
        <button id="kc-login-otp" class="fasrun-btn-primary" type="submit">${msg("doLogIn")}</button>
      </div>
    </form>
  </#if>
</@layout.registrationLayout>
