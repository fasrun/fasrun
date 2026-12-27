<#import "template.ftl" as layout>
<@layout.registrationLayout step="fasrunMfaTitle" number="3"; section>
  <#if section == "form">
    <div class="view-header"><h1 class="view-title">${msg("fasrunSetupOtp")}</h1><p class="view-subtitle">${msg("fasrunScan")}</p></div>
<img class="totp-qr" alt="QR" src="data:image/png;base64,${totp.totpSecretQrCode}"/>
<code class="device-code-value">${totp.totpSecretEncoded}</code><button hidden type="button" id="copy" class="btn btn-secondary" data-manual="${msg("fasrunManual")}" data-done="${msg("fasrunCopied")}">${msg("fasrunCopy")}</button>
<form id="kc-totp-settings-form" method="post" action="${url.loginAction}">
<input type="hidden" name="totpSecret" value="${totp.totpSecret}"/>
<label class="field-label" for="userLabel">${msg("fasrunDevice")}</label><input class="field-input" id="userLabel" name="userLabel" required/>
<label for="otp">${msg("fasrunOtp")}</label><div class="otp-wrap"><input class="field-input" id="otp" name="totp" required autocomplete="one-time-code" inputmode="numeric"/><div class="otp-grid" aria-hidden="true" hidden><span class="otp-box"></span><span class="otp-box"></span><span class="otp-box"></span><span class="otp-box"></span><span class="otp-box"></span><span class="otp-box"></span></div></div>
<button id="saveTOTP" class="btn btn-primary btn-full" type="submit">${msg("fasrunVerify")}</button></form>
  </#if>
</@layout.registrationLayout>
