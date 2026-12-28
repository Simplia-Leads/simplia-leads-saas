// Lo que importa un archivo de TypeScript, leído con el parser de TypeScript y no con una expresión regular: un import
// escrito dentro de un comentario, de un JSDoc o de un texto no cuenta, y `import ("x")` con espacio sí. Lo usan la
// regla de capas (scripts/lib/architecture.mjs, que cuenta también los tipos) y el plan de publicación
// (scripts/lib/publish-plan.mjs, que solo cuenta lo que existe al correr). La regla de capas usaba una expresión
// regular hasta que Codex mostró las dos fallas en el PR #163 (2026-12-27).
import ts from "typescript";

/**
 * Los imports de un archivo, en el orden en que aparecen: `{ specifier, typeOnly }`. `typeOnly` marca lo que se borra
 * al compilar: `import type`, `export type … from` e `import("x")` en posición de tipo. Un `import { type A }` no es
 * `typeOnly`: con verbatimModuleSyntax queda como import vacío. Un `import(variable)` no se puede resolver y no cuenta.
 */
export const moduleImports = (source, fileName = "index.ts") => {
    const kind = fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, false, kind);
    const found = [];
    const add = (literal, typeOnly) => {
        if (literal && ts.isStringLiteralLike(literal)) found.push({ specifier: literal.text, typeOnly });
    };
    const visit = (node) => {
        if (ts.isImportDeclaration(node)) {
            add(node.moduleSpecifier, Boolean(node.importClause?.isTypeOnly));
        } else if (ts.isExportDeclaration(node)) {
            add(node.moduleSpecifier, node.isTypeOnly);
        } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
            add(node.moduleReference.expression, node.isTypeOnly);
        } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
            add(node.arguments[0], false);
        } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
            add(node.argument.literal, true);
        }
        ts.forEachChild(node, visit);
    };
    visit(file);
    return found;
};
