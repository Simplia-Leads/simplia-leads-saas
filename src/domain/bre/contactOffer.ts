/**
 * «Ofrecer contacto con un asesor sin agendar» del lado del navegador (2026-11-18).
 *
 * Copia de las constantes de `supabase/functions/_shared/contact-offer.ts`, que es lo que aplica el
 * runtime; la prueba `tests/features/contactOffer.test.mjs` exige que coincidan. Cambia los dos juntos.
 */
export const DEFAULT_CONTACT_OFFER_TEXT = 'Si prefiere que un asesor le contacte sin agendar, dígamelo.';
export const CONTACT_OFFER_TEXT_MAX = 200;

export type ContactOfferMoment = 'booking' | 'data';
