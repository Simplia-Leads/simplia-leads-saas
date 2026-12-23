// Editor de los textos legales en /admin → Legal (decisión del dueño, 2026-12-23).
//
// Regla pura y compartida: la usa la pantalla para avisar y el servidor para decidir. Copia exacta en
// supabase/functions/_shared/terms-editor.ts (tests/features/termsEditor.test.mjs compara las dos).
//
// Editar NUNCA sobrescribe: publicar crea una versión nueva y archiva la anterior, porque `legal_acceptances` y
// `terms_acceptances` guardan `terms_document_id`, no una copia del texto, y la versión que un cliente aceptó es
// la evidencia de lo que leyó (docs/legal/README.md).

export interface EditableTermsDocument {
    /** `terms_documents.code`. */
    code: string;
    /** Nombre con el que se ve en /admin. */
    label: string;
    /** Código del documento controlado (encabezado del modal del checkout y de la evidencia). */
    controlCode: string;
    /** Dónde lo lee el cliente. */
    shownIn: string;
    /** Para qué sirve, en palabras de negocio: se lee en /admin → Legal. */
    purpose: string;
    /** Quién lo acepta y en qué momento. */
    acceptedWhen: string;
    /** Cómo se pinta en la pantalla real: el contrato del checkout, el cuadro de SQL calificado o el texto del registro. */
    surface: "contract" | "sql" | "trial";
    /** Si debe contener literalmente la frase de la casilla del checkout (la evidencia de §48). */
    requiresCheckoutPhrase: boolean;
}

export const EDITABLE_TERMS_DOCUMENTS: readonly EditableTermsDocument[] = [
    {
        code: "simplialeads-mvp",
        label: "Términos y Condiciones de Uso y Contratación",
        controlCode: "SL-LEGAL-001",
        shownIn: "Checkout (casilla «Acepto») y la página pública /terminos",
        purpose: "Es el contrato entre Simplia y cada negocio que paga: qué incluye el servicio, precios y cobros, permanencia mínima, uso de los datos, responsabilidades y cómo se termina.",
        acceptedWhen: "Lo acepta el negocio al contratar un plan, marcando «Acepto» en el paso 3 del checkout. Cualquiera puede leerlo en /terminos.",
        surface: "contract",
        requiresCheckoutPhrase: true,
    },
    {
        code: "simplialeads-sql-calificado",
        label: "Términos y Condiciones de SQL calificado",
        controlCode: "SL-LEGAL-002",
        shownIn: "Al final de «Qué preguntar antes», en el onboarding y en Configuración del asistente",
        purpose: "Define qué cuenta como SQL calificado (lo que se descuenta del plan y, pasado el cupo, se cobra como adicional), cuándo no cuenta y cómo el negocio objeta uno.",
        acceptedWhen: "Forma parte de los Términos y Condiciones: rige para todo negocio con la cuenta activa, sin una casilla aparte.",
        surface: "sql",
        requiresCheckoutPhrase: false,
    },
    {
        code: "simplialeads-fundador100",
        label: "Términos y Condiciones · Programa FUNDADOR100",
        controlCode: "SL-LEGAL-001",
        shownIn: "Checkout con el código de descuento FUNDADOR100",
        purpose: "Es el mismo contrato general con las condiciones del Programa FUNDADOR100. No reemplaza al general: los dos rigen a la vez, cada uno para quien lo aceptó.",
        acceptedWhen: "Lo acepta, en lugar del contrato general, quien contrata con el código FUNDADOR100, en el paso 3 del checkout.",
        surface: "contract",
        requiresCheckoutPhrase: true,
    },
    {
        code: "SL-LEGAL-TRIAL",
        label: "Términos de la prueba gratuita",
        controlCode: "SL-LEGAL-TRIAL",
        shownIn: "Registro de la prueba gratuita (/register)",
        purpose: "Las reglas de la prueba gratuita: cuánto dura, qué pasa al vencer, cuándo se elimina la cuenta y qué datos se guardan para impedir pruebas repetidas.",
        acceptedWhen: "Lo acepta quien crea una cuenta de prueba, al registrarse.",
        surface: "trial",
        requiresCheckoutPhrase: false,
    },
];

export const editableTermsDocument = (code: string): EditableTermsDocument | null =>
    EDITABLE_TERMS_DOCUMENTS.find((document) => document.code === code) ?? null;

export const TERMS_TITLE_MAX_LENGTH = 200;
export const TERMS_CONTENT_MAX_LENGTH = 300_000;
export const TERMS_REASON_MAX_LENGTH = 500;

const VERSION_PATTERN = /^\d{1,3}(\.\d{1,3}){0,2}$/;

const versionParts = (version: string): number[] => String(version ?? "").trim().split(".").map((part) => Number(part));

/** Compara «1.10» con «1.9» por números, no por texto. Negativo si a < b. */
export const compareTermsVersions = (a: string, b: string): number => {
    const left = versionParts(a);
    const right = versionParts(b);
    for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
        const difference = (left[index] ?? 0) - (right[index] ?? 0);
        if (Number.isNaN(difference)) return String(a).localeCompare(String(b));
        if (difference !== 0) return difference;
    }
    return 0;
};

/** La versión que se propone al editar: sube el último número («1.2» → «1.3», «1.9» → «1.10»). */
export const nextTermsVersion = (current: string): string => {
    const value = String(current ?? "").trim();
    if (!VERSION_PATTERN.test(value)) return "1.0";
    const parts = versionParts(value);
    if (parts.length === 1) return `${parts[0]}.1`;
    parts[parts.length - 1] += 1;
    return parts.join(".");
};

/**
 * La versión que se propone al editar: la siguiente de la mayor entre este entorno y el otro. Pruebas y producción
 * comparten los textos legales (decisión del dueño, 2026-12-23): proponer la siguiente de la propia chocaría con una
 * versión que el otro entorno ya tenga.
 */
export const nextTermsVersionAfter = (...versions: ReadonlyArray<string | null | undefined>): string => {
    const valid = versions.map((version) => String(version ?? "").trim()).filter((version) => VERSION_PATTERN.test(version));
    if (!valid.length) return "1.0";
    return nextTermsVersion(valid.reduce((highest, version) => (compareTermsVersions(version, highest) > 0 ? version : highest)));
};

/** Cuántas secciones numeradas «## N. Título» tiene el texto (las que el lector pinta como títulos de sección). */
export const countNumberedSections = (contentMd: string): number =>
    String(contentMd ?? "").replace(/\r\n/g, "\n").split("\n").filter((line) => /^##\s+\d+\.\s+\S/.test(line.trim())).length;

export interface TermsDraft {
    code: string;
    version: string;
    title: string;
    contentMd: string;
    reason: string;
}

export interface TermsDraftBase {
    version: string;
    title: string;
    contentMd: string;
}

export interface TermsDraftOptions {
    /**
     * Solo para la copia entre entornos: el otro entorno pudo publicar el mismo texto con un número mayor, y sin esto
     * los dos quedarían distintos para siempre. El editor nunca lo pasa: publicar sin cambios no tiene sentido ahí.
     */
    allowSameText?: boolean;
}

/** Lo que impide publicar. Null = se puede. `checkoutPhrase` es la frase de la casilla del checkout. */
export const termsDraftError = (
    draft: TermsDraft,
    current: TermsDraftBase,
    checkoutPhrase: string,
    options: TermsDraftOptions = {},
): string | null => {
    const document = editableTermsDocument(draft.code);
    if (!document) return "Ese documento no se edita desde aquí.";
    const title = String(draft.title ?? "").trim();
    const content = String(draft.contentMd ?? "").trim();
    const version = String(draft.version ?? "").trim();
    const reason = String(draft.reason ?? "").trim();
    if (title.length < 3) return "Escribe el título del documento.";
    if (title.length > TERMS_TITLE_MAX_LENGTH) return `El título no puede pasar de ${TERMS_TITLE_MAX_LENGTH} caracteres.`;
    if (!content) return "El documento no puede quedar vacío.";
    if (content.length > TERMS_CONTENT_MAX_LENGTH) return "El documento es demasiado largo.";
    if (!VERSION_PATTERN.test(version)) return "La versión se escribe con números y puntos, por ejemplo 1.3.";
    if (compareTermsVersions(version, current.version) <= 0) {
        return `La versión nueva tiene que ser mayor que la vigente (${current.version}).`;
    }
    if (reason.length < 4) return "Cuenta en pocas palabras qué cambió (queda en la auditoría).";
    if (reason.length > TERMS_REASON_MAX_LENGTH) return `El motivo no puede pasar de ${TERMS_REASON_MAX_LENGTH} caracteres.`;
    if (!options.allowSameText && content === String(current.contentMd ?? "").trim() && title === String(current.title ?? "").trim()) {
        return "No hay cambios frente a la versión vigente.";
    }
    if (document.requiresCheckoutPhrase && !content.includes(checkoutPhrase)) {
        return "El documento tiene que conservar, al pie de la letra, la frase de la casilla del checkout: es la evidencia de lo que el cliente aceptó.";
    }
    return null;
};

/** Avisos que no impiden publicar, para que nadie borre una sección sin darse cuenta. */
export const termsDraftWarnings = (draft: Pick<TermsDraft, "contentMd">, current: TermsDraftBase): string[] => {
    const warnings: string[] = [];
    const before = countNumberedSections(current.contentMd);
    const after = countNumberedSections(draft.contentMd);
    if (after < before) warnings.push(`La versión vigente tiene ${before} secciones numeradas y esta tiene ${after}.`);
    if (before > 0 && after === 0) warnings.push("Ninguna línea empieza con «## 1.»: las secciones se verán como párrafos sueltos.");
    return warnings;
};
