// Los permisos que Simplia Leads le pide al token de Meta del negocio, en tres paquetes: **1, 3 y
// 6**, segun hasta donde quiera llegar.
//
// Espejo EXACTO de `META_PERMISSION_PACKAGES` en supabase/functions/_shared/meta-token-check.ts
// (prueba de paridad en tests/features/metaTokenScopes.test.mjs).
//
// Por que existe: hasta el 2026-12-14 la lista vivia escrita a mano en cuatro sitios y los cuatro
// decian cosas distintas — la guia de Meta Ads listaba 4 permisos, la de Conversions API otros 4,
// el aviso de la app 3 y el runbook de canales 2. Ninguno mencionaba `business_management`, que el
// validador del servidor SI exige: el negocio seguia la guia al pie de la letra y el guardado le
// fallaba. `read_insights` y `manage_app_solution` no se piden; se dice en la guia para que nadie
// los marque «por si acaso».

export interface MetaPermissionPackage {
    key: "ads" | "capi" | "full";
    title: string;
    scopes: string[];
    recommended: string[];
    assets: string[];
}

export const META_PERMISSION_PACKAGES: MetaPermissionPackage[] = [
    {
        key: "ads",
        title: "Solo ver el rendimiento de tus campañas",
        scopes: ["ads_read"],
        recommended: [],
        assets: ["Tu cuenta publicitaria"],
    },
    {
        key: "capi",
        title: "Además, avisarle a Meta cada cita y cada venta",
        scopes: ["ads_read", "ads_management", "business_management"],
        recommended: [],
        assets: ["Tu cuenta publicitaria", "Tu conjunto de datos"],
    },
    {
        key: "full",
        title: "Además, saber qué anuncio trajo a cada cliente por WhatsApp",
        scopes: [
            "ads_read",
            "ads_management",
            "business_management",
            "whatsapp_business_management",
            "whatsapp_business_manage_events",
        ],
        recommended: ["whatsapp_business_messaging"],
        assets: [
            "Tu cuenta publicitaria",
            "Tu conjunto de datos",
            "Tu cuenta de WhatsApp (Messaging accounts)",
        ],
    },
];

/** Permisos que NO hacen falta y que algunas guías de internet hacen marcar de más. */
export const META_UNNEEDED_SCOPES = ["read_insights", "manage_app_solution"] as const;

export const metaPermissionPackage = (key: MetaPermissionPackage["key"]) =>
    META_PERMISSION_PACKAGES.find((entry) => entry.key === key) as MetaPermissionPackage;

/** Los permisos del paquete completo: los 6 que pide la guía cuando se mide WhatsApp con anuncio. */
export const META_FULL_SCOPES = metaPermissionPackage("full").scopes;
