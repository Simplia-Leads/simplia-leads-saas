// Las consultas de PostgREST de un archivo, leídas con el parser de TypeScript y no con una expresión regular: una
// consulta escrita dentro de un comentario o de un texto no cuenta, y una armada en varias sentencias
// (`let query = supabase.from(…)…; query = query.in(…); await query.order(…).range(…)`) se lee como una sola.
// Las usa tests/features/postgrestReads.test.mjs para vigilar las reglas de
// src/infrastructure/supabase/readAllPages.ts (2026-12-28).
import ts from "typescript";

/** Lo que limita cuántas filas vuelven. */
const BOUND_METHODS = new Set(["range", "limit", "single", "maybeSingle"]);
const WRITE_METHODS = new Set(["insert", "update", "upsert", "delete"]);
const ITERATIONS = new Set([
    ts.SyntaxKind.ForStatement,
    ts.SyntaxKind.ForOfStatement,
    ts.SyntaxKind.ForInStatement,
    ts.SyntaxKind.WhileStatement,
    ts.SyntaxKind.DoStatement,
]);

/** El texto de un argumento: el valor si es un texto literal, si no, el código tal cual (sin `as X`, `!` ni paréntesis). */
const argumentText = (node, file) => {
    if (!node) return null;
    let inner = node;
    while (ts.isAsExpression(inner) || ts.isNonNullExpression(inner) || ts.isParenthesizedExpression(inner)) inner = inner.expression;
    return ts.isStringLiteralLike(inner) ? inner.text : inner.getText(file);
};

/** La cadena que termina en `call`, desde la raíz: `{ root, links: [{ name, args }] }`. */
const chainOf = (call) => {
    const links = [];
    let node = call;
    while (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
        links.unshift({ name: node.expression.name.text, args: node.arguments });
        node = node.expression.expression;
    }
    return { root: node, links };
};

/** Una llamada que no continúa en otra `.metodo(…)`: el final de la cadena. */
const isChainTop = (call) => {
    const parent = call.parent;
    return !(ts.isPropertyAccessExpression(parent) && parent.expression === call
        && ts.isCallExpression(parent.parent) && parent.parent.expression === parent);
};

const enclosingFunction = (node) => {
    for (let current = node.parent; current; current = current.parent) {
        if (ts.isFunctionLike(current) || ts.isSourceFile(current)) return current;
    }
    return null;
};

/** ¿Está dentro de un bucle de su misma función? (Un callback dentro del bucle es otra función.) */
const insideLoop = (node) => {
    for (let current = node.parent; current; current = current.parent) {
        if (ts.isFunctionLike(current) || ts.isSourceFile(current)) return false;
        if (ITERATIONS.has(current.kind)) return true;
    }
    return false;
};

/** El nombre al que se asigna el resultado de la cadena (`let query = …`, `query = …`), sin contar un `await`. */
const assignedName = (top) => {
    let node = top;
    while (node.parent && (ts.isAwaitExpression(node.parent) || ts.isParenthesizedExpression(node.parent))) node = node.parent;
    const parent = node.parent;
    if (ts.isVariableDeclaration(parent) && parent.initializer === node && ts.isIdentifier(parent.name)) return parent.name.text;
    if (ts.isBinaryExpression(parent) && parent.right === node && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken
        && ts.isIdentifier(parent.left)) return parent.left.text;
    return null;
};

/**
 * Las consultas del archivo, una por cadena que empieza en `.from(…)` o `.rpc(…)`:
 * `{ line, target, select, headOnly, write, bounded, orders, range, inLoop }`.
 * - `target`: el argumento de `.from`/`.rpc` tal como está escrito (`CW_DATA_PLANE.messages`, `lead_assignments`).
 * - `bounded`: algo limita las filas (`range`, `limit`, `single`, `maybeSingle` o `select(…, { head: true })`) en la
 *   cadena o en una continuación sobre la misma variable dentro de la misma función.
 * - `orders`: las columnas de cada `.order(…)`, en el orden en que se aplican.
 * - `range` e `inLoop` se informan por cada `.range(…)`: una consulta con dos `.range` (una por rama) da dos entradas.
 */
export const postgrestQueries = (source, fileName = "index.ts") => {
    const kind = fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, kind);
    const chains = [];
    const visit = (node) => {
        if (ts.isCallExpression(node) && isChainTop(node)) {
            const { root, links } = chainOf(node);
            if (links.length > 0) chains.push({ top: node, root, links });
        }
        ts.forEachChild(node, visit);
    };
    visit(file);

    const line = (node) => file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
    const describe = ({ top, root, links }) => {
        const names = links.map((link) => link.name);
        const start = names.findIndex((name) => name === "from" || name === "rpc");
        const select = links.find((link) => link.name === "select");
        // `select(cols, { head: true })` o `rpc(fn, args, { head: true })`: solo el conteo, sin filas.
        const options = names[start] === "rpc" ? links[start].args[2] : select?.args[1];
        const headOnly = Boolean(options && ts.isObjectLiteralExpression(options) && options.properties.some((property) =>
            ts.isPropertyAssignment(property) && property.name.getText(file) === "head"
            && property.initializer.kind === ts.SyntaxKind.TrueKeyword));
        return {
            top,
            scope: enclosingFunction(top),
            assignedTo: assignedName(top),
            rootName: start === -1 && ts.isIdentifier(root) ? root.text : null,
            target: start === -1 ? null : argumentText(links[start].args[0], file),
            source: start === -1 ? null : names[start],
            select: Boolean(select),
            headOnly,
            write: names.some((name) => WRITE_METHODS.has(name)),
            bounded: headOnly || names.some((name) => BOUND_METHODS.has(name)),
            orders: links.filter((link) => link.name === "order").map((link) => argumentText(link.args[0], file)),
            range: names.includes("range"),
            inLoop: insideLoop(top),
            line: line(top),
        };
    };
    const described = chains.map(describe);

    // Una continuación (`query.order(…).range(…)`) pertenece a la última cadena base asignada a esa variable antes,
    // en la misma función.
    const bases = described.filter((chain) => chain.target !== null);
    const baseOf = (continuation) => bases
        .filter((base) => base.assignedTo === continuation.rootName && base.scope === continuation.scope
            && base.top.getStart(file) < continuation.top.getStart(file))
        .at(-1) ?? null;

    const queries = [];
    for (const base of bases) {
        const continuations = described.filter((chain) => chain.rootName !== null && baseOf(chain) === base);
        const bounded = base.bounded || continuations.some((chain) => chain.bounded);
        const common = {
            target: base.target,
            source: base.source,
            select: base.select,
            headOnly: base.headOnly,
            write: base.write || continuations.some((chain) => chain.write),
            bounded,
        };
        const ranged = [base, ...continuations].filter((chain) => chain.range);
        if (ranged.length === 0) {
            queries.push({ ...common, line: base.line, orders: base.orders, range: false, inLoop: base.inLoop });
            continue;
        }
        for (const chain of ranged) {
            const orders = chain === base ? base.orders : [...base.orders, ...chain.orders];
            queries.push({ ...common, line: chain.line, orders, range: true, inLoop: chain.inLoop });
        }
    }
    return queries;
};

/**
 * Las funciones SQL que devuelven filas (`returns setof …` o `returns table (…)`), según la última migración que define
 * cada una: `sqlByFile` es `[[nombre, sql], …]` en el orden en que se aplican. PostgREST corta también esas filas en
 * 1000, así que una lectura por `.rpc` de una de ellas cuenta como lectura de una tabla.
 */
export const setReturningFunctions = (sqlByFile) => {
    const returnsSet = new Map();
    const definition = /create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?"?([a-z0-9_]+)"?\s*\(([\s\S]*?)\)\s*returns\s+(setof\b|table\s*\(|[a-z0-9_.\[\]"]+)/gi;
    for (const [, sql] of sqlByFile) {
        for (const match of sql.matchAll(definition)) {
            const shape = match[3].toLowerCase();
            returnsSet.set(match[1].toLowerCase(), shape.startsWith("setof") || shape.startsWith("table"));
        }
    }
    return new Set([...returnsSet].filter(([, isSet]) => isSet).map(([name]) => name));
};
