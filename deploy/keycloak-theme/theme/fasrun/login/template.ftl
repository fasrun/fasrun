<#macro registrationLayout bodyClass="" displayMessage=true displayInfo=false displayRequiredFields=false step="fasrunAuth" number="1">
<!DOCTYPE html>
<html lang="${(locale.currentLanguageTag)!'zh-CN'}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${msg("fasrunBrand")} · Team ${msg("fasrunAuth")}</title>
  <#list properties.styles?split(' ') as style>
    <link href="${url.resourcesPath}/${style}" rel="stylesheet" />
  </#list>
  <script src="${url.resourcesPath}/js/auth.js" defer></script>
</head>
<body class="fasrun-auth-body ${bodyClass}">
<div class="split-shell">
  <aside class="studio-panel">
    <header class="brand-bar">
      <span class="brand-icon-box" aria-hidden="true"></span>
      <span class="brand-wordmark">Fasrun 帆驭</span>
      <span class="brand-team-badge">Team</span>
    </header>
    <div class="hardware-stage" aria-hidden="true"><div class="hardware-rig"></div></div>
    <div class="context-stack">
      <div class="context-row"><span class="context-row-left"><span class="context-check">✓</span><#if realm.displayName?has_content>${realm.displayName}<#else>Fasrun Team</#if></span></div>
      <div class="context-row"><span class="context-row-left"><span class="node-live-dot"></span>${msg("fasrunManaged")}</span></div>
      <div class="context-row is-active"><span class="context-row-left"><span class="context-step-badge" id="number">${number}</span><span id="step" data-local="${msg("fasrunLocalEmergencySummary")}">${msg(step)}</span></span></div>
    </div>
  </aside>
  <main class="auth-panel" aria-label="${msg("fasrunAuth")}">
    <div class="auth-topbar"><#if realm.internationalizationEnabled && locale?? && locale.supported?size gt 1>
      <nav class="lang-switch" aria-label="${locale.current}">
        <#list locale.supported as lang>
          <a class="lang-btn<#if lang.languageTag == locale.currentLanguageTag> is-active</#if>" href="${lang.url}" hreflang="${lang.languageTag}"><#if lang.languageTag == "en">EN<#elseif lang.languageTag?starts_with("zh")>中文<#else>${lang.label}</#if></a>
        </#list>
      </nav>
    </#if></div>
    <div class="auth-center"><div class="auth-slot view-animate"><#if displayMessage><#if message?has_content><div class="alert alert-error" role="alert">${kcSanitize(message.summary)?no_esc}</div></#if></#if><#nested "form"></div></div>
    <footer class="auth-footer">Fasrun · ${msg("fasrunManaged")}<#if realm.internationalizationEnabled && locale?? && locale.supported?size == 2><#list locale.supported as lang><#if lang.languageTag != locale.currentLanguageTag> · <a class="footer-lang-link" href="${lang.url}">${locale.current}</a></#if></#list></#if></footer>
  </main>
</div>
</body>
</html>
</#macro>
