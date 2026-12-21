<#import "template.ftl" as layout>
<@layout.registrationLayout step="fasrunMfaTitle" number="3"; section>
  <#if section == "form">
    <div class="view-header"><h1 class="view-title">${msg("fasrunMfaTitle")}</h1><p class="view-subtitle">${msg("fasrunMfaSubtitle")}</p></div>
    <form id="kc-otp-login-form" action="${url.loginAction}" method="post">
      <label class="field-label" for="otp">${msg("fasrunOtp")}</label>
      <div class="otp-wrap">
        <input class="field-input" id="otp" name="otp" type="text" inputmode="numeric" required autocomplete="one-time-code" />
        <div class="otp-grid" aria-hidden="true" hidden><span class="otp-box"></span><span class="otp-box"></span><span class="otp-box"></span><span class="otp-box"></span><span class="otp-box"></span><span class="otp-box"></span></div>
      </div>
      <button id="kc-login-otp" class="btn btn-primary btn-full" type="submit">${msg("fasrunVerify")}</button>
    </form>
  </#if>
</@layout.registrationLayout>
