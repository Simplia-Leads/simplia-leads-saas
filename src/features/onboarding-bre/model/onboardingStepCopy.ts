import type { WizardStage } from "./onboardingParts";

/**
 * The five answers every onboarding screen gives, in this order (spec:
 * SimpliaLeads_Onboarding_Final_UI_UX.md §3): what to do (title), what it is
 * for, a finished example, how to know it is right, and what to do when the
 * data is missing.
 *
 * Rules for this copy: plain business language, fictitious example data only
 * ("Clínica Buena Vida"), and never promise something the product does not
 * do today — every sentence here was checked against the real wizard.
 */
export type StageCopy = {
    title: string;
    purpose: string;
    example: string;
    check: string;
    fallback: string;
};

export const ONBOARDING_STEP_COPY: Record<WizardStage, StageCopy> = {
    before_start: {
        title: "Vamos a preparar tu asistente",
        purpose: "Tu asistente atenderá a tus clientes por chat, responderá sus dudas y les agendará. Lo preparamos en tres partes: tu negocio, tu embudo de ventas y la conexión de tus cuentas.",
        example: "Clínica Buena Vida contó qué servicios ofrece, eligió citas presenciales en su sede La Carolina y conectó su Gmail para enviar las confirmaciones.",
        check: "Sabes cuáles son las tres partes y tienes a mano tu página web y la lista de lo que vendes.",
        fallback: "Puedes hacerlo por partes: cada paso queda guardado cuando lo confirmas, y lo que escribas sin guardar se conserva en este dispositivo.",
    },
    sources: {
        title: "¿Dónde podemos conocer tu negocio?",
        purpose: "Leemos tu página web y tus redes para preparar la información de tu negocio por ti, así no tienes que escribir todo desde cero.",
        example: "Página web: https://clinicabuenavida.com · Instagram: https://instagram.com/clinicabuenavida",
        check: "Cada enlace abre la página oficial de tu negocio. Agregar una red aquí no la conecta para responder mensajes: eso se hace después, en Integraciones.",
        fallback: "La página web es obligatoria; las redes son opcionales. Copia el enlace completo desde la barra del navegador.",
    },
    processing: {
        title: "Estamos leyendo tu información",
        purpose: "Revisamos tu web y tus redes para entender qué haces, qué vendes y dónde atiendes. Puede tardar algunos minutos.",
        example: "Encontramos: «Clínica dental en Quito que ofrece limpieza, ortodoncia e implantes».",
        check: "Cada fuente aparece como lista o con un aviso. No necesitas esperar aquí: puedes seguir con tus números de venta y tus productos.",
        fallback: "Si una fuente no se pudo leer, pulsa «Reintentar». Si sigue fallando, quítala de tus fuentes y continúa con las demás.",
    },
    gaps: {
        title: "¿Está bien lo que encontramos?",
        purpose: "Te mostramos lo que entendimos de tu negocio para que lo confirmes o lo corrijas. Tu asistente responderá con esta información.",
        example: "Sugerencia: «Atendemos de lunes a viernes de 9:00 a 17:00». Si también abres los sábados, la corriges antes de confirmar.",
        check: "Cada dato describe tu negocio tal como funciona hoy, no como funcionaba antes.",
        fallback: "Si una sugerencia no es correcta, escríbela como debe ser. Si no conoces un dato, pon lo más cercano: puedes volver a este paso.",
    },
    internal: {
        title: "¿Cuánto vende tu negocio?",
        purpose: "Con estos números medimos si tus campañas y tu asistente te dejan ganancia. Son estimaciones: no tienen que ser exactos.",
        example: "Ticket promedio USD 40 · LTV USD 240 · CAC USD 15 · Modelo: servicios presenciales.",
        check: "Cada valor está en la moneda correcta y corresponde a tu negocio actual.",
        fallback: "Si no tienes un número, usa «Calcúlalo conmigo» con datos que sí conoces, o escribe un rango aproximado.",
    },
    catalog: {
        title: "¿Qué vendes?",
        purpose: "Aquí le enseñas a tu asistente qué productos y servicios ofreces. Podrá nombrarlos cuando un cliente pregunte qué vendes y, si consulta uno en particular, responder con la descripción y el precio que hayas registrado, sin inventar información.",
        example: "Limpieza dental · USD 40 · Incluye valoración y limpieza. Ortodoncia · desde USD 900.",
        check: "Tus productos o servicios más consultados aparecen con un nombre claro; añade descripción y precio cuando quieras que el asistente también pueda comunicarlos.",
        fallback: "Empieza por los productos o servicios que más te preguntan. Si ya tienes un catálogo o una lista de precios, puedes subirla como documento.",
    },
    qualifying: {
        title: "¿Qué necesitas saber antes de agendar?",
        purpose: "Decide si tu asistente hará preguntas antes de pasar a la cita o reunión. Si las activas, cada respuesta puede llevar a otra pregunta, a tu equipo o a la agenda, y en cada respuesta que llega a la agenda eliges qué datos pedir.",
        example: "«¿Qué seguro te interesa?» Vehicular → pregunta por el valor del auto → agenda pidiendo nombre, correo y placa.",
        check: "Cada pregunta trata una sola cosa, cada respuesta tiene un destino y sabes qué datos se piden en cada ruta.",
        fallback: "Es opcional. Si no necesitas filtrar a nadie, desactiva las preguntas y elige los datos en el paso siguiente.",
    },
    objective: {
        title: "¿Qué quieres que pase al final de la conversación?",
        purpose: "Define qué ofrecerá tu asistente cuando el cliente esté listo: una cita en tu local o una reunión online.",
        example: "Clínica Buena Vida elige «citas»: el cliente agenda y va a la sede.",
        check: "La opción coincide con cómo atiendes de verdad a tus clientes.",
        fallback: "Elige cómo atiendes la mayoría de las veces. Si cambia, podrás modificarlo después desde Asistente de Ventas.",
    },
    locations: {
        title: "¿Dónde atiendes?",
        purpose: "Tu asistente usa tus sedes para dar la dirección correcta y ofrecer horarios en cada una.",
        example: "Sede La Carolina · Av. Amazonas N34-120 · Lunes a viernes de 9:00 a 17:00.",
        check: "Cada sede tiene dirección y horario, y su enlace de Google Maps abre el lugar correcto.",
        fallback: "Empieza con tu sede principal; puedes agregar las demás cuando quieras.",
    },
    agenda: {
        title: "¿Cada cuánto se puede agendar?",
        purpose: "Define cada cuánto empieza una cita y cuántas personas atiendes a la misma hora, para que tu asistente no ofrezca horas imposibles.",
        example: "Una cita cada 30 minutos, hasta 2 clientes a la misma hora.",
        check: "Las horas del ejemplo coinciden con las que de verdad puedes atender.",
        fallback: "Si no estás seguro, empieza con 30 minutos y 1 persona por hora; puedes ajustarlo después.",
    },
    lead_fields: {
        title: "¿Qué datos debe pedir tu asistente?",
        purpose: "Son los datos del cliente que tu asistente pide para confirmar la cita y avisarte. Si más adelante activas preguntas filtro, podrás pedir datos distintos según cada respuesta.",
        example: "Nombre completo y correo, para enviarle la confirmación.",
        check: "Solo pides lo que de verdad usas. Cada dato muestra para qué sirve.",
        fallback: "Si dudas, deja nombre y correo: pedir menos datos hace que más clientes terminen de agendar.",
    },
    style: {
        title: "¿Cómo debe escribir tu asistente?",
        purpose: "Elige cuánto usará los emojis. Mira cómo se vería un mensaje con cada opción.",
        example: "Hola, soy el asistente de Clínica Buena Vida. ¿En qué te puedo ayudar?",
        check: "El mensaje de ejemplo se parece a cómo le escribirías tú a un cliente.",
        fallback: "Si no lo sabes, elige «moderado»: puedes cambiarlo después desde Asistente de Ventas.",
    },
    generate: {
        title: "Crea tu asistente",
        purpose: "Confirma el resumen y genera tu asistente con toda la información que configuraste.",
        example: "Citas presenciales · cada 30 minutos · pide nombre y correo · emojis moderados.",
        check: "El resumen coincide con tu negocio. Si algo no está bien, vuelve a ese paso desde la lista de arriba.",
        fallback: "Crear el asistente puede tardar unos minutos. Si falla, inténtalo de nuevo: tu información sigue guardada.",
    },
    review: {
        title: "Revisión técnica",
        purpose: "Solo para el equipo de Simplia: revisa lo que la IA decidió antes de activar el asistente.",
        example: "Prompt y reglas de clasificación generados para este negocio.",
        check: "Las decisiones de la IA coinciden con la información aprobada por el negocio.",
        fallback: "Si algo no cuadra, regenera la versión.",
    },
    connect: {
        title: "Conecta tus cuentas",
        purpose: "Conecta el correo desde el que tu asistente enviará las confirmaciones, la clave de OpenAI que usará y los correos donde te avisaremos. Con eso, Simplia activa tu asistente.",
        example: "Gmail agenda@clinicabuenavida.com, la clave de OpenAI de la clínica y avisos a recepcion@clinicabuenavida.com.",
        check: "Los requisitos obligatorios aparecen como configurados. Meta Ads y Meta CAPI son opcionales.",
        fallback: "Cada conexión tiene una guía paso a paso con video. Si te atascas, escríbenos por WhatsApp.",
    },
};
