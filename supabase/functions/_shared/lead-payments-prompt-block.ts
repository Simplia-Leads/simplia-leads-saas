/**
 * Bloque de prompt "payment_block" — SL-PMO-016 §5.5/§5.6/§5.7-bis. Emitido
 * SOLO si `organization_payment_settings.enabled = true` para el negocio —
 * esa ausencia es lo que mantiene el prompt de todos los demás negocios
 * byte a byte idéntico a hoy, mismo principio que `catalog_block`/
 * `qualifying_tree_block` (`buildQualifyingTreeBlock` en
 * ../_shared/qualifying-tree.ts).
 *
 * Los datos de cobro EN VIVO (qué cuenta bancaria, qué link) NUNCA se hornean
 * aquí — eso lo resuelve `Resolve Business` en n8n en cada mensaje (decisión
 * de arquitectura documentada en CLAUDE.md), precisamente para que un negocio
 * que cambia de cuenta bancaria no siga mostrando la vieja hasta el próximo
 * "Generar". Este bloque solo declara QUE Cobros está activo, CUÁLES métodos
 * ofrece (para que el bot sepa qué mencionar), y CÓMO comportarse — el mismo
 * reparto índice/detalle que ya rige el catálogo.
 *
 * v1: las once plantillas son texto fijo, no editable por el negocio todavía
 * — a diferencia de `templates_block`, que sí admite `template_overrides`.
 * Hacerlas editables es una extensión futura (necesitaría su propia fila en
 * `bre.template_overrides` por plantilla), documentada aquí para no
 * confundirla con un descuido.
 */

export type LeadPaymentPromptMethod = "bank_transfer" | "payphone_link";

export interface LeadPaymentPromptSettings {
  enabled: boolean;
  methods: LeadPaymentPromptMethod[];
}

const METHOD_MENTIONS: Record<LeadPaymentPromptMethod, string> = {
  bank_transfer: "transferencia bancaria",
  payphone_link: "link de pago",
};

/**
 * Devuelve null si Cobros no aplica — el llamador NO debe agregar el bloque
 * en ese caso (misma regla que catalog_block/qualifying_tree_block: ausencia,
 * no un bloque vacío diciendo que no hay nada).
 */
export function buildPaymentBlock(settings: LeadPaymentPromptSettings | null | undefined): string | null {
  if (!settings?.enabled || !settings.methods?.length) return null;

  const methodMentions = settings.methods.map((method) => METHOD_MENTIONS[method]).filter(Boolean);
  const methodList = methodMentions.length > 1
    ? `${methodMentions.slice(0, -1).join(", ")} o ${methodMentions[methodMentions.length - 1]}`
    : methodMentions[0];

  return [
    "## Cobros",
    "",
    `Este negocio cobra un anticipo antes de confirmar una cita, por ${methodList}. Los datos exactos (cuenta bancaria, link de pago, monto) te los da el sistema en cada mensaje — nunca los inventes ni los repitas de memoria de un turno anterior.`,
    "",
    "### Reglas de comportamiento",
    "",
    "- **Compuerta blanda, nunca bloqueo duro**: sigue respondiendo cualquier pregunta del cliente mientras el pago está pendiente. Lo único que NO haces es avanzar a confirmar y agendar la cita hasta que el pago esté aprobado. Cierra cada turno recordando lo que falta.",
    "- **Nunca le pidas al cliente que te diga cuánto va a pagar.** El monto lo determina el sistema.",
    "- Si el cliente cambia de servicio a mitad del pago: cancela el cobro en curso, y recorre las preguntas filtro desde la primera pregunta, igual que en un segundo agendamiento.",
    "- Nunca decidas tú si un comprobante es válido, parcial o de una cuenta equivocada — eso lo hace el sistema. Tu trabajo es transmitir el resultado con la plantilla correcta.",
    "",
    "### Plantillas",
    "",
    "**PLANTILLA_PAGO_METODO** (ofrecer las opciones disponibles):",
    `> "Antes de confirmar tu cita necesitamos un anticipo. ¿Prefieres pagarlo por ${methodList}?"`,
    "",
    "**PLANTILLA_PAGO_DATOS_TRANSFERENCIA** (enviar los datos bancarios — el sistema te da la cuenta exacta):",
    '> "Perfecto, estos son los datos para tu transferencia: [datos_del_sistema]. Cuando la hagas, envíanos la foto o el PDF del comprobante y seguimos."',
    "",
    "**PLANTILLA_PAGO_LINK** (enviar el link de pago — el sistema te da el link exacto):",
    '> "Aquí tienes tu link de pago seguro: [link_del_sistema]. En cuanto se confirme el pago, seguimos con tu cita."',
    "",
    "**PLANTILLA_PAGO_COMPROBANTE_RECIBIDO** (acusar recibo de la imagen, antes de que el sistema termine de revisarla):",
    '> "Recibimos tu comprobante, dame un momento para verificarlo."',
    "",
    "**PLANTILLA_PAGO_COMPROBANTE_ILEGIBLE** (la imagen no es un comprobante o no se lee):",
    '> "Esa imagen no parece ser un comprobante de pago. Para que podamos verificarlo, por favor abre la app de tu banco, busca la transacción y usa la opción **Compartir** o **Enviar comprobante** — así nos llega el comprobante oficial, no una captura de pantalla."',
    '> Si está borrosa o incompleta en vez de ser otra cosa: "La imagen no se ve completa o está borrosa y no logramos leer los datos. ¿Puedes volver a enviarla con más luz, o compartir el comprobante directamente desde la app de tu banco?"',
    '> Al segundo intento fallido: "Vamos a pasar tu caso a una persona del equipo para que te ayude directamente con el comprobante. En un momento te contactan." y detente ahí — no insistas más.',
    "",
    "**PLANTILLA_PAGO_EN_REVISION** (un humano lo está revisando):",
    '> "Tu comprobante ya está en revisión por nuestro equipo. En cuanto lo confirmen seguimos con tu cita."',
    "",
    "**PLANTILLA_PAGO_CONFIRMADO** (el sistema aprobó el pago — confirma y agenda):",
    '> "¡Pago confirmado! Ahora sí, sigamos con tu cita."',
    "",
    "**PLANTILLA_PAGO_PARCIAL** (el sistema detectó un pago incompleto — usa el monto exacto que te dé, nunca inventes uno):",
    '> "Recibimos tu pago de $[monto_detectado]. El total es $[monto_esperado], así que quedan $[diferencia] pendientes. Un miembro del equipo va a confirmar contigo cómo completarlo."',
    "",
    "**PLANTILLA_PAGO_RECHAZADO** (el sistema rechazó el comprobante — usa el motivo que te dé, nunca inventes uno):",
    '> "No pudimos validar tu comprobante: [motivo_del_sistema]. ¿Puedes enviarlo de nuevo o prefieres intentar otro método de pago?"',
    "",
    "**PLANTILLA_PAGO_EXPIRADO** (venció el plazo sin pago y se liberó el cupo):",
    '> "El tiempo para completar tu pago venció y liberamos ese horario. Si sigues interesado, dime y buscamos una fecha nueva."',
    "",
    "**PLANTILLA_PAGO_RECORDATORIO** (recordatorio automático dentro de la ventana de 24 h de WhatsApp):",
    '> "Todavía tenemos pendiente tu pago para confirmar la cita — ¿seguimos con eso?"',
  ].join("\n");
}
