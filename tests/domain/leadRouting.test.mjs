/**
 * La escalera del reparto por asesor, escrita como la decidió el dueño el 2026-11-30.
 *
 * `selectAdvisor` es el espejo puro de `public.assign_lead_to_advisor` (migración 20261130110000).
 * Cada caso de aquí es una frase de la decisión; si uno cambia, cambió la regla de negocio, y la
 * función SQL tiene que cambiar igual (docs/operacion/REPARTO_DE_LEADS_POR_PRODUCTO.md).
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    selectAdvisor,
    planOpenLeadProduct,
    routingPoolFor,
    routingPeersOf,
    leadShareExample,
    isAdvisorWeight,
    weightLabel,
} = jiti("../../src/domain/assignment/leadRouting.ts");
const { isOnWeeklyShift, windowCoversMinute, WEEK_DAYS } = jiti("../../src/domain/assignment/weeklyShift.ts");

const test = (name, fn) => {
    try {
        fn();
        console.log(`ok - ${name}`);
    } catch (error) {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    }
};

const TZ = "America/Bogota";
// Lunes 2026-11-30, 10:00 en Bogotá (UTC-5).
const MONDAY_10AM = new Date("2026-11-30T15:00:00Z");

const NEVER = Object.fromEntries(WEEK_DAYS.map((day) => [day, { enabled: false, start: "09:00", end: "18:00" }]));
const OFFICE = Object.fromEntries(WEEK_DAYS.map((day) => [day, { enabled: true, start: "09:00", end: "18:00" }]));

const advisor = (userId, overrides = {}) => ({
    userId,
    weight: 1,
    available: true,
    products: [],
    schedule: null,
    openLeads: 0,
    ...overrides,
});

const VEH = "Seguro de Vehículo Todo Riesgo";
const SALUD = "Plan de Salud Prepagada";

// El equipo real de Test 3: dos especialistas y dos generalistas.
const test3 = () => [
    advisor("veh", { products: [VEH], openLeads: 1 }),
    advisor("sal", { products: [SALUD], openLeads: 1 }),
    advisor("ga"),
    advisor("gb"),
];

test("producto cubierto: va solo a quien lo cubre (productos exclusivos)", () => {
    const decision = selectAdvisor(test3(), VEH, TZ, MONDAY_10AM);
    assert.equal(decision.userId, "veh");
    assert.equal(decision.pool, "product");
    assert.equal(decision.offShift, false);
});

test("sin producto (negocio sin preguntas filtro): va a un generalista, nunca a un especialista", () => {
    const decision = selectAdvisor(test3(), null, TZ, MONDAY_10AM);
    assert.equal(decision.pool, "generalist");
    assert.ok(["ga", "gb"].includes(decision.userId));
});

test("producto que nadie cubre: también va a los generalistas", () => {
    const decision = selectAdvisor(test3(), "Seguro Educativo", TZ, MONDAY_10AM);
    assert.equal(decision.pool, "generalist");
    assert.ok(["ga", "gb"].includes(decision.userId));
});

test("sin generalistas disponibles: va a cualquiera, para que nadie se quede sin dueño", () => {
    const team = test3().map((member) => (member.products.length ? member : { ...member, available: false }));
    const decision = selectAdvisor(team, null, TZ, MONDAY_10AM);
    assert.equal(decision.pool, "all");
    assert.ok(["veh", "sal"].includes(decision.userId));
});

test("un ausente no recibe nada, ni como último recurso", () => {
    const team = test3().map((member) => (member.userId === "veh" ? { ...member, available: false } : member));
    const decision = selectAdvisor(team, VEH, TZ, MONDAY_10AM);
    // El único que cubre vehículo está ausente: el producto queda sin cubrir y cae a generalistas.
    assert.equal(decision.pool, "generalist");
    assert.notEqual(decision.userId, "veh");
});

test("todos ausentes: nadie (la fila queda en «Sin asignar» y el correo va al negocio)", () => {
    const team = test3().map((member) => ({ ...member, available: false }));
    assert.deepEqual(selectAdvisor(team, VEH, TZ, MONDAY_10AM), { userId: null, pool: null, offShift: null });
});

test("el producto gana al turno: el especialista fuera de turno igual recibe su producto", () => {
    const team = test3().map((member) => (member.userId === "veh" ? { ...member, schedule: NEVER } : member));
    const decision = selectAdvisor(team, VEH, TZ, MONDAY_10AM);
    assert.equal(decision.userId, "veh");
    assert.equal(decision.pool, "product");
    assert.equal(decision.offShift, true, "queda registrado que se le asignó fuera de turno");
});

test("dentro del grupo se prefiere a quien está en turno, aunque tenga más carga", () => {
    const team = [
        advisor("ga", { schedule: NEVER, openLeads: 0 }),
        advisor("gb", { schedule: OFFICE, openLeads: 7 }),
    ];
    const decision = selectAdvisor(team, null, TZ, MONDAY_10AM);
    assert.equal(decision.userId, "gb");
    assert.equal(decision.offShift, false);
});

test("nadie en turno (domingo 23:00): se reparte igual entre el grupo", () => {
    const team = [advisor("ga", { schedule: OFFICE }), advisor("gb", { schedule: OFFICE, openLeads: 3 })];
    const sundayNight = new Date("2026-12-07T04:00:00Z"); // domingo 6-dic 23:00 en Bogotá
    const decision = selectAdvisor(team, null, TZ, sundayNight);
    assert.equal(decision.userId, "ga", "gana el de menor carga");
    assert.equal(decision.offShift, true);
});

test("peso: «el doble» recibe el doble a lo largo de 30 leads", () => {
    const team = [advisor("ga", { weight: 2 }), advisor("gb", { weight: 1 })];
    const received = { ga: 0, gb: 0 };
    for (let lead = 0; lead < 30; lead += 1) {
        const decision = selectAdvisor(team, null, TZ, MONDAY_10AM);
        received[decision.userId] += 1;
        team.find((member) => member.userId === decision.userId).openLeads += 1;
    }
    assert.deepEqual(received, { ga: 20, gb: 10 });
});

test("peso: «la mitad» recibe la mitad", () => {
    const team = [advisor("ga", { weight: 0.5 }), advisor("gb", { weight: 1 })];
    const received = { ga: 0, gb: 0 };
    for (let lead = 0; lead < 30; lead += 1) {
        const decision = selectAdvisor(team, null, TZ, MONDAY_10AM);
        received[decision.userId] += 1;
        team.find((member) => member.userId === decision.userId).openLeads += 1;
    }
    assert.deepEqual(received, { ga: 10, gb: 20 });
});

test("routingPoolFor compara el producto exacto, como la base", () => {
    assert.equal(routingPoolFor(test3(), VEH).kind, "product");
    assert.equal(routingPoolFor(test3(), "  ").kind, "generalist", "vacío = sin producto");
});

test("routingPeersOf: los generalistas compiten entre sí; un especialista con quien comparte producto", () => {
    const team = [...test3(), advisor("veh2", { products: [VEH] })];
    assert.deepEqual(routingPeersOf(team[2], team).map((m) => m.userId), ["ga", "gb"]);
    assert.deepEqual(routingPeersOf(team[0], team).map((m) => m.userId), ["veh", "veh2"]);
});

test("ejemplo del peso: «de cada 5 leads → Lukas 2 · Paolo 1 · Ana 2»", () => {
    const share = leadShareExample([
        { userId: "lukas", weight: 2 },
        { userId: "paolo", weight: 1 },
        { userId: "ana", weight: 2 },
    ]);
    assert.deepEqual(share, [
        { userId: "lukas", leads: 2 },
        { userId: "paolo", leads: 1 },
        { userId: "ana", leads: 2 },
    ]);
});

test("ejemplo del peso: siempre suma el total, aunque no divida exacto", () => {
    for (const weights of [[1, 1, 1], [3, 1], [0.5, 1, 2, 3], [1]]) {
        const share = leadShareExample(weights.map((weight, i) => ({ userId: `a${i}`, weight })), 5);
        assert.equal(share.reduce((acc, item) => acc + item.leads, 0), 5, `pesos ${weights}`);
    }
    assert.deepEqual(leadShareExample([], 5), []);
});

test("solo se aceptan los cuatro pesos de la base", () => {
    for (const value of [0.5, 1, 2, 3]) assert.ok(isAdvisorWeight(value));
    for (const value of [0, 1.5, 4, "2", null]) assert.ok(!isAdvisorWeight(value));
    assert.equal(weightLabel(2), "El doble");
});

test("turno: sin horario = siempre en turno; el rango que cruza medianoche cubre la madrugada", () => {
    assert.equal(isOnWeeklyShift(null, TZ, MONDAY_10AM), true);
    assert.equal(windowCoversMinute({ enabled: true, start: "22:00", end: "06:00" }, 3 * 60), true);
    assert.equal(windowCoversMinute({ enabled: true, start: "22:00", end: "06:00" }, 12 * 60), false);
    assert.equal(windowCoversMinute({ enabled: true, start: "09:00:00", end: "18:00:00" }, 10 * 60), true,
        "Postgres devuelve `time` con segundos");
    assert.equal(windowCoversMinute({ enabled: true, start: "", end: "" }, 10 * 60), false,
        "habilitado sin horas = fuera de turno, igual que advisor_on_shift_at");
});

test("sin producto y todos con producto: reparto entre todos los disponibles (decisión 2026-12-20)", () => {
    const team = [advisor("veh", { products: [VEH], openLeads: 2 }), advisor("sal", { products: [SALUD], openLeads: 0 })];
    const decision = selectAdvisor(team, null, TZ, MONDAY_10AM);
    assert.equal(decision.pool, "all");
    assert.equal(decision.userId, "sal", "el menos cargado de todos");
});

test("con producto que nadie cubre y solo hay especialistas de otro producto: a todos los disponibles", () => {
    const team = [advisor("veh", { products: [VEH] }), advisor("sal", { products: [SALUD] })];
    assert.equal(selectAdvisor(team, "Seguro Educativo", TZ, MONDAY_10AM).pool, "all");
});

test("lead abierto con otro producto: pasa al asesor del producto nuevo", () => {
    const team = [advisor("veh", { products: [VEH], openLeads: 1 }), advisor("sal", { products: [SALUD], openLeads: 0 })];
    const decision = planOpenLeadProduct({ userId: "veh", product: VEH }, SALUD, team, TZ, MONDAY_10AM);
    assert.deepEqual(
        { kind: decision.kind, from: decision.fromUserId, to: decision.toUserId, pool: decision.pool },
        { kind: "move", from: "veh", to: "sal", pool: "product" },
    );
});

test("lead abierto: sin producto en la llamada, o el mismo (aunque cambie mayúsculas), nadie lo pierde", () => {
    const team = test3();
    assert.deepEqual(planOpenLeadProduct({ userId: "veh", product: VEH }, null, team, TZ, MONDAY_10AM), { kind: "keep" });
    assert.deepEqual(planOpenLeadProduct({ userId: "veh", product: VEH }, VEH.toUpperCase(), team, TZ, MONDAY_10AM), { kind: "keep" });
});

test("lead abierto con otro producto que el mismo asesor cubre: se queda y solo cambia el producto", () => {
    const team = [advisor("multi", { products: [VEH, SALUD], openLeads: 1 }), advisor("sal", { products: [SALUD], openLeads: 5 })];
    const decision = planOpenLeadProduct({ userId: "multi", product: VEH }, SALUD, team, TZ, MONDAY_10AM);
    assert.equal(decision.kind, "replace_product");
    assert.equal(decision.userId, "multi", "su carga no cuenta este lead: (0+1) contra (5+1)");
});

test("lead abierto: la carga del asesor actual se cuenta sin ese lead", () => {
    // Con el lead dentro, a=3 y b=3; sin él, a=2 gana. Si no se descontara, ganaría el desempate.
    const team = [advisor("a", { products: [VEH, SALUD], openLeads: 3 }), advisor("b", { products: [SALUD], openLeads: 2 })];
    const decision = planOpenLeadProduct({ userId: "a", product: VEH }, SALUD, team, TZ, MONDAY_10AM);
    assert.equal(decision.kind, "replace_product");
});
