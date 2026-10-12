import { readFileSync, writeFileSync } from "node:fs";

const expression = `={{ Boolean($('Variables').first().json.has_catalog && (
    /[?¿]/.test(String($('Message & Date').first().json.message || '')) ||
    /\\b(precio|costo|cu[aá]nto|cubre|incluye|requisitos?|condiciones?|cat[aá]logo|productos?|servicios?|informaci[oó]n|detalles?|tienen|venden|ofrecen)\\b/i
        .test(String($('Message & Date').first().json.message || ''))
)) }}`;

for (const objective of ["citas", "reuniones"]) {
    const path = `n8n/workflows/${objective}.json`;
    const workflow = JSON.parse(readFileSync(path, "utf8"));
    const gate = workflow.nodes.find((node) => node.name === "RAG_GATE");
    if (!gate) throw new Error(`Missing RAG_GATE in ${objective}`);
    gate.parameters.conditions.conditions[0].leftValue = expression;
    writeFileSync(path, `${JSON.stringify(workflow, null, 2)}\n`);
}
