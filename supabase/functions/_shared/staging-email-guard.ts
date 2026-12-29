/**
 * Correo desde el entorno de pruebas (docs/operacion/ENTORNO_DE_PRUEBAS.md):
 * solo sale a `EMAIL_ALLOWED_RECIPIENTS` y con «[PRUEBAS] » en el asunto. Los
 * negocios copiados traen correos de clientes y leads reales, y nada de pruebas
 * puede llegarles.
 *
 * Producción no cambia: sin `APP_ENV=staging` la lista es null, pasan todos los
 * destinatarios y el asunto queda igual.
 *
 * Los correos que un administrador agrega a su equipo en pruebas también pasan, sin
 * tocar la lista (`staging-team-recipients.ts`, 2026-12-23): `sendSimpliaEmail` los
 * lee y se los pasa a `guardOutgoingEmail`. El buzón del negocio y los cobros no,
 * porque le escriben a leads y clientes.
 *
 * Lo usan los tres caminos que entregan correo desde las funciones:
 *   - `sendSimpliaEmail` (Amazon SES, `_shared/ses-email.ts`);
 *   - `sendBusinessEmail` (Gmail o Microsoft 365 del negocio, `_shared/business-mailbox.ts`);
 *   - el Gmail del negocio en `lead-payments-api`.
 * Un camino nuevo debe pasar por `guardOutgoingEmail`, o falla
 * tests/features/stagingEmailGuard.test.mjs.
 */
import { EnvironmentConfigError, readStagingEmailAllowList } from "./environment.ts";
import { maskEmailAddress } from "./email-address.ts";

export const STAGING_SUBJECT_PREFIX = "[PRUEBAS] ";

/** Id que devuelve un envío que no salió porque todos sus destinatarios quedaron retenidos. */
export const BLOCKED_IN_STAGING_ID_PREFIX = "bloqueado-en-pruebas:";

/**
 * Dominios de correo gratuito: permitir uno entero dejaría pasar a cualquier
 * cliente o lead con esa cuenta. Para ellos va la dirección completa.
 */
const PUBLIC_MAIL_DOMAINS: ReadonlySet<string> = new Set([
    "gmail.com",
    "googlemail.com",
    "hotmail.com",
    "hotmail.es",
    "outlook.com",
    "outlook.es",
    "live.com",
    "msn.com",
    "yahoo.com",
    "yahoo.es",
    "ymail.com",
    "icloud.com",
    "me.com",
    "mac.com",
    "aol.com",
    "proton.me",
    "protonmail.com",
    "gmx.com",
    "gmx.net",
    "yandex.com",
    "mail.com",
    "zoho.com",
]);

export interface EmailAllowList {
    /** Direcciones exactas, en minúsculas. */
    addresses: ReadonlySet<string>;
    /** Dominios propios (sin la @), en minúsculas. */
    domains: ReadonlySet<string>;
}

const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

/**
 * Lee `EMAIL_ALLOWED_RECIPIENTS`: direcciones completas o dominios con `@`
 * delante, separados por comas. Una entrada mal escrita es un error y no una
 * entrada ignorada: en pruebas, un error de configuración se ve.
 */
export const parseEmailAllowList = (raw: string): EmailAllowList => {
    const addresses = new Set<string>();
    const domains = new Set<string>();
    const entries = String(raw ?? "").split(/[,;\s]+/).map((entry) => entry.trim().toLowerCase()).filter(Boolean);
    entries.forEach((entry, index) => {
        if (entry.startsWith("@")) {
            const domain = entry.slice(1);
            if (!DOMAIN.test(domain)) {
                throw new EnvironmentConfigError(`EMAIL_ALLOWED_RECIPIENTS: la entrada n.º ${index + 1} no es un dominio válido.`);
            }
            if (PUBLIC_MAIL_DOMAINS.has(domain)) {
                throw new EnvironmentConfigError(
                    `EMAIL_ALLOWED_RECIPIENTS no puede permitir @${domain} entero: dejaría pasar a cualquier persona con ese correo. Pon la dirección completa.`,
                );
            }
            domains.add(domain);
            return;
        }
        if (!EMAIL.test(entry)) {
            throw new EnvironmentConfigError(
                `EMAIL_ALLOWED_RECIPIENTS: la entrada n.º ${index + 1} no es un correo completo ni un dominio con @ delante.`,
            );
        }
        addresses.add(entry);
    });
    return { addresses, domains };
};

/** «Nombre <a@b.com>» → «a@b.com», en minúsculas. */
const addressOf = (recipient: string): string => {
    const value = String(recipient ?? "").trim();
    const match = /<([^<>]+)>\s*$/.exec(value);
    return (match ? match[1] : value).trim().toLowerCase();
};

export const isAllowedRecipient = (recipient: string, allowList: EmailAllowList): boolean => {
    const address = addressOf(recipient);
    const at = address.lastIndexOf("@");
    if (at <= 0 || !EMAIL.test(address)) return false;
    return allowList.addresses.has(address) || allowList.domains.has(address.slice(at + 1));
};

export const withStagingSubjectPrefix = (subject: string): string => {
    const value = String(subject ?? "");
    return value.startsWith(STAGING_SUBJECT_PREFIX) ? value : `${STAGING_SUBJECT_PREFIX}${value}`;
};

export interface StagingEmailPlan {
    /** A quién sí sale. En producción, a todos. */
    allowed: string[];
    /** A quién se le retiene. En producción, a nadie. */
    blocked: string[];
    /** En pruebas, con «[PRUEBAS] » delante. */
    subject: string;
}

/**
 * Puro. `allowList` null = producción: no cambia nada. `teamRecipients` son las direcciones (en minúsculas) que un
 * administrador agregó a su equipo en pruebas (`staging-team-recipients.ts`): pasan aunque no estén en la lista.
 */
export const planStagingEmail = (
    recipients: readonly string[],
    subject: string,
    allowList: EmailAllowList | null,
    teamRecipients: ReadonlySet<string> = new Set(),
): StagingEmailPlan => {
    if (!allowList) return { allowed: [...recipients], blocked: [], subject };
    const allowed: string[] = [];
    const blocked: string[] = [];
    for (const recipient of recipients) {
        const passes = isAllowedRecipient(recipient, allowList) || teamRecipients.has(addressOf(recipient));
        (passes ? allowed : blocked).push(recipient);
    }
    return { allowed, blocked, subject: withStagingSubjectPrefix(subject) };
};

/**
 * Decide con el entorno de esta función y registra, enmascarado, a quién
 * retuvo. Si todos quedaron retenidos, el llamador no envía y devuelve
 * `blockedInStagingId()`: el flujo sigue y el registro muestra que no salió.
 */
export const guardOutgoingEmail = (
    recipients: readonly string[],
    subject: string,
    source: string,
    teamRecipients: ReadonlySet<string> = new Set(),
): StagingEmailPlan => {
    const raw = readStagingEmailAllowList();
    const plan = planStagingEmail(recipients, subject, raw === null ? null : parseEmailAllowList(raw), teamRecipients);
    if (plan.blocked.length) {
        const masked = plan.blocked.map((recipient) => maskEmailAddress(addressOf(recipient)) || "(dirección inválida)");
        console.warn(`[pruebas] ${source}: correo retenido para ${masked.join(", ")}; no está en EMAIL_ALLOWED_RECIPIENTS ni en el equipo.`);
    }
    return plan;
};

export const blockedInStagingId = (): string => `${BLOCKED_IN_STAGING_ID_PREFIX}${crypto.randomUUID()}`;

/**
 * En pruebas, si un correo a `recipient` quedaría retenido. En producción, siempre false. Para avisarlo en pantalla
 * cuando el envío no lo hace la función: las invitaciones las manda Auth por `auth-email-hook`, que responde
 * «enviado» aunque la guarda las retenga, y Equipo decía «Invitación enviada» a un correo que nunca llegaba.
 */
export const isRetainedInStaging = (recipient: string): boolean => {
    const raw = readStagingEmailAllowList();
    return raw !== null && !isAllowedRecipient(recipient, parseEmailAllowList(raw));
};
