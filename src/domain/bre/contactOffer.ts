/**
 * «Ofrecer contacto con un asesor sin agendar» del lado del navegador (2026-11-18).
 *
 * Copia de las constantes de `supabase/functions/_shared/contact-offer.ts`, que es lo que aplica el
 * runtime; la prueba `tests/features/contactOffer.test.mjs` exige que coincidan. Cambia los dos juntos.
 */
export const DEFAULT_CONTACT_OFFER_TEXT = 'Si prefiere que un asesor le contacte sin agendar, dígamelo.';
export const CONTACT_OFFER_TEXT_MAX = 200;

export type ContactOfferMoment = 'booking' | 'data';

/**
 * Recomendación de la plataforma (Plan 7, 2026-11-19): «Al mostrar los horarios». El cliente ya dejó sus datos,
 * así que si no quiere agendar, tu equipo igual tiene con qué llamarlo; ofrecerlo antes corta la agenda a quien
 * sí iba a agendar.
 */
export const RECOMMENDED_CONTACT_OFFER_MOMENT: ContactOfferMoment = 'booking';

/** Frases que el asistente reconoce como «prefiero que me contacten»; la prueba las pasa por `acceptsContactOffer`. */
export const CONTACT_OFFER_TRIGGER_EXAMPLES = [
    'Solo envíeme la cotización',
    'Que me contacten',
    'Sin agendar',
    'Prefiero que me llame un asesor',
] as const;

/** Frases que NO lo activan: un «sí» también contesta a los horarios, y posponer o rechazar no es pedir contacto. */
export const CONTACT_OFFER_NON_TRIGGER_EXAMPLES = ['Sí', 'No me llamen', 'Todavía no', 'Mejor el martes'] as const;
