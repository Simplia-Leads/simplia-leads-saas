/**
 * Trato de tú o de usted del Asistente de Ventas (2026-12-21).
 *
 * Cada negocio elige cómo le habla su asistente al cliente. Hasta hoy todo salía en «usted», así que
 * ese sigue siendo el valor por defecto: un negocio sin elegir no cambia de trato (`DEFAULT_ADDRESS_FORM`).
 *
 * UN SOLO CATÁLOGO, no tres listas. Los textos fijos del asistente viven en tres sitios —las ~65
 * plantillas que compila `onboarding-bre-api`, los textos del motor (`qualification-runtime-api`,
 * `_shared/lead-field-grouping.ts`, `_shared/contact-offer.ts`, `_shared/lopd-notice.ts`) y los nodos
 * de n8n— y ninguno de ellos guarda dos versiones: todos guardan la de «usted» y la pasan por
 * `applyAddressForm` cuando el negocio eligió «tú». Las dos versiones de cada frase están aquí, y solo
 * aquí (`ADDRESS_FORM_CATALOG`).
 *
 * Tres clases de entrada, todas en la misma lista:
 *  - PAR: la frase cambia («su cita» → «tu cita»).
 *  - NEUTRA (`usted === tu`): la frase lleva una marca de «usted» que NO es el cliente y no se toca
 *    («según su horario confirmado» es el horario de la sede; «Puede ser desde mañana» habla de la
 *    fecha). Una entrada neutra también protege: se reconoce antes que cualquier regla más corta.
 *  - PALABRA: el caso general («desea» → «deseas», «ayudarle» → «ayudarte»).
 *
 * Por qué una sustitución y no dos textos completos: los textos fijos se escriben con el nombre del
 * negocio, la agenda y los datos del lead interpolados; duplicarlos obligaba a editar cada plantilla dos
 * veces y la segunda copia se quedaría atrás en el primer cambio. La garantía de que la sustitución está
 * completa es la prueba: `tests/features/addressForm.test.mjs` recorre TODO el texto fijo del compilador,
 * del motor y de n8n en «tú» y falla si queda una marca de «usted» sin cubrir.
 *
 * Reconocimiento de plantillas: las huellas del matcher se extraen del texto ya compilado
 * (`_shared/bre-matcher.ts`), así que viajan en el mismo trato que la plantilla. Lo que NO se extrae son
 * las reglas de contenido del matcher (`puede elegir`, `cuál prefiere`...): esas aceptan los dos tratos,
 * o un negocio en «tú» dejaría de reconocer su propia plantilla y, con ella, de derivar leads.
 *
 * Copia exacta de `supabase/functions/_shared/address-form.ts` (paridad: tests/features/addressForm.test.mjs).
 * Puro, sin red ni base.
 */

export type AddressForm = "usted" | "tu";

/** Lo que ya tienen todos los negocios: nadie cambia de trato sin elegirlo. */
export const DEFAULT_ADDRESS_FORM: AddressForm = "usted";

export const ADDRESS_FORMS: readonly AddressForm[] = ["usted", "tu"];

export const normalizeAddressForm = (value: unknown): AddressForm =>
    String(value ?? "").trim().toLowerCase() === "tu" ? "tu" : DEFAULT_ADDRESS_FORM;

/** El trato que viaja en la instantánea publicada (`qualifying_tree_snapshot.config.addressForm`). */
export const addressFormOfConfig = (config: unknown): AddressForm =>
    normalizeAddressForm(config && typeof config === "object"
        ? (config as Record<string, unknown>).addressForm
        : undefined);

/**
 * La línea que el prompt compilado lleva para que n8n y el modelo sepan el trato. Es el único canal:
 * viaja con la versión publicada, así que las plantillas y el trato nunca se contradicen (un negocio
 * publicado no cambia de trato hasta que vuelve a publicar).
 */
export const ADDRESS_FORM_PROMPT_MARKER = "TRATO AL CLIENTE:";

export const ADDRESS_FORM_LABEL: Record<AddressForm, string> = { usted: "usted", tu: "tú" };

export const addressFormPromptLine = (form: AddressForm): string =>
    `${ADDRESS_FORM_PROMPT_MARKER} ${ADDRESS_FORM_LABEL[form]}. Háblale al cliente siempre de ${ADDRESS_FORM_LABEL[form]}`
    + `, en cada mensaje y en cada plantilla, sin mezclar los dos tratos.`;

/** El trato de un prompt ya compilado. Sin la línea (una versión vieja) es «usted», como siempre. */
export const addressFormFromPrompt = (prompt: unknown): AddressForm =>
    new RegExp(`${ADDRESS_FORM_PROMPT_MARKER}\\s*tú`, "i").test(String(prompt ?? "")) ? "tu" : DEFAULT_ADDRESS_FORM;

export interface AddressFormEntry {
    /** El texto tal como está escrito hoy en el compilador, el motor y n8n. */
    readonly usted: string;
    /** El mismo texto con trato de tú. Igual al de usted cuando la marca no es del cliente. */
    readonly tu: string;
}

const pair = (usted: string, tu: string): AddressFormEntry => ({ usted, tu });
/** La marca de «usted» no habla del cliente (la sede, la fecha, el horario): se protege, no se cambia. */
const neutral = (text: string): AddressFormEntry => ({ usted: text, tu: text });

/**
 * El catálogo. Se reconoce siempre la entrada más larga que calce en cada posición, así que una frase
 * entera gana a sus palabras sueltas y una entrada neutra gana a la regla general.
 */
export const ADDRESS_FORM_CATALOG: readonly AddressFormEntry[] = [
    // ---------------------------------------------------------------- neutras
    // «su» que no es del cliente, y verbos que hablan de la fecha, la hora o la sede.
    neutral("según su horario confirmado"),
    neutral("Puede ser desde mañana o un día posterior."),
    neutral("Puede ser desde mañana o un siguiente día hábil."),
    neutral("no está disponible porque no coincide con el intervalo configurado"),
    neutral("no está disponible para ese intervalo"),
    neutral("El día seleccionado no está disponible para reuniones comerciales."),
    neutral("Ese horario ya no se encuentra disponible"),
    neutral("No se realizará ningún cambio"),
    neutral("si el negocio permite atención sin cita previa"),
    pair("La hora que indicó", "La hora que indicaste"),
    pair("para que una persona revise su caso y continúe con usted",
        "para que una persona revise tu caso y continúe contigo"),
    pair("que una persona de nuestro equipo continúe con usted",
        "que una persona de nuestro equipo continúe contigo"),

    // --------------------------------------------------------- frases enteras
    pair("Le enviamos la información por correo. Si no la ve en su bandeja de entrada, revise Spam o Correo no deseado y márquela como «No es spam».",
        "Te enviamos la información por correo. Si no la ves en tu bandeja de entrada, revisa Spam o Correo no deseado y márcala como «No es spam»."),
    pair("Una persona de nuestro equipo se pondrá en contacto con usted muy pronto para asistirle directamente.",
        "Una persona de nuestro equipo se pondrá en contacto contigo muy pronto para asistirte directamente."),
    pair("Estimad@ [nombre], entendemos que está pasando una situación difícil.",
        "Estimad@ [nombre], entendemos que estás pasando una situación difícil."),
    pair("No se preocupe, entendemos que pudo ser una equivocación.",
        "No te preocupes, entendemos que pudo ser una equivocación."),
    pair("Si se encuentra en un país con varios husos horarios, incluya también el estado, provincia o región.",
        "Si estás en un país con varios husos horarios, incluye también el estado, provincia o región."),
    pair("Gracias por confirmar que se encuentra en", "Gracias por confirmar que estás en"),
    pair("¿En qué ciudad se encuentra?", "¿En qué ciudad estás?"),
    pair("desde donde se conectará", "desde donde te conectarás"),
    pair("¿desde qué ciudad y país se conectará?", "¿desde qué ciudad y país te conectarás?"),
    pair("Cuando guste, aquí estaré para seguir con usted.", "Cuando quieras, aquí estaré para seguir contigo."),
    pair("¡Hola de nuevo! Cuénteme, ¿en qué puedo ayudarle?", "¡Hola de nuevo! Cuéntame, ¿en qué puedo ayudarte?"),
    pair("No escriba nada más, solo el número.", "No escribas nada más, solo el número."),
    pair("Puede responder con el número o con sus propias palabras.",
        "Puedes responder con el número o con tus propias palabras."),
    pair("Puede escribirla con sus palabras o indicar el número.",
        "Puedes escribirla con tus palabras o indicar el número."),
    pair("¿Me lo puede contar con otras palabras?", "¿Me lo puedes contar con otras palabras?"),
    pair("Si está listo", "Si estás listo"),
    pair("primero debe cancelar la reunión actual", "primero tienes que cancelar la reunión actual"),

    // ------------------------------------------------- imperativos de «usted»
    pair("compártanos", "compártenos"),
    pair("compártala", "compártela"),
    pair("compártame", "compárteme"),
    pair("dígamelo", "dímelo"),
    pair("dígame", "dime"),
    pair("indíqueme", "indícame"),
    pair("cuénteme", "cuéntame"),
    pair("Disculpe", "Disculpa"),
    pair("Recuerde", "Recuerda"),
    pair("Responda", "Responde"),
    pair("Escriba", "Escribe"),
    pair("Elija", "Elige"),
    pair("Indique", "Indica"),
    pair("Incluya", "Incluye"),
    pair("Confirme", "Confirma"),
    pair("Suba", "Sube"),
    pair("Acérquese", "Acércate"),
    pair("Tenga", "Tengas"),

    // --------------------------------------------------- presente de «usted»
    pair("Desea", "Deseas"),
    pair("Puede", "Puedes"),
    pair("Podría", "Podrías"),
    pair("Tiene", "Tienes"),
    pair("Necesita", "Necesitas"),
    pair("Prefiere", "Prefieres"),
    pair("Quiere", "Quieres"),
    pair("Conoce", "Conoces"),
    pair("Acepta", "Aceptas"),
    pair("Está", "Estás"),

    // ------------------------------------------------------ enclíticos en -le
    pair("ayudarle", "ayudarte"),
    pair("haberle", "haberte"),
    pair("atenderle", "atenderte"),
    pair("mostrarle", "mostrarte"),
    pair("servirle", "servirte"),
    pair("asistirle", "asistirte"),
    pair("recibirle", "recibirte"),
    pair("explicarle", "explicarte"),
    pair("orientarle", "orientarte"),
    pair("guiarle", "guiarte"),
    pair("brindarle", "brindarte"),
    pair("saludarle", "saludarte"),
    pair("contactarle", "contactarte"),
    pair("hacerle", "hacerte"),
    pair("enviarle", "enviarte"),
    pair("escribirle", "escribirte"),
    pair("llamarle", "llamarte"),
    pair("responderle", "responderte"),
    pair("acompañarle", "acompañarte"),
    pair("coordinarle", "coordinarte"),

    // -------------------------------------------------- pronombres y posesivos
    pair("con usted", "contigo"),
    pair("para usted", "para ti"),
    pair("a usted", "a ti"),
    pair("usted", "tú"),
    pair("Le", "Te"),
    pair("Su", "Tu"),
    pair("Sus", "Tus"),
    pair("Suyo", "Tuyo"),
    pair("Suya", "Tuya"),
];

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Lo más largo primero: una frase entera, y una entrada neutra, ganan a cualquier palabra suelta. */
const byLengthDesc = (entries: readonly AddressFormEntry[]) =>
    [...entries].sort((a, b) => b.usted.length - a.usted.length);

const buildPattern = (entries: readonly AddressFormEntry[]) => new RegExp(
    `(?<![\\p{L}\\p{N}_])(?:${byLengthDesc(entries).map((entry) => escapeRegExp(entry.usted)).join("|")})(?![\\p{L}\\p{N}_])`,
    "giu",
);

const CATALOG_PATTERN = buildPattern(ADDRESS_FORM_CATALOG);

const TU_BY_USTED = new Map(ADDRESS_FORM_CATALOG.map((entry) => [entry.usted.toLowerCase(), entry.tu]));

/** El reemplazo hereda la mayúscula o minúscula inicial del texto que calzó, no la de la entrada. */
const matchCase = (source: string, replacement: string) => {
    const first = source.charAt(0);
    if (!first || !/\p{L}/u.test(first)) return replacement;
    return first === first.toUpperCase()
        ? replacement.charAt(0).toUpperCase() + replacement.slice(1)
        : replacement.charAt(0).toLowerCase() + replacement.slice(1);
};

/**
 * El texto fijo del asistente en el trato elegido. En «usted» devuelve el mismo texto: es lo que ya
 * está escrito en el compilador, el motor y n8n, así que no se toca nada.
 */
export const applyAddressForm = (text: unknown, form: AddressForm): string => {
    const value = String(text ?? "");
    if (form !== "tu" || !value) return value;
    return value.replace(CATALOG_PATTERN, (match) => {
        const replacement = TU_BY_USTED.get(match.toLowerCase());
        return replacement === undefined ? match : matchCase(match, replacement);
    });
};

/** Las dos versiones de un texto fijo, para una vista previa o un diff. */
export const addressFormVariants = (text: unknown): Record<AddressForm, string> => ({
    usted: String(text ?? ""),
    tu: applyAddressForm(text, "tu"),
});

/**
 * Marcas de «usted» que no pueden quedar en un texto ya pasado a «tú». Es la lista que recorre la
 * prueba del catálogo: si una plantilla nueva trae una forma de «usted» que el catálogo no cubre,
 * la prueba falla con esa palabra en la mano.
 */
export const USTED_MARKERS: readonly string[] = [
    "usted", "ustedes", "su", "sus", "suyo", "suya", "le", "les",
    "desea", "puede", "podría", "tiene", "necesita", "prefiere", "quiere", "conoce", "acepta", "está",
    "comparta", "compártanos", "compártala", "compártame", "responda", "escriba", "elija", "indique",
    "indíqueme", "incluya", "confirme", "suba", "dígame", "dígamelo", "guste", "cuénteme", "disculpe",
    "recuerde", "acérquese", "tenga", "debe", "encuentra", "pudiera", "pueda", "desee", "escoja",
    "envíe", "mande", "solicite", "revise", "continúe", "siga", "venga", "llame", "hable", "agende",
];

const MARKER_PATTERN = new RegExp(
    `(?<![\\p{L}\\p{N}_])(?:${[...USTED_MARKERS].sort((a, b) => b.length - a.length).map(escapeRegExp).join("|")})(?![\\p{L}\\p{N}_])`,
    "giu",
);

/** Un verbo pegado al pronombre de «usted»: «ayudarle», «atenderle». */
const ENCLITIC_PATTERN = /(?<![\p{L}\p{N}_])\p{L}{2,}(?:arle|erle|irle|árle|érle)(?![\p{L}\p{N}_])/giu;

/** Todo lo que el catálogo declara como ya correcto en «tú», incluidas las entradas neutras. */
const APPROVED_PATTERN = new RegExp(
    `(?<![\\p{L}\\p{N}_])(?:${[...new Set(ADDRESS_FORM_CATALOG.map((entry) => entry.tu))]
        .sort((a, b) => b.length - a.length).map(escapeRegExp).join("|")})(?![\\p{L}\\p{N}_])`,
    "giu",
);

/**
 * Lo que sigue hablando de «usted» en un texto que ya debería estar en «tú». Antes de buscar se tapa
 * todo lo que el catálogo declara como correcto en «tú»: una entrada neutra («según su horario
 * confirmado», el horario de la sede) y el lado «tú» de cualquier par («una persona revise tu caso y
 * continúe contigo» conserva «revise» y «continúe», que hablan de la persona, no del cliente).
 */
export const findUstedLeftovers = (text: unknown): string[] => {
    const masked = String(text ?? "").replace(APPROVED_PATTERN, (match) => "·".repeat(match.length));
    return [
        ...(masked.match(MARKER_PATTERN) ?? []),
        ...(masked.match(ENCLITIC_PATTERN) ?? []),
    ];
};

/**
 * El camino inverso: lo que ya habla de «tú» en un texto que debería estar en «usted». Solo mira el
 * lado «tú» de los PARES: una entrada neutra es válida en los dos tratos, así que no delata nada.
 */
const TU_MARK_PATTERN = new RegExp(
    `(?<![\\p{L}\\p{N}_])(?:${[...new Set(ADDRESS_FORM_CATALOG.filter((entry) => entry.usted !== entry.tu).map((entry) => entry.tu))]
        .sort((a, b) => b.length - a.length).map(escapeRegExp).join("|")})(?![\\p{L}\\p{N}_])`,
    "giu",
);

export const findTuMarks = (text: unknown): string[] => String(text ?? "").match(TU_MARK_PATTERN) ?? [];

/**
 * Las marcas del trato CONTRARIO al que eligió el negocio. Es lo que la app usa para avisar qué
 * plantillas editadas a mano quedaron en el otro trato: el compilador no las va a traducir.
 */
export const findOtherAddressFormMarks = (text: unknown, form: AddressForm): string[] =>
    form === "tu" ? findUstedLeftovers(text) : findTuMarks(text);

/**
 * El catálogo tal como lo copia el nodo de n8n `QUALIFICATION_DIRECT_REPLY`, que arma sus propios
 * textos fijos y no puede importar este archivo. Lo compara byte a byte
 * `tests/features/addressForm.test.mjs`: si el catálogo cambia y el nodo no, la prueba falla.
 */
export const addressFormN8nSnippet = (): string => [
    "const ADDRESS_FORM_CATALOG = " + JSON.stringify(ADDRESS_FORM_CATALOG.map((entry) => [entry.usted, entry.tu])) + ";",
    "const ADDRESS_FORM_MAP = new Map(ADDRESS_FORM_CATALOG.map((e) => [e[0].toLowerCase(), e[1]]));",
    "const ADDRESS_FORM_PATTERN = new RegExp('(?<![\\\\p{L}\\\\p{N}_])(?:' + ADDRESS_FORM_CATALOG"
        + ".map((e) => e[0]).sort((a, b) => b.length - a.length)"
        + ".map((e) => e.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&')).join('|') + ')(?![\\\\p{L}\\\\p{N}_])', 'giu');",
    "function addressForm(text) {",
    "  const value = String(text == null ? '' : text);",
    "  if (ADDRESS_FORM !== 'tu' || !value) return value;",
    "  return value.replace(ADDRESS_FORM_PATTERN, (match) => {",
    "    const replacement = ADDRESS_FORM_MAP.get(match.toLowerCase());",
    "    if (replacement === undefined) return match;",
    "    const first = match.charAt(0);",
    "    if (!first || !/\\p{L}/u.test(first)) return replacement;",
    "    return first === first.toUpperCase()",
    "      ? replacement.charAt(0).toUpperCase() + replacement.slice(1)",
    "      : replacement.charAt(0).toLowerCase() + replacement.slice(1);",
    "  });",
    "}",
].join("\n");
