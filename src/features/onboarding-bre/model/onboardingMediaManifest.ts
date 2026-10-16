import type { GuideMediaManifest } from "@/shared/integration-guides/types";

/**
 * Recorded "cómo hacerlo" clips for the onboarding's own steps, keyed
 * `<stage>/<sub-module>` (`main` when the step has no sub-modules), e.g.
 * `internal/ticket` or `style/main`.
 *
 * A screen that looks different for citas and reuniones (agenda, lead
 * fields, the summary…) can carry an objective-specific clip with an
 * `@appointments` / `@meetings` suffix; it wins over the shared key, which
 * stays the fallback. Recorded with two fictitious test businesses (doc
 * REDISENO_ONBOARDING_UI_UX.md §8). Same shape and pipeline as the
 * integration guides (scripts/guides/), under the `guias/v1/onboarding`
 * prefix. While a key is missing, the step shows only its simulated example.
 */
export const ONBOARDING_MEDIA_MANIFEST: GuideMediaManifest = {
    version: "v1",
    prefix: "guias/v1/onboarding",
    items: {
        "agenda/horario": {
            "kind": "clip",
            "webm": "estudio-contable-horizonte--agenda--horario.5464c4f8dd.webm",
            "mp4": "estudio-contable-horizonte--agenda--horario.66f8a99b09.mp4",
            "poster": "estudio-contable-horizonte--agenda--horario.1641f7973f.poster.webp",
            "width": 808,
            "height": 720,
            "duration": 12,
            "bytes": {
                "webm": 198697,
                "mp4": 145695,
                "poster": 34594
            }
        },
        "agenda/main@appointments": {
            "kind": "clip",
            "webm": "clinica-buena-vida--agenda--main--appointments.0ad15649d9.webm",
            "mp4": "clinica-buena-vida--agenda--main--appointments.c6023e52b4.mp4",
            "poster": "clinica-buena-vida--agenda--main--appointments.0282835456.poster.webp",
            "width": 808,
            "height": 720,
            "duration": 14.8,
            "bytes": {
                "webm": 286952,
                "mp4": 248604,
                "poster": 34342
            }
        },
        "agenda/reglas": {
            "kind": "clip",
            "webm": "estudio-contable-horizonte--agenda--reglas.86b40818a8.webm",
            "mp4": "estudio-contable-horizonte--agenda--reglas.e9a085a670.mp4",
            "poster": "estudio-contable-horizonte--agenda--reglas.34a86be404.poster.webp",
            "width": 808,
            "height": 720,
            "duration": 16.8,
            "bytes": {
                "webm": 365337,
                "mp4": 272027,
                "poster": 39016
            }
        },
        "before_start/main": {
            "kind": "clip",
            "webm": "clinica-buena-vida--before_start--main.2787c8888f.webm",
            "mp4": "clinica-buena-vida--before_start--main.ade5f9ad61.mp4",
            "poster": "clinica-buena-vida--before_start--main.135c881d99.poster.webp",
            "width": 808,
            "height": 720,
            "duration": 7.9,
            "bytes": {
                "webm": 305509,
                "mp4": 398215,
                "poster": 39182
            }
        },
        "catalog/documentos": {
            "kind": "clip",
            "webm": "clinica-buena-vida--catalog--documentos.d33d25220b.webm",
            "mp4": "clinica-buena-vida--catalog--documentos.105e80e0c9.mp4",
            "poster": "clinica-buena-vida--catalog--documentos.b712a520da.poster.webp",
            "width": 1060,
            "height": 720,
            "duration": 10.1,
            "bytes": {
                "webm": 281538,
                "mp4": 201085,
                "poster": 44810
            }
        },
        "catalog/fichas": {
            "kind": "clip",
            "webm": "clinica-buena-vida--catalog--fichas.50fc806e15.webm",
            "mp4": "clinica-buena-vida--catalog--fichas.a110bd2d76.mp4",
            "poster": "clinica-buena-vida--catalog--fichas.ff0cf6a56e.poster.webp",
            "width": 1060,
            "height": 720,
            "duration": 25.6,
            "bytes": {
                "webm": 331836,
                "mp4": 245542,
                "poster": 29894
            }
        },
        "connect/main@appointments": {
            "kind": "clip",
            "webm": "clinica-buena-vida--connect--main--appointments.feedeca6a0.webm",
            "mp4": "clinica-buena-vida--connect--main--appointments.e23f0ff817.mp4",
            "poster": "clinica-buena-vida--connect--main--appointments.e1613c1a73.poster.webp",
            "width": 1100,
            "height": 720,
            "duration": 15.4,
            "bytes": {
                "webm": 525649,
                "mp4": 471767,
                "poster": 42964
            }
        },
        "connect/main@meetings": {
            "kind": "clip",
            "webm": "estudio-contable-horizonte--connect--main--meetings.66136026c8.webm",
            "mp4": "estudio-contable-horizonte--connect--main--meetings.f2b6b4e309.mp4",
            "poster": "estudio-contable-horizonte--connect--main--meetings.3d88e8e932.poster.webp",
            "width": 1100,
            "height": 720,
            "duration": 15.4,
            "bytes": {
                "webm": 520274,
                "mp4": 477724,
                "poster": 43948
            }
        },
        "gaps/main": {
            "kind": "clip",
            "webm": "estudio-contable-horizonte--gaps--main.8715fb976a.webm",
            "mp4": "estudio-contable-horizonte--gaps--main.9d9f19732b.mp4",
            "poster": "estudio-contable-horizonte--gaps--main.21573458c1.poster.webp",
            "width": 808,
            "height": 720,
            "duration": 10.3,
            "bytes": {
                "webm": 135889,
                "mp4": 134296,
                "poster": 26458
            }
        },
        "generate/main@appointments": {
            "kind": "clip",
            "webm": "clinica-buena-vida--generate--main--appointments.ad65b29c49.webm",
            "mp4": "clinica-buena-vida--generate--main--appointments.303ff1f8c1.mp4",
            "poster": "clinica-buena-vida--generate--main--appointments.d74521b75b.poster.webp",
            "width": 808,
            "height": 720,
            "duration": 6.9,
            "bytes": {
                "webm": 115641,
                "mp4": 81825,
                "poster": 31208
            }
        },
        "generate/main@meetings": {
            "kind": "clip",
            "webm": "estudio-contable-horizonte--generate--main--meetings.e7981b9d5a.webm",
            "mp4": "estudio-contable-horizonte--generate--main--meetings.14136a3ba2.mp4",
            "poster": "estudio-contable-horizonte--generate--main--meetings.691f06e6c4.poster.webp",
            "width": 808,
            "height": 720,
            "duration": 6.9,
            "bytes": {
                "webm": 115382,
                "mp4": 94453,
                "poster": 33328
            }
        },
        "internal/cac": {
            "kind": "clip",
            "webm": "clinica-buena-vida--internal--cac.519b1cf9c5.webm",
            "mp4": "clinica-buena-vida--internal--cac.c6d5591f9c.mp4",
            "poster": "clinica-buena-vida--internal--cac.61c300af36.poster.webp",
            "width": 808,
            "height": 720,
            "duration": 13.4,
            "bytes": {
                "webm": 218726,
                "mp4": 209941,
                "poster": 39366
            }
        },
        "internal/ltv": {
            "kind": "clip",
            "webm": "clinica-buena-vida--internal--ltv.d0d160ec96.webm",
            "mp4": "clinica-buena-vida--internal--ltv.24c7feb9c3.mp4",
            "poster": "clinica-buena-vida--internal--ltv.3e414af071.poster.webp",
            "width": 808,
            "height": 720,
            "duration": 8.2,
            "bytes": {
                "webm": 149885,
                "mp4": 141475,
                "poster": 39300
            }
        },
        "internal/modelo": {
            "kind": "clip",
            "webm": "clinica-buena-vida--internal--modelo.59b5f3b01b.webm",
            "mp4": "clinica-buena-vida--internal--modelo.2fb6d85c3b.mp4",
            "poster": "clinica-buena-vida--internal--modelo.6107945549.poster.webp",
            "width": 808,
            "height": 720,
            "duration": 5.2,
            "bytes": {
                "webm": 96757,
                "mp4": 99208,
                "poster": 18470
            }
        },
        "internal/ticket": {
            "kind": "clip",
            "webm": "clinica-buena-vida--internal--ticket.278115a968.webm",
            "mp4": "clinica-buena-vida--internal--ticket.f30f8d5301.mp4",
            "poster": "clinica-buena-vida--internal--ticket.d0d5e2f4b1.poster.webp",
            "width": 808,
            "height": 720,
            "duration": 10.6,
            "bytes": {
                "webm": 172808,
                "mp4": 143249,
                "poster": 38472
            }
        },
        "lead_fields/estandar@appointments": {
            "kind": "clip",
            "webm": "clinica-buena-vida--lead_fields--estandar--appointments.1c2cdb7348.webm",
            "mp4": "clinica-buena-vida--lead_fields--estandar--appointments.a34a23f116.mp4",
            "poster": "clinica-buena-vida--lead_fields--estandar--appointments.6aadae8b39.poster.webp",
            "width": 1060,
            "height": 720,
            "duration": 8.4,
            "bytes": {
                "webm": 274582,
                "mp4": 256964,
                "poster": 51108
            }
        },
        "lead_fields/estandar@meetings": {
            "kind": "clip",
            "webm": "estudio-contable-horizonte--lead_fields--estandar--meetings.a5252dbf9e.webm",
            "mp4": "estudio-contable-horizonte--lead_fields--estandar--meetings.345035ac74.mp4",
            "poster": "estudio-contable-horizonte--lead_fields--estandar--meetings.0d9c4fffc9.poster.webp",
            "width": 1060,
            "height": 720,
            "duration": 6.7,
            "bytes": {
                "webm": 186291,
                "mp4": 130810,
                "poster": 49424
            }
        },
        "lead_fields/propios": {
            "kind": "clip",
            "webm": "clinica-buena-vida--lead_fields--propios.3e82c9e379.webm",
            "mp4": "clinica-buena-vida--lead_fields--propios.e2519de719.mp4",
            "poster": "clinica-buena-vida--lead_fields--propios.70b3391244.poster.webp",
            "width": 1060,
            "height": 720,
            "duration": 11.4,
            "bytes": {
                "webm": 328384,
                "mp4": 220335,
                "poster": 44400
            }
        },
        "locations/main": {
            "kind": "clip",
            "webm": "clinica-buena-vida--locations--main.41b61b80b4.webm",
            "mp4": "clinica-buena-vida--locations--main.7e8d75219e.mp4",
            "poster": "clinica-buena-vida--locations--main.95c03d72f3.poster.webp",
            "width": 1060,
            "height": 720,
            "duration": 22.1,
            "bytes": {
                "webm": 410180,
                "mp4": 318917,
                "poster": 33404
            }
        },
        "objective/main@appointments": {
            "kind": "clip",
            "webm": "clinica-buena-vida--objective--main--appointments.e0c2caac6f.webm",
            "mp4": "clinica-buena-vida--objective--main--appointments.5291604999.mp4",
            "poster": "clinica-buena-vida--objective--main--appointments.46ac1b0308.poster.webp",
            "width": 808,
            "height": 720,
            "duration": 7.8,
            "bytes": {
                "webm": 147179,
                "mp4": 125992,
                "poster": 28636
            }
        },
        "objective/main@meetings": {
            "kind": "clip",
            "webm": "estudio-contable-horizonte--objective--main--meetings.36a1f78f5f.webm",
            "mp4": "estudio-contable-horizonte--objective--main--meetings.0af5bf2949.mp4",
            "poster": "estudio-contable-horizonte--objective--main--meetings.57343ba67b.poster.webp",
            "width": 808,
            "height": 720,
            "duration": 7.5,
            "bytes": {
                "webm": 213495,
                "mp4": 202530,
                "poster": 30240
            }
        },
        "processing/main": {
            "kind": "clip",
            "webm": "clinica-buena-vida--processing--main.d2ca868ce1.webm",
            "mp4": "clinica-buena-vida--processing--main.bb21422d18.mp4",
            "poster": "clinica-buena-vida--processing--main.19ba211389.poster.webp",
            "width": 808,
            "height": 720,
            "duration": 8.5,
            "bytes": {
                "webm": 133652,
                "mp4": 79596,
                "poster": 32434
            }
        },
        "qualifying/main": {
            "kind": "clip",
            "webm": "clinica-buena-vida--qualifying--main.475261c448.webm",
            "mp4": "clinica-buena-vida--qualifying--main.f4f3292caf.mp4",
            "poster": "clinica-buena-vida--qualifying--main.7bf179384f.poster.webp",
            "width": 1060,
            "height": 720,
            "duration": 23.9,
            "bytes": {
                "webm": 563030,
                "mp4": 414325,
                "poster": 37174
            }
        },
        "sources/main": {
            "kind": "clip",
            "webm": "clinica-buena-vida--sources--main.fe67b2724e.webm",
            "mp4": "clinica-buena-vida--sources--main.8eb25fddf5.mp4",
            "poster": "clinica-buena-vida--sources--main.901fa16bc6.poster.webp",
            "width": 808,
            "height": 720,
            "duration": 11.8,
            "bytes": {
                "webm": 204790,
                "mp4": 139982,
                "poster": 38428
            }
        },
        "style/main": {
            "kind": "clip",
            "webm": "clinica-buena-vida--style--main.e163aa0ffe.webm",
            "mp4": "clinica-buena-vida--style--main.95a1f3cd1d.mp4",
            "poster": "clinica-buena-vida--style--main.f3d03f8442.poster.webp",
            "width": 1060,
            "height": 720,
            "duration": 11.7,
            "bytes": {
                "webm": 334479,
                "mp4": 311373,
                "poster": 45114
            }
        }
    },
};

export type OnboardingObjective = "appointments" | "meetings";

export const onboardingMediaKey = (stage: string, sub: string | null | undefined) => `${stage}/${sub || "main"}`;

/** Most specific recorded clip for this screen, or null when none exists. */
export const resolveOnboardingMediaKey = (
    manifest: GuideMediaManifest,
    stage: string,
    sub: string | null | undefined,
    objective: OnboardingObjective | null | undefined,
): string | null => {
    const base = onboardingMediaKey(stage, sub);
    const candidates = objective ? [`${base}@${objective}`, base] : [base];
    return candidates.find((key) => Boolean(manifest.items[key])) ?? null;
};
