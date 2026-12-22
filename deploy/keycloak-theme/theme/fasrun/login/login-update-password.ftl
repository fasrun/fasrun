<#import "template.ftl" as layout>
<@layout.registrationLayout step="fasrunUpdatePassword" number="1" displayMessage=(message?has_content && message.type == "error" && !messagesPerField.existsError("password","password-confirm")); section>
  <#if section == "form">
    <div class="view-header"><h1 class="view-title">${msg("fasrunUpdatePassword")}</h1><p class="view-subtitle">${msg("fasrunUpdatePasswordHint")}</p></div>
    <form id="kc-passwd-update-form" action="${url.loginAction}" method="post">
        <div class="field-group">
          <label class="field-label" id="label-password-new" for="password-new">${msg("fasrunNewPassword")}</label>
          <div class="input-wrap">
            <input class="field-input has-suffix" id="password-new" name="password-new" type="password" required autocomplete="new-password" placeholder="${msg("fasrunNewPasswordHint")}" autofocus<#if messagesPerField.existsError("password")> aria-invalid="true" aria-describedby="error-password-new"</#if> />
            <button type="button" hidden id="reveal-password-new" class="input-suffix-btn" aria-controls="password-new" aria-describedby="label-password-new" aria-pressed="false" aria-label="${msg("fasrunShow")}" data-show="${msg("fasrunShow")}" data-hide="${msg("fasrunHide")}"></button>
          </div><#if messagesPerField.existsError("password")><span id="error-password-new" class="field-error" role="alert">${kcSanitize(messagesPerField.get("password"))?no_esc}</span></#if>
        </div>
        <div class="field-group">
          <label class="field-label" id="label-password-confirm" for="password-confirm">${msg("fasrunConfirmPassword")}</label>
          <div class="input-wrap">
            <input class="field-input has-suffix" id="password-confirm" name="password-confirm" type="password" required autocomplete="new-password" placeholder="${msg("fasrunConfirmPasswordHint")}"<#if messagesPerField.existsError("password-confirm")> aria-invalid="true" aria-describedby="error-password-confirm"</#if> />
            <button type="button" hidden id="reveal-password-confirm" class="input-suffix-btn" aria-controls="password-confirm" aria-describedby="label-password-confirm" aria-pressed="false" aria-label="${msg("fasrunShow")}" data-show="${msg("fasrunShow")}" data-hide="${msg("fasrunHide")}"></button>
          </div><#if messagesPerField.existsError("password-confirm")><span id="error-password-confirm" class="field-error" role="alert">${kcSanitize(messagesPerField.get("password-confirm"))?no_esc}</span></#if>
        </div>
        <label class="logout-others">
          <input type="checkbox" id="logout-sessions" name="logout-sessions" value="on" />
          ${msg("fasrunLogoutOthers")}
        </label>
        <button class="btn btn-primary btn-full" name="login" type="submit">${msg("fasrunSavePassword")}</button>
        <#if isAppInitiatedAction??><button class="btn btn-link btn-full" type="submit" name="cancel-aia" value="true" formnovalidate>${msg("doCancel")}</button></#if>
    </form>
  </#if>
</@layout.registrationLayout>
