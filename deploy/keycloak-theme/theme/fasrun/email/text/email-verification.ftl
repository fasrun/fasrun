<#import "template.ftl" as layout><@layout.emailLayout>${msg("emailVerificationSubject")}
${link}
${msg("expires")} ${linkExpirationFormatter(linkExpiration)}
${msg("ignore")}</@layout.emailLayout>