<#import "template.ftl" as layout><@layout.emailLayout>${msg("passwordResetSubject")}
${link}
${msg("expires")} ${linkExpirationFormatter(linkExpiration)}
${msg("ignore")}</@layout.emailLayout>