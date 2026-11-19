// «Ofrecer contacto con un asesor sin agendar»: qué cuenta como aceptar y qué no.
// supabase/functions/_shared/contact-offer.ts
import assert from "node:assert/strict";
import test from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const offer = jiti("../../supabase/functions/_shared/contact-offer.ts");

test("aceptan: decir qué quiere en vez de agendar (Jorge, punto 4)", () => {
    for (const message of [
        "Solo envíeme la cotización",
        "solo la cotización por favor",
        "Mejor envíenme la cotización por correo",
        "mándeme la cotización por WhatsApp",
        "no quiero reunión, solo la cotización",
        "sin agendar por favor",
        "No necesito una cita",
        "prefiero que me contacten",
        "Llámenme mejor",
        "que me escriban por WhatsApp",
        "¿me pueden llamar?",
    ]) assert.equal(offer.acceptsContactOffer(message), true, message);
});

test("no aceptan: un sí suelto, una hora, un rechazo del contacto, posponer o preguntar", () => {
    for (const message of [
        "sí",
        "Sí, por favor",
        "el martes a las 10",
        "no quiero que me llamen",
        "No me contacten, por favor",
        "no quiero agendar todavía",
        "no quiero reunión hoy, mejor mañana",
        "no quiero cita el lunes, mejor el martes en la tarde",
        "¿Cómo se llaman los seguros?",
        "¿cuánto cuesta la cotización?",
        "quiero la cotización y agendar",
        "",
    ]) assert.equal(offer.acceptsContactOffer(message), false, message);
});

test("Ajustes muestra el mismo texto por defecto y el mismo tope que aplica el runtime", () => {
    const frontend = jiti("../../src/domain/bre/contactOffer.ts");
    assert.equal(frontend.DEFAULT_CONTACT_OFFER_TEXT, offer.DEFAULT_CONTACT_OFFER_TEXT);
    assert.equal(frontend.CONTACT_OFFER_TEXT_MAX, offer.CONTACT_OFFER_TEXT_MAX);
});

test("ajustes: apagada por defecto, texto y momento por defecto, y valores raros se ignoran", () => {
    assert.deepEqual(offer.contactOfferSettings(undefined),
        { enabled: false, text: offer.DEFAULT_CONTACT_OFFER_TEXT, moment: "booking" });
    assert.deepEqual(offer.contactOfferSettings({ offerContactEnabled: true, offerContactText: "  Si prefiere, le llama un asesor.  ", offerContactMoment: "data" }),
        { enabled: true, text: "Si prefiere, le llama un asesor.", moment: "data" });
    assert.equal(offer.contactOfferSettings({ offerContactEnabled: "true", offerContactMoment: "otro" }).enabled, false);
    assert.equal(offer.contactOfferSettings({ offerContactMoment: "otro" }).moment, "booking");
});
