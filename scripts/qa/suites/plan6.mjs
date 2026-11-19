/**
 * PLAN 6 (2026-11-18) — la segunda prueba de Jorge (PRODESEG, conversación 19) y las opciones nuevas por
 * negocio, en Prodeseg Test con la configuración de PRODESEG copiada tal cual y, encima, las opciones encendidas:
 *   - B: alias «carro, auto, vehículo, moto, camioneta» en Seguro Vehicular;
 *   - C: «Pedir los datos en dos mensajes»;
 *   - D: «Ofrecer contacto con un asesor sin agendar», al mostrar los horarios;
 *   - E: «Pedir datos antes de pasar al equipo» en la rama de asesoría (decisión: no se cobra como SQL).
 *
 * `soloExplicita`: corre solo con `--suites plan6`; nunca entra en una corrida completa de test3/test4.
 * Ninguna reserva se confirma (no hay evento de calendario ni correo de reserva). Las dos derivaciones sí
 * mandan el aviso al equipo de Prodeseg Test, que es parte de lo que se prueba.
 *
 * E va primero: las etiquetas nunca retroceden, y lo que se comprueba es que E no ponga `interesado`.
 */
import { cw, rest } from "../bot-conversation.mjs";
import { mal, ok } from "../lib/matchers.mjs";

const texto = (ctx) => String(ctx.turno.texto ?? "");
const dice = (re, descripcion) => Object.assign((ctx) => {
    const m = texto(ctx).match(re);
    return m ? ok(m[0]) : mal(`no dijo ${descripcion}: «${texto(ctx).slice(0, 200)}»`);
}, { descripcion: `dice ${descripcion}` });
const noDice = (re, descripcion) => Object.assign((ctx) => {
    const m = texto(ctx).match(re);
    return m ? mal(`dijo ${descripcion}: «${m[0]}»`) : ok();
}, { descripcion: `no dice ${descripcion}` });
const etiquetas = ({ tiene = [], noTiene = [] }) => Object.assign(async (ctx) => {
    const detalle = await cw(ctx.negocio, `/conversations/${ctx.conv.conversationId}`);
    const labels = detalle.labels ?? detalle.payload?.labels ?? [];
    const faltan = tiene.filter((label) => !labels.includes(label));
    const sobran = noTiene.filter((label) => labels.includes(label));
    return faltan.length || sobran.length
        ? mal(`etiquetas [${labels.join(", ")}]: faltan ${faltan.join(", ") || "-"}, sobran ${sobran.join(", ") || "-"}`)
        : ok(`etiquetas [${labels.join(", ")}]`);
}, { descripcion: `etiquetas con ${tiene.join(", ") || "-"} y sin ${noTiene.join(", ") || "-"}`, final: true });

/** Cada caso arranca sin solicitud abierta del motor, sin oferta pendiente y sin etiquetas. */
const preparar = async ({ negocio, conv }) => {
    const filtro = `organization_id=eq.${negocio.orgId}&conversation_id=eq.${conv.conversationId}`;
    const representar = { headers: { Prefer: "return=representation" } };
    await rest(`/rest/v1/qualification_requests?${filtro}&closed_at=is.null`,
        { method: "PATCH", body: JSON.stringify({ closed_at: new Date().toISOString() }), ...representar });
    await rest(`/rest/v1/qualification_handoff_offers?${filtro}`, { method: "DELETE", ...representar });
    await cw(negocio, `/conversations/${conv.conversationId}/labels`, { method: "POST", body: JSON.stringify({ labels: [] }) });
};

const AVISO_AL_EQUIPO = /avis[eé] a nuestro equipo/i;

export default [
    {
        id: "plan6-e-asesoria-con-datos",
        negocio: "prodesegtest",
        soloExplicita: true,
        porque: "E: la rama de asesoría pide los datos y deriva al equipo, sin cobrarse como SQL.",
        preparar,
        turnos: [
            { yo: "Hola" },
            { yo: "Quiero asesoría", espera: [dice(/Seguro Vehicular/, "las opciones de asesoría")] },
            {
                yo: "Seguro Vehicular",
                espera: [
                    dice(/Para que un asesor de nuestro equipo le contacte/, "que pide los datos para que lo contacten"),
                    noDice(/coordinar su reuni[oó]n/i, "que coordina una reunión"),
                ],
            },
            { yo: "{NOMBRE}\n{TELEFONO}\n{EMAIL}\nQuito", espera: [dice(AVISO_AL_EQUIPO, "que avisó al equipo")] },
        ],
        final: [etiquetas({ tiene: ["tiene_dudas"], noTiene: ["interesado"] })],
    },
    {
        id: "plan6-bcd-conversacion-19",
        negocio: "prodesegtest",
        soloExplicita: true,
        porque: "B, C y D con las palabras de Jorge: «carro», celular y cédula en líneas seguidas, «solo envíeme la cotización».",
        preparar,
        turnos: [
            { yo: "Hola" },
            { yo: "Quiero una cotización", espera: [dice(/Seguro Vehicular/, "las opciones de cotización")] },
            {
                yo: "Hola! estoy buscando un seguro para mi carro",
                espera: [dice(/Nombre y apellido/i, "el primer mensaje de datos"), noDice(/placa/i, "la placa en el primer mensaje")],
            },
            {
                yo: "{NOMBRE}\n{TELEFONO}\n1723223995\n{EMAIL}\nQuito",
                espera: [
                    dice(/Para cotizar su Seguro Vehicular, compártame:/, "el encabezado del segundo mensaje"),
                    dice(/placa/i, "la placa en el segundo mensaje"),
                    noDice(/n[uú]mero de contacto/i, "el celular otra vez"),
                ],
            },
            {
                yo: "Placa PBA1234\nValor aproximado 15000 dólares",
                espera: [dice(/Si prefiere que un asesor le contacte sin agendar, dígamelo\./, "la oferta de contacto sin agendar")],
            },
            { yo: "Solo envíeme la cotización", espera: [dice(AVISO_AL_EQUIPO, "que avisó al equipo")] },
        ],
        final: [etiquetas({ tiene: ["tiene_dudas", "interesado"] })],
    },
];
