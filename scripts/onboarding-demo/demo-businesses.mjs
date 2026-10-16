/**
 * The two FICTITIOUS businesses used to record the onboarding clips
 * (docs/onboarding-cliente/REDISENO_ONBOARDING_UI_UX.md §8):
 *
 * - Clínica Buena Vida — objective "citas" (in-person appointments, 2 sedes).
 * - Estudio Contable Horizonte — objective "reuniones" (online meetings).
 *
 * Everything here is invented: names, addresses, phones, prices. Phones use
 * the 000 pattern and the e-mail domains do not resolve (checked 2026-10-15),
 * so nothing points at a real person or company. `displayUrl` is what the
 * clips show being typed; the onboarding actually scrapes `siteUrl` (the same
 * pages, published on R2 by publish-demo-sites.mjs) because a fictitious
 * domain cannot be scraped. clinicabuenavida.com IS a real site — never use it.
 */
export const DEMO_SITE_HOST = "https://videos.simpliaconsulting.com";
export const DEMO_SITE_PREFIX = "guias/demo";

export const DEMO_BUSINESSES = [
    {
        slug: "clinica-buena-vida",
        objective: "appointments",
        name: "Clínica Buena Vida",
        displayUrl: "www.clinicabuenavida.ec",
        tagline: "Medicina general, odontología y pediatría en Quito, con cita previa.",
        colors: { primary: "#0F766E", accent: "#F59E0B", soft: "#ECFDF5" },
        about: [
            "Somos una clínica familiar con 12 años atendiendo a familias del norte de Quito y de Cumbayá.",
            "Trabajamos solo con cita previa para que nadie espere más de 10 minutos en sala.",
            "Nuestro equipo: 4 médicos generales, 3 odontólogos y 2 pediatras.",
        ],
        audience: "Familias, adultos y niños de Quito y Cumbayá que buscan atención médica y dental cercana, sin largas esperas.",
        differentiators: [
            "Atención con cita previa y puntualidad garantizada.",
            "Resultados de laboratorio en 24 horas, enviados por correo.",
            "Odontología y medicina general en el mismo lugar.",
            "Parqueadero gratuito en las dos sedes.",
        ],
        businessModels: ["Servicios por cita", "Venta recurrente"],
        metrics: { ticket: 45, ticketSales: 18000, ticketCount: 400, purchasesPerYear: 3, years: 4, adSpend: 600, otherSpend: 150, newCustomers: 25 },
        qualifying: { question: "¿Qué servicio necesitas? 🩺", options: ["Medicina general", "Odontología", "Pediatría"] },
        leadFields: { required: ["Nombre completo", "Número Celular"], atStart: "Nombre completo", custom: "¿Tienes seguro médico?" },
        catalogFileName: "Catalogo_Clinica_Buena_Vida.xlsx",
        services: [
            { category: "Medicina general", name: "Consulta de medicina general", price: "USD 25", amount: 25, note: "por consulta", duration: "30 minutos", description: "Valoración completa, diagnóstico y receta. Incluye toma de presión y peso." },
            { category: "Medicina general", name: "Chequeo preventivo anual", price: "USD 65", amount: 65, note: "paquete completo", duration: "45 minutos", description: "Consulta, exámenes de sangre básicos y electrocardiograma." },
            { category: "Odontología", name: "Limpieza dental", price: "USD 35", amount: 35, note: "por sesión", duration: "40 minutos", description: "Profilaxis con ultrasonido y pulido. Recomendada cada 6 meses." },
            { category: "Odontología", name: "Blanqueamiento dental", price: "USD 120", amount: 120, note: "una sesión", duration: "60 minutos", description: "Blanqueamiento en consultorio con lámpara LED, en una sola sesión." },
            { category: "Pediatría", name: "Consulta pediátrica", price: "USD 30", amount: 30, note: "por consulta", duration: "30 minutos", description: "Control de niño sano, vacunas y valoración de crecimiento hasta los 14 años." },
        ],
        locations: [
            { name: "Sede Norte", address: "Av. de los Shyris N35-120 y Portugal, Quito", reference: "Frente al parque La Carolina, edificio Torre Verde, planta baja.", hours: "Lunes a viernes 08:00 a 18:00 · Sábados 08:00 a 13:00" },
            { name: "Sede Cumbayá", address: "Av. Interoceánica km 12 y Francisco de Orellana, Cumbayá", reference: "Centro comercial Plaza del Valle, segundo piso, local 24.", hours: "Lunes a viernes 09:00 a 17:00" },
        ],
        hours: "Lunes a viernes de 08:00 a 18:00 y sábados de 08:00 a 13:00.",
        phone: "+593 2 000 0000",
        whatsapp: "+593 99 000 0001",
        email: "citas@clinicabuenavida.ec",
        payments: "Efectivo, tarjeta de crédito y débito, y transferencia bancaria.",
        policies: [
            "Para cancelar o cambiar su cita, avísenos con al menos 4 horas de anticipación.",
            "Llegue 10 minutos antes con su cédula.",
            "Los menores de edad deben venir con un adulto responsable.",
        ],
        faqs: [
            { q: "¿Atienden sin cita?", a: "Solo urgencias leves. Para consultas normales pedimos cita previa." },
            { q: "¿Aceptan seguros médicos?", a: "Sí, por reembolso: le entregamos la factura y los documentos para su aseguradora." },
            { q: "¿Cuánto dura una limpieza dental?", a: "Unos 40 minutos." },
        ],
    },
    {
        slug: "estudio-contable-horizonte",
        objective: "meetings",
        name: "Estudio Contable Horizonte",
        displayUrl: "www.estudiocontablehorizonte.com",
        tagline: "Contabilidad, impuestos y asesoría tributaria para pymes y emprendedores, 100 % en línea.",
        colors: { primary: "#1E3A8A", accent: "#0EA5E9", soft: "#EFF6FF" },
        about: [
            "Somos un estudio contable de Guayaquil que atiende a pymes y emprendedores de todo el país.",
            "Todas nuestras asesorías son por videollamada: no necesita venir a una oficina.",
            "Llevamos la contabilidad de más de 150 negocios.",
        ],
        audience: "Pymes, emprendedores y profesionales independientes que necesitan llevar su contabilidad y sus impuestos al día.",
        differentiators: [
            "Primera reunión de diagnóstico sin costo (30 minutos).",
            "Un contador asignado que conoce su negocio.",
            "Recordatorios de vencimientos tributarios por correo.",
            "Reportes mensuales claros, sin tecnicismos.",
        ],
        businessModels: ["Venta recurrente", "Servicios por proyecto"],
        metrics: { ticket: 180, ticketSales: 27000, ticketCount: 150, purchasesPerYear: 12, years: 3, adSpend: 900, otherSpend: 300, newCustomers: 12 },
        qualifying: { question: "¿Qué necesitas resolver? 📊", options: ["Contabilidad mensual", "Impuestos", "Crear una empresa"] },
        leadFields: { required: ["Nombre completo", "Ciudad"], atStart: "Nombre completo", custom: "¿Tu negocio ya tiene RUC?" },
        catalogFileName: "Catalogo_Estudio_Contable_Horizonte.xlsx",
        services: [
            { category: "Contabilidad", name: "Contabilidad mensual para pymes", price: "Desde USD 180 al mes", amount: 180, note: "desde, al mes", duration: "Mensual", description: "Registro contable, conciliaciones bancarias y estados financieros cada mes." },
            { category: "Impuestos", name: "Declaración mensual de IVA", price: "USD 45 por declaración", amount: 45, note: "por declaración", duration: "Mensual", description: "Preparación y envío de la declaración de IVA y retenciones." },
            { category: "Impuestos", name: "Declaración anual de impuesto a la renta", price: "Desde USD 90", amount: 90, note: "desde", duration: "Anual", description: "Para personas naturales y sociedades, con revisión de gastos deducibles." },
            { category: "Asesoría", name: "Asesoría tributaria", price: "USD 60 por hora", amount: 60, note: "por hora", duration: "60 minutos", description: "Resolvemos dudas sobre impuestos, multas y planificación tributaria." },
            { category: "Empresas", name: "Constitución de compañía", price: "USD 350", amount: 350, note: "trámite completo", duration: "15 días hábiles", description: "Trámites completos para crear su compañía SAS, incluido el RUC." },
        ],
        locations: [],
        hours: "Lunes a viernes de 09:00 a 17:30, solo con reunión agendada por videollamada.",
        phone: "+593 4 000 0000",
        whatsapp: "+593 99 000 0002",
        email: "hola@estudiocontablehorizonte.com",
        payments: "Transferencia bancaria y tarjeta de crédito.",
        policies: [
            "Las reuniones son por videollamada; le enviamos el enlace al agendar.",
            "Si no puede asistir, reagende con al menos 2 horas de anticipación.",
            "La primera reunión de diagnóstico es sin costo y dura 30 minutos.",
        ],
        faqs: [
            { q: "¿Tienen oficina física?", a: "Atendemos solo en línea, por videollamada, a clientes de todo el Ecuador." },
            { q: "¿Qué necesito para la primera reunión?", a: "Su RUC y, si tiene, sus últimas declaraciones de impuestos." },
            { q: "¿Trabajan con personas naturales?", a: "Sí, con profesionales independientes y personas naturales con negocio." },
        ],
    },
];

export const demoSiteUrl = (business) => `${DEMO_SITE_HOST}/${DEMO_SITE_PREFIX}/${business.slug}/index.html`;
