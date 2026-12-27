<#import "template.ftl" as layout><@layout.emailLayout><h2>${msg("emailVerificationSubject")}</h2><p><a style="display:inline-block;padding:10px 18px;border-radius:8px;background:#1d4ed8;color:white;text-decoration:none" href="${link}">${msg("emailVerificationSubject")}</a></p>
<p>${msg("expires")} ${linkExpirationFormatter(linkExpiration)}</p>
<p>${msg("ignore")}</p>
</@layout.emailLayout>