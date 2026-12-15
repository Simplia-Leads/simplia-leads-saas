// Antes de guardar Meta CAPI encendido se comprueba con Meta que el token sirva para lo que el
// negocio configuro. Si no sirve, no se guarda y se dice exactamente que falta.
//
// Por que no basta con mirar la lista de permisos: el token que genera Events Manager
// ("Generar token de acceso" dentro del conjunto) solo muestra `read_ads_dataset_quality`, pero
// viene atado a ese conjunto y SI puede enviarle eventos. Un token de usuario de sistema, en
// cambio, trae `ads_management` y puede leer los conjuntos que tiene asignados. Por eso el
// conjunto principal se da por bueno si el token puede leerlo O si esta atado a el.
//
// Todo es de solo lectura (debug_token y GET del conjunto y de la cuenta de WhatsApp): la
// comprobacion no envia eventos ni crea nada en Meta.

// Para la prueba y los avisos de WhatsApp con anuncio: crear el conjunto de la cuenta de
// WhatsApp y mandarle eventos de mensajeria.
export const WHATSAPP_AD_SCOPES = ["whatsapp_business_management", "whatsapp_business_manage_events"] as const;
// Para asignar ese conjunto a la cuenta publicitaria; sin la asignacion los eventos llegan pero
// no sirven para optimizar campanas.
export const AD_ACCOUNT_SCOPES = ["ads_management", "business_management"] as const;
// Solo lectura de campanas: lo unico que necesita Meta Ads Insights.
export const ADS_READ_SCOPE = "ads_read";
// Recomendado, NO exigido: deja que el usuario de sistema tambien pueda mandar mensajes por la
// cuenta de WhatsApp. Las citas y ventas se avisan igual sin el.
export const RECOMMENDED_WHATSAPP_SCOPE = "whatsapp_business_messaging";

/**
 * Los tres paquetes de permisos del manual v9: **1, 3 y 6**. Es la fuente unica para la pantalla
 * y para las guias, que hasta el 2026-12-14 decian cada una una cosa distinta (una guia listaba 4
 * permisos, la otra 4 diferentes, el aviso de la app 3, el runbook de canales 2) y ninguna
 * mencionaba `business_management`, que este validador SI exige.
 *
 * `read_insights` y `manage_app_solution` no se piden: no hacen falta para nada de esto.
 */
export interface MetaPermissionPackage {
    /** Clave estable para la pantalla. */
    key: "ads" | "capi" | "full";
    /** Lo que el negocio quiere lograr. */
    title: string;
    /** Los permisos exactos, con el nombre que aparece en Meta. */
    scopes: string[];
    /** Permisos que ayudan pero no bloquean. */
    recommended: string[];
    /** Activos que hay que asignarle al usuario de sistema. */
    assets: string[];
}

export const META_PERMISSION_PACKAGES: MetaPermissionPackage[] = [
    {
        key: "ads",
        title: "Solo ver el rendimiento de tus campañas",
        scopes: [ADS_READ_SCOPE],
        recommended: [],
        assets: ["Tu cuenta publicitaria"],
    },
    {
        key: "capi",
        title: "Además, avisarle a Meta cada cita y cada venta",
        scopes: [ADS_READ_SCOPE, ...AD_ACCOUNT_SCOPES],
        recommended: [],
        assets: ["Tu cuenta publicitaria", "Tu conjunto de datos"],
    },
    {
        key: "full",
        title: "Además, saber qué anuncio trajo a cada cliente por WhatsApp",
        scopes: [ADS_READ_SCOPE, ...AD_ACCOUNT_SCOPES, ...WHATSAPP_AD_SCOPES],
        recommended: [RECOMMENDED_WHATSAPP_SCOPE],
        assets: [
            "Tu cuenta publicitaria",
            "Tu conjunto de datos",
            "Tu cuenta de WhatsApp (Messaging accounts)",
        ],
    },
];

export interface MetaTokenFacts {
    // null = no se pudo preguntar a Meta (caida, red).
    tokenValid: boolean | null;
    tokenError: string;
    // Segundos Unix; 0 = no vence.
    expiresAt: number;
    scopes: string[];
    // Activos a los que esta atado cada permiso; lista vacia = todos los que tenga asignados.
    scopeTargets: Record<string, string[]>;
    datasetReadable: boolean;
    // null = no hay cuenta de WhatsApp configurada.
    wabaReadable: boolean | null;
}

export interface MetaTokenProblem {
    code:
        | "check_failed"
        | "token_invalid"
        | "token_expires"
        | "dataset_access"
        | "whatsapp_scopes"
        | "waba_access"
        | "ad_account_scopes";
    problem: string;
    fix: string;
}

export interface MetaTokenEvaluation {
    ok: boolean;
    problems: MetaTokenProblem[];
    // Lo que si se comprobo, en palabras del negocio, para confirmarlo al guardar.
    passed: string[];
    // Avisos que NO bloquean el guardado (permisos recomendados que faltan).
    notices?: string[];
}

const formatDate = (unixSeconds: number) => {
    const date = new Date(unixSeconds * 1000);
    return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
};

export const evaluateMetaToken = (params: {
    facts: MetaTokenFacts;
    datasetId: string;
    wabaId?: string;
}): MetaTokenEvaluation => {
    const { facts, datasetId } = params;
    const wabaId = (params.wabaId || "").trim();
    const problems: MetaTokenProblem[] = [];
    const passed: string[] = [];
    const notices: string[] = [];

    if (facts.tokenValid === null) {
        return {
            ok: false,
            passed,
            problems: [{
                code: "check_failed",
                problem: `No se pudo comprobar el token con Meta${facts.tokenError ? ` (${facts.tokenError})` : ""}.`,
                fix: "Vuelve a guardar en unos minutos.",
            }],
        };
    }
    if (!facts.tokenValid) {
        return {
            ok: false,
            passed,
            problems: [{
                code: "token_invalid",
                problem: `Meta dice que el token no es válido${facts.tokenError ? `: ${facts.tokenError}` : ""}.`,
                fix: "Copia el token completo otra vez o genera uno nuevo.",
            }],
        };
    }

    if (facts.expiresAt > 0) {
        problems.push({
            code: "token_expires",
            problem: `El token vence el ${formatDate(facts.expiresAt)} y entonces se dejaría de avisar a Meta sin que nadie lo note.`,
            fix: "Usa un token de usuario de sistema con caducidad «Nunca», o el que genera Events Manager.",
        });
    } else {
        passed.push("el token es válido y no vence");
    }

    const tiedToDataset = Object.values(facts.scopeTargets).some((targets) => targets.includes(datasetId));
    if (facts.datasetReadable || tiedToDataset) {
        passed.push(`puede enviar al conjunto ${datasetId}`);
    } else {
        problems.push({
            code: "dataset_access",
            problem: `El token no tiene acceso al conjunto de datos ${datasetId}.`,
            fix: "Genéralo en Events Manager → ese conjunto → Configuración → API de conversiones → «Generar token de acceso», "
                + "o usa un token de usuario de sistema con ads_management que tenga ese conjunto asignado.",
        });
    }

    if (wabaId) {
        const missingWhatsapp = WHATSAPP_AD_SCOPES.filter((scope) => !facts.scopes.includes(scope));
        if (missingWhatsapp.length) {
            problems.push({
                code: "whatsapp_scopes",
                problem: `Para la cuenta de WhatsApp le faltan los permisos ${missingWhatsapp.join(" y ")}.`,
                fix: "Genera el token del usuario de sistema marcando esos permisos, o borra el ID de la cuenta de WhatsApp "
                    + "si no vas a medir anuncios de WhatsApp.",
            });
        } else if (!facts.wabaReadable) {
            problems.push({
                code: "waba_access",
                problem: `El token no ve la cuenta de WhatsApp Business ${wabaId}.`,
                fix: "Asígnala al usuario de sistema (Configuración del negocio → Usuarios del sistema → Asignar activos) y "
                    + "revisa que sea el ID de la cuenta, no el del número de teléfono.",
            });
        } else {
            passed.push(`ve la cuenta de WhatsApp ${wabaId}`);
        }

        const missingAds = AD_ACCOUNT_SCOPES.filter((scope) => !facts.scopes.includes(scope));
        if (missingAds.length) {
            problems.push({
                code: "ad_account_scopes",
                problem: `Le faltan ${missingAds.join(" y ")} para asignar el conjunto de WhatsApp a tu cuenta publicitaria `
                    + "(sin eso los avisos llegan, pero no sirven para optimizar tus campañas).",
                fix: "Genera el token del usuario de sistema marcando también esos permisos.",
            });
        } else {
            passed.push("puede asignar el conjunto de WhatsApp a tu cuenta publicitaria");
        }

        // Recomendado, no exigido: sin el todo esto funciona igual (manual v9, paquete de 6).
        if (!facts.scopes.includes(RECOMMENDED_WHATSAPP_SCOPE)) {
            notices.push(
                `Al token le falta ${RECOMMENDED_WHATSAPP_SCOPE}, que es recomendado pero no obligatorio: `
                + "tus citas y ventas se avisan igual.",
            );
        }
    }

    return { ok: problems.length === 0, problems, passed, notices };
};

// Texto para el negocio cuando el guardado se detiene: una linea por problema con su arreglo.
export const describeTokenProblems = (evaluation: MetaTokenEvaluation) =>
    [
        "No se guardó: el token de Meta no alcanza para lo que configuraste.",
        ...evaluation.problems.map((item) => `• ${item.problem} Cómo resolverlo: ${item.fix}`),
    ].join("\n");

export const describeTokenPassed = (evaluation: MetaTokenEvaluation) =>
    evaluation.passed.length ? `Token comprobado con Meta: ${evaluation.passed.join("; ")}.` : "";

// Se lanza desde el guardado para que la funcion responda 400 con el detalle, sin guardar nada.
export class MetaTokenCheckError extends Error {
    readonly evaluation: MetaTokenEvaluation;

    constructor(evaluation: MetaTokenEvaluation) {
        super(describeTokenProblems(evaluation));
        this.name = "MetaTokenCheckError";
        this.evaluation = evaluation;
    }
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const asRecord = (value: unknown): Record<string, unknown> =>
    value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

export const readMetaTokenFacts = async (params: {
    graphVersion: string;
    accessToken: string;
    datasetId: string;
    wabaId?: string;
    fetchImpl?: FetchLike;
}): Promise<MetaTokenFacts> => {
    const fetchImpl: FetchLike = params.fetchImpl || ((input, init) => fetch(input, init));
    const base = `https://graph.facebook.com/${params.graphVersion}`;
    const headers = { Authorization: `Bearer ${params.accessToken}` };
    const getJson = async (path: string) => {
        const response = await fetchImpl(`${base}/${path}`, { headers });
        return asRecord(await response.json().catch(() => ({})));
    };
    const wabaId = (params.wabaId || "").trim();

    let debug: Record<string, unknown>;
    let dataset: Record<string, unknown>;
    let waba: Record<string, unknown> | null;
    try {
        [debug, dataset, waba] = await Promise.all([
            getJson(`debug_token?input_token=${encodeURIComponent(params.accessToken)}`),
            getJson(`${encodeURIComponent(params.datasetId)}?fields=id`),
            wabaId ? getJson(`${encodeURIComponent(wabaId)}?fields=id`) : Promise.resolve(null),
        ]);
    } catch (error) {
        return {
            tokenValid: null,
            tokenError: error instanceof Error ? error.message : String(error),
            expiresAt: 0,
            scopes: [],
            scopeTargets: {},
            datasetReadable: false,
            wabaReadable: wabaId ? false : null,
        };
    }

    const debugError = asRecord(debug.error);
    const data = asRecord(debug.data);
    const dataError = asRecord(data.error);
    // Meta responde 190 cuando el token esta mal copiado, vencido o revocado: eso es "no valido",
    // no una caida. Cualquier otro error al preguntar se trata como "no se pudo comprobar".
    if (Object.keys(debugError).length) {
        const invalid = Number(debugError.code) === 190;
        return {
            tokenValid: invalid ? false : null,
            tokenError: String(debugError.message || ""),
            expiresAt: 0,
            scopes: [],
            scopeTargets: {},
            datasetReadable: false,
            wabaReadable: wabaId ? false : null,
        };
    }

    const scopeTargets: Record<string, string[]> = {};
    for (const entry of Array.isArray(data.granular_scopes) ? data.granular_scopes : []) {
        const record = asRecord(entry);
        const scope = String(record.scope || "");
        if (!scope) continue;
        scopeTargets[scope] = Array.isArray(record.target_ids) ? record.target_ids.map(String) : [];
    }

    return {
        tokenValid: data.is_valid === true,
        tokenError: String(dataError.message || ""),
        expiresAt: Number(data.expires_at) || 0,
        scopes: Array.isArray(data.scopes) ? data.scopes.map(String) : [],
        scopeTargets,
        datasetReadable: Boolean(dataset.id) && !dataset.error,
        wabaReadable: waba === null ? null : Boolean(waba.id) && !waba.error,
    };
};
