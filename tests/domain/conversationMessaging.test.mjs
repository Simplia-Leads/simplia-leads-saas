import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    WHATSAPP_SERVICE_WINDOW_MS,
    pickLastIncomingAtMs,
    resolveCustomerServiceWindow,
    resolveComposerState,
    formatServiceWindowRemaining,
} = jiti("../../src/domain/conversation/messaging.ts");

const NOW = Date.parse("2026-08-04T12:00:00.000Z");
const hoursAgo = (hours) => NOW - hours * 60 * 60 * 1000;

const openWhatsappWindow = () => resolveCustomerServiceWindow({
    applies: true,
    lastIncomingAtMs: hoursAgo(1),
    now: NOW,
});

// --- pickLastIncomingAtMs -------------------------------------------------

{
    // Solo los ENTRANTES reabren la ventana: un saliente posterior no cuenta.
    const last = pickLastIncomingAtMs([
        { role: "incoming", createdAtMs: hoursAgo(10) },
        { role: "incoming", createdAtMs: hoursAgo(3) },
        { role: "outgoing", createdAtMs: hoursAgo(1) },
    ]);
    assert.equal(last, hoursAgo(3), "toma el ultimo entrante, ignorando salientes posteriores");
}

{
    assert.equal(pickLastIncomingAtMs([]), null, "sin mensajes no hay ventana");
    assert.equal(
        pickLastIncomingAtMs([{ role: "outgoing", createdAtMs: hoursAgo(2) }]),
        null,
        "solo salientes: la ventana nunca se abrio",
    );
    assert.equal(
        pickLastIncomingAtMs([{ role: null, createdAtMs: hoursAgo(2) }]),
        null,
        "las actividades del sistema (role null) se ignoran",
    );
    assert.equal(
        pickLastIncomingAtMs([{ role: "incoming", createdAtMs: 0 }]),
        null,
        "un entrante sin fecha utilizable no abre la ventana",
    );
    assert.equal(
        pickLastIncomingAtMs([
            { role: "incoming", createdAtMs: Number.NaN },
            { role: "incoming", createdAtMs: hoursAgo(5) },
        ]),
        hoursAgo(5),
        "una fecha corrupta no rompe la busqueda",
    );
}

// --- resolveCustomerServiceWindow ----------------------------------------

{
    // Telegram / sitio web: nunca hay ventana, nunca se bloquea.
    const window = resolveCustomerServiceWindow({ applies: false, lastIncomingAtMs: hoursAgo(99), now: NOW });
    assert.equal(window.applies, false);
    assert.equal(window.isOpen, true, "un canal sin ventana siempre esta abierto");
    assert.equal(window.expiresAtMs, null, "sin ventana no hay vencimiento que mostrar");
}

{
    const window = resolveCustomerServiceWindow({ applies: true, lastIncomingAtMs: hoursAgo(1), now: NOW });
    assert.equal(window.isOpen, true);
    assert.equal(window.expiresAtMs, hoursAgo(1) + WHATSAPP_SERVICE_WINDOW_MS);
    assert.equal(window.remainingMs, 23 * 60 * 60 * 1000, "quedan 23h tras 1h del ultimo entrante");
}

{
    const window = resolveCustomerServiceWindow({ applies: true, lastIncomingAtMs: hoursAgo(25), now: NOW });
    assert.equal(window.isOpen, false, "pasadas 24h la ventana se cierra");
    assert.equal(window.remainingMs, 0);
}

{
    // Borde exacto: justo a las 24h ya esta cerrada, no "casi".
    const window = resolveCustomerServiceWindow({ applies: true, lastIncomingAtMs: hoursAgo(24), now: NOW });
    assert.equal(window.isOpen, false, "a las 24h exactas la ventana ya vencio");
}

{
    const window = resolveCustomerServiceWindow({ applies: true, lastIncomingAtMs: null, now: NOW });
    assert.equal(window.isOpen, false, "WhatsApp sin ningun entrante: no se puede iniciar con texto libre");
    assert.equal(window.lastIncomingAtMs, null);
}

// --- resolveComposerState -------------------------------------------------

const paidPanel = {
    planTier: "paid",
    canUseConversationPanel: true,
    hasChatwootConversation: true,
    window: openWhatsappWindow(),
};

{
    const state = resolveComposerState(paidPanel);
    assert.deepEqual(state, { canSendMessage: true, canManageLead: true, reason: null });
}

{
    // El trial gana sobre todo lo demas: ni escribe ni gestiona el lead.
    const state = resolveComposerState({ ...paidPanel, planTier: "trial" });
    assert.equal(state.canSendMessage, false);
    assert.equal(state.canManageLead, false);
    assert.equal(state.reason, "trial");
}

{
    const state = resolveComposerState({ ...paidPanel, canUseConversationPanel: false });
    assert.equal(state.reason, "role", "un rol sin la pestana no escribe aunque el plan sea pago");
}

{
    const state = resolveComposerState({ ...paidPanel, hasChatwootConversation: false });
    assert.equal(state.reason, "no_conversation", "un lead solo en el archivo historico no es escribible");
}

{
    // Ventana vencida: no se escribe, pero SI se puede etiquetar y togglear `agente`.
    const state = resolveComposerState({
        ...paidPanel,
        window: resolveCustomerServiceWindow({ applies: true, lastIncomingAtMs: hoursAgo(30), now: NOW }),
    });
    assert.equal(state.canSendMessage, false);
    assert.equal(state.canManageLead, true, "etiquetar no depende de la ventana de 24h");
    assert.equal(state.reason, "window_closed");
}

{
    // Precedencia: en trial y con la ventana vencida, el motivo accionable es el plan.
    const state = resolveComposerState({
        ...paidPanel,
        planTier: "trial",
        window: resolveCustomerServiceWindow({ applies: true, lastIncomingAtMs: hoursAgo(30), now: NOW }),
    });
    assert.equal(state.reason, "trial", "el plan pesa mas que la ventana en el mensaje al usuario");
}

// --- formatServiceWindowRemaining ----------------------------------------

{
    assert.equal(formatServiceWindowRemaining(3 * 3600000 + 20 * 60000), "3 h 20 m");
    assert.equal(formatServiceWindowRemaining(45 * 60000), "45 m");
    assert.equal(formatServiceWindowRemaining(0), "", "vencida no muestra contador");
    assert.equal(formatServiceWindowRemaining(Number.POSITIVE_INFINITY), "", "canal sin ventana no muestra contador");
    assert.equal(formatServiceWindowRemaining(30 * 1000), "1 m", "menos de un minuto no se muestra como 0 m");
}

console.log("ok - conversation messaging: ventana de 24h de WhatsApp y permisos del composer");
