<#import "template.ftl" as layout>
<@layout.registrationLayout>
  <#if section == "form">
    <h2 class="fasrun-auth-subtitle">${msg("fasrunDeviceVerifyTitle")}</h2>
    <p class="fasrun-auth-subtitle">${msg("fasrunDeviceVerifySubtitle")}</p>
    <form id="kc-user-verify-device-user-code-form" action="${url.oauth2DeviceVerificationAction}" method="post">
      <div class="fasrun-field">
        <label for="device-user-code">${msg("fasrunDeviceConfirmCodeLabel")}</label>
        <input id="device-user-code" name="device_user_code" type="text" autocomplete="off" class="fasrun-tabular-nums" />
      </div>
      <div class="fasrun-field">
        <button class="fasrun-btn-primary" type="submit">${msg("doSubmit")}</button>
      </div>
    </form>
  </#if>
</@layout.registrationLayout>
