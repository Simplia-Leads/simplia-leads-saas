/**
 * Las reglas de los flujos que arma un generador (scripts/n8n/generated-workflow.mjs), probadas con el de campañas
 * de seguimiento, que hasta el 2026-12-27 escribía el flujo entero sin mirar lo vivo: sus 16 nodos nacían con ids
 * al azar y pruebas nunca quedaba igual a producción.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
    behavior,
    hasChanges,
    matchingVersion,
    planChanges,
    stableNodeId,
    stickies,
    verifyWritten,
    versionedHistory,
} from "../../scripts/n8n/generated-workflow.mjs";
import {
    VERSIONED_FILE,
    buildWorkflow,
    desiredFrom,
    stableNodeId as campaignNodeId,
} from "../../scripts/n8n_followup_campaigns_workflow.mjs";
import { VERSIONED_FILE as SUPPORT_FILE, stableNodeId as supportNodeId } from "../../scripts/n8n_technical_support_workflow.mjs";

const STICKY = "n8n-nodes-base.stickyNote";
const versioned = () => JSON.parse(readFileSync(VERSIONED_FILE, "utf8"));
const node = (workflow, name) => workflow.nodes.find((item) => item.name === name);

test("la identidad sale de lo versionado y las notas vivas no se tocan", () => {
    const reference = versioned();
    // Lo vivo: el mismo flujo con otros ids (como el de pruebas) y una nota que el generador no conoce.
    const live = {
        ...reference,
        nodes: reference.nodes.map((item) => (item.type === STICKY
            ? { ...item, parameters: { ...item.parameters, content: "nota del equipo" } }
            : { ...item, id: `vivo-${item.name}` })),
    };
    const desired = desiredFrom(live, reference);
    for (const item of reference.nodes.filter((entry) => entry.type !== STICKY)) {
        assert.equal(node(desired, item.name).id, item.id, `${item.name}: el id de lo versionado`);
    }
    assert.equal(stickies(desired), stickies(live), "la nota viva queda tal cual, aunque el generador traiga otra");
    assert.equal(behavior(desired), behavior(buildWorkflow()), "el comportamiento es el del generador");

    const plan = planChanges(live, desired);
    assert.equal(plan.identityChanged.length, reference.nodes.filter((entry) => entry.type !== STICKY).length);
    assert.deepEqual([plan.added, plan.removed], [[], []]);
    assert.ok(hasChanges(plan), "un cambio de identidad también se escribe");
});

test("sin nada que cambiar, el generador dice «al día»", () => {
    const reference = versioned();
    const once = desiredFrom(reference, reference);
    const again = desiredFrom(once, reference);
    assert.equal(hasChanges(planChanges(once, again)), false);
});

test("un nodo nuevo nace con el id de su nombre, distinto por flujo y el mismo en cada entorno", () => {
    const reference = versioned();
    const name = reference.nodes.find((entry) => entry.type !== STICKY).name;
    const withoutIt = { ...reference, nodes: reference.nodes.filter((entry) => entry.name !== name) };
    const desired = desiredFrom(withoutIt, withoutIt);
    assert.equal(node(desired, name).id, campaignNodeId(name));
    assert.equal(campaignNodeId(name), stableNodeId(VERSIONED_FILE, name));
    assert.notEqual(campaignNodeId(name), supportNodeId(name), "el mismo nombre en otro flujo no choca");
    assert.equal(supportNodeId(name), stableNodeId(SUPPORT_FILE, name));
});

test("solo se reconoce una versión que estuvo versionada, sin cambios a mano", () => {
    const current = versioned();
    const older = structuredClone(current);
    const target = older.nodes.find((entry) => entry.type !== STICKY);
    target.parameters = { ...target.parameters, antes: true };
    const history = versionedHistory("x.json", (args) => {
        if (args[0] === "log") return "nueva 2026-12-27\nvieja 2026-12-13\n";
        return JSON.stringify(args[1].startsWith("nueva") ? current : older);
    });
    assert.equal(matchingVersion(older, history)?.commit, "vieja");
    const touched = structuredClone(older);
    touched.nodes.find((entry) => entry.name === target.name).parameters.aMano = true;
    assert.equal(matchingVersion(touched, history), null);
});

test("lo escrito se relee: comportamiento, notas y active", () => {
    const before = versioned();
    const expected = desiredFrom(before, before);
    assert.doesNotThrow(() => verifyWritten(structuredClone(expected), expected, before));
    const otherNote = structuredClone(expected);
    otherNote.nodes.find((entry) => entry.type === STICKY).parameters.content = "otra";
    assert.throws(() => verifyWritten(otherNote, expected, before), /sticky note/);
    assert.throws(() => verifyWritten({ ...expected, active: !before.active }, expected, before), /active/);
    const otherBehavior = structuredClone(expected);
    otherBehavior.nodes.find((entry) => entry.type !== STICKY).parameters.cambiado = true;
    assert.throws(() => verifyWritten(otherBehavior, expected, before), /no quedó igual/);
});

test("el generador de campañas ya no escribe el flujo entero sin mirar lo vivo", () => {
    const source = readFileSync("scripts/n8n_followup_campaigns_workflow.mjs", "utf8");
    assert.match(source, /verifyWritten\(await put\(desired\), desired, live\)/);
    assert.match(source, /if \(!hasChanges\(plan\)\)/);
    assert.doesNotMatch(source, /body: JSON\.stringify\(workflow\)/, "el PUT del flujo armado sin lo vivo");
});
