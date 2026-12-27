<#import "template.ftl" as layout><@layout.emailLayout>${msg("executeActionsSubject")}
${link}
${msg("expires")} ${linkExpirationFormatter(linkExpiration)}
${msg("ignore")}</@layout.emailLayout>