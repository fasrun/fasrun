<#macro registrationLayout bodyClass="" displayMessage=true>
<!DOCTYPE html>
<html lang="${locale.currentLanguageTag!'zh-CN'}" data-theme="light">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${msg("fasrunBrand")}</title>
  <#if properties.styles?has_content>
    <#list properties.styles?split(' ') as style>
      <link href="${url.resourcesPath}/${style}" rel="stylesheet" />
    </#list>
  </#if>
</head>
<body class="fasrun-auth-body ${bodyClass}">
  <main class="fasrun-auth-card" role="main" aria-label="${msg('fasrunBrand')}">
    <h1 class="fasrun-auth-brand">Fasrun 帆驭</h1>
    <#if displayMessage && message?has_content>
      <div class="fasrun-alert-error" role="alert">${kcSanitize(message.summary)?no_esc}</div>
    </#if>
    <#nested "form">
  </main>
</body>
</html>
</#macro>
