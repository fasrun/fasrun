<#import "template.ftl" as layout>
<@layout.registrationLayout step="fasrunDeviceVerifyTitle" number="1"; section>
  <#if section == "form">
    <div class="view-header"><h1 class="view-title">${msg("fasrunDeviceVerifyTitle")}</h1><p class="view-subtitle">${msg("fasrunDeviceVerifySubtitle")}</p></div>
    <form id="kc-user-verify-device-user-code-form" action="${url.oauth2DeviceVerificationAction}" method="post">
      <label class="field-label" for="device-user-code">${msg("fasrunDeviceConfirmCodeLabel")}</label>
      <input class="field-input mono" id="device-user-code" name="device_user_code" type="text" required autocomplete="off" />
      <button id="kc-submit" class="btn btn-primary btn-full" type="submit">${msg("fasrunVerify")}</button>
    </form>
  </#if>
</@layout.registrationLayout>
