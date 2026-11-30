// Las dos pruebas que el negocio puede mandar desde Integraciones -> Meta CAPI.
//
//   whatsapp_ad -> "WhatsApp con anuncio": un aviso de cita de alguien que llego desde un
//                  anuncio de clic a WhatsApp. Sale como QualifiedLead + business_messaging al
//                  conjunto de la cuenta de WhatsApp. Meta comprueba que el ctwa_clid exista de
//                  verdad y que sea de esa cuenta, asi que hace falta un clic REAL: el que pegue
//                  el negocio o el mas reciente de sus conversaciones.
//   no_ad       -> "Otra red social, sin anuncio": la misma cita llegando por Instagram,
//                  Messenger, TikTok, Telegram o WhatsApp sin anuncio. Sale como Schedule +
//                  chat al conjunto principal. Instagram, Messenger y TikTok estan fuera de
//                  alcance para atribuir el anuncio (24-nov-2026), asi que siempre van asi.
//
// Funcion pura a proposito: la Edge Function solo busca el ultimo clic en la base y le pasa
// el resultado; la regla se prueba sin red ni base.
import { cleanText, normalizeChannel } from "./meta-capi-payload.ts";

export type MetaCapiTestScenario = "whatsapp_ad" | "no_ad";

export const NO_AD_TEST_CHANNELS = ["instagram", "messenger", "tiktok", "whatsapp", "telegram"] as const;

export interface MetaCapiTestAdClick {
    // De donde salio el ctwa_clid de la prueba: lo pego el negocio o es el de una conversacion.
    source: "manual" | "conversation";
    conversationId?: string;
    date?: string;
}

export type MetaCapiTestScenarioResult =
    | {
        ok: true;
        scenario: MetaCapiTestScenario;
        channel: string;
        ctwaClid: string;
        adClick: MetaCapiTestAdClick | null;
    }
    | { ok: false; error: string };

export const normalizeTestScenario = (value: unknown): MetaCapiTestScenario =>
    cleanText(value) === "whatsapp_ad" ? "whatsapp_ad" : "no_ad";

export const resolveTestScenario = (params: {
    scenario?: unknown;
    channel?: unknown;
    ctwaClid?: unknown;
    messagingDatasetId?: unknown;
    latestClick?: { ctwaClid?: unknown; conversationId?: unknown; date?: unknown } | null;
}): MetaCapiTestScenarioResult => {
    const scenario = normalizeTestScenario(params.scenario);

    if (scenario === "no_ad") {
        const channel = normalizeChannel(params.channel, "instagram") || "instagram";
        // Sin anuncio no hay clic que mandar, aunque el formulario traiga uno por error.
        return { ok: true, scenario, channel, ctwaClid: "", adClick: null };
    }

    if (!cleanText(params.messagingDatasetId)) {
        return {
            ok: false,
            error: "Para probar WhatsApp con anuncio, primero guarda arriba el ID de tu cuenta de WhatsApp "
                + "Business: así se crea su conjunto de datos, que es adonde va este aviso.",
        };
    }

    const manual = cleanText(params.ctwaClid);
    if (manual) {
        return { ok: true, scenario, channel: "whatsapp", ctwaClid: manual, adClick: { source: "manual" } };
    }

    const latest = cleanText(params.latestClick?.ctwaClid);
    if (latest) {
        return {
            ok: true,
            scenario,
            channel: "whatsapp",
            ctwaClid: latest,
            adClick: {
                source: "conversation",
                conversationId: cleanText(params.latestClick?.conversationId),
                date: cleanText(params.latestClick?.date).slice(0, 10),
            },
        };
    }

    return {
        ok: false,
        error: "Todavía no llegó ninguna conversación desde un anuncio de WhatsApp, así que no hay un "
            + "clic real para probar. Pega el ctwa_clid de un clic real en el campo de la prueba: Meta "
            + "rechaza los inventados.",
    };
};
