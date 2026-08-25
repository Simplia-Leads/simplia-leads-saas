/**
 * ESPEJO EXACTO de src/domain/products/assignableProducts.ts.
 *
 * Existe porque Deno no puede importar de `src/`. Cualquier cambio va en LOS DOS
 * archivos; la paridad de comportamiento la comprueba
 * tests/features/assignableProductsParity.test.mjs.
 *
 * La documentación completa del módulo está en el original.
 */

/**
 * Productos asignables: la lista de "cosas" a las que se puede adscribir un
 * asesor, y el emparejamiento de un lead con una de ellas.
 *
 * NO se almacena en ninguna parte. Se DERIVA en cada lectura de dos fuentes que
 * el negocio ya mantiene:
 *   - las fichas activas de `bre.catalog_items` (su nombre), y
 *   - los `capture_value` del árbol de preguntas filtro para `producto_interes`.
 *
 * Derivarla en vez de guardarla es lo que hace que "añadir un producto" no
 * requiera sincronizar nada: la ficha nueva aparece como producto asignable en
 * cuanto se guarda el catálogo, y desaparece en cuanto se borra. Una tabla
 * paralela habría que mantenerla al día desde tres sitios distintos, y el modo
 * de fallo sería un asesor adscrito a un producto que ya no existe.
 *
 * Cubre los cuatro escenarios de configuración sin ramas especiales:
 *   catálogo + árbol · solo catálogo · solo árbol · ninguno
 * En el último, la lista queda vacía y TODO lead cae en "Sin producto", que es
 * exactamente el comportamiento anterior a esta función.
 *
 * Espejo en supabase/functions/_shared/assignable-products.ts (Deno no puede
 * importar de src/). La paridad la cubre tests/features/assignableProductsParity.test.mjs.
 */

/**
 * Bucket virtual del lead sin producto reconocido.
 *
 * Es un sentinela, NO un valor de producto: nunca se guarda en
 * `organization_member_products` y nunca se compara contra el catálogo. Existe
 * para que la cola pueda mostrar una bandeja "Sin asignar" sin recurrir a
 * `null`, que se confunde con "no lo he cargado todavía".
 */
export const UNASSIGNED_PRODUCT_VALUE = "__sin_producto__";

/** Etiqueta visible del bucket anterior. La UI nunca muestra el sentinela. */
export const UNASSIGNED_PRODUCT_LABEL = "Sin producto";

/** Grupo al que van los productos que no declaran categoría. */
export const UNCATEGORIZED_LABEL = "Sin categoría";

export type AssignableProductSource = "catalog" | "qualifying";

export interface AssignableProduct {
    /** Valor canónico, con el texto tal y como lo escribió el negocio. */
    value: string;
    /** Categoría del catálogo, o `null` si viene solo del árbol. */
    category: string | null;
    /** De dónde salió. Un mismo producto puede venir de las dos fuentes. */
    sources: AssignableProductSource[];
}

export interface AssignableProductGroup {
    category: string | null;
    label: string;
    products: AssignableProduct[];
}

export interface DeriveAssignableProductsInput {
    catalogItems?: Array<{ name?: string | null; category?: string | null; isActive?: boolean | null }> | null;
    /** `capture_value` de las opciones que llenan `producto_interes`. */
    qualifyingCaptureValues?: Array<string | null | undefined> | null;
}

/**
 * Normalización para COMPARAR, nunca para mostrar.
 *
 * Es byte a byte la misma que `foldForMatch` dentro de `canonicalizeProducto`
 * (el canonicalizador que corre en n8n). Tienen que coincidir: si la app
 * empareja "Seguro de Vehículo" con "seguro de vehiculo" y el bot no, un lead
 * queda asignado a un producto que la cola no sabe filtrar, y al revés.
 */
export const foldProductValue = (value: unknown): string =>
    String(value ?? "")
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim();

const cleanText = (value: unknown): string => String(value ?? "").trim().replace(/\s+/g, " ");

/**
 * Une catálogo y árbol en una sola lista ordenada y sin duplicados.
 *
 * El catálogo va PRIMERO a propósito: cuando el mismo producto existe en las dos
 * fuentes, gana la grafía de la ficha del catálogo, que es la que el negocio ve
 * al editar y la que se ofrece como sugerencia al configurar el árbol. Así el
 * valor que se guarda coincide con el que el negocio reconoce.
 */
export const deriveAssignableProducts = (input: DeriveAssignableProductsInput): AssignableProduct[] => {
    const byFold = new Map<string, AssignableProduct>();

    const register = (rawValue: unknown, rawCategory: unknown, source: AssignableProductSource) => {
        const value = cleanText(rawValue);
        if (!value) return;
        const fold = foldProductValue(value);
        if (!fold) return;

        const category = cleanText(rawCategory) || null;
        const existing = byFold.get(fold);
        if (!existing) {
            byFold.set(fold, { value, category, sources: [source] });
            return;
        }
        // Ya estaba: no se pisa la grafía, solo se enriquece.
        if (!existing.sources.includes(source)) existing.sources.push(source);
        if (!existing.category && category) existing.category = category;
    };

    for (const item of input.catalogItems || []) {
        // `isActive` ausente cuenta como activo: las filas viejas del catálogo
        // no lo traían y no deben desaparecer de la lista por eso.
        if (item?.isActive === false) continue;
        register(item?.name, item?.category, "catalog");
    }
    for (const value of input.qualifyingCaptureValues || []) {
        register(value, null, "qualifying");
    }

    return [...byFold.values()].sort((a, b) => a.value.localeCompare(b.value, "es"));
};

/**
 * Agrupa por categoría para que marcar 60 fichas sea usable.
 *
 * Los productos sin categoría van a un grupo propio AL FINAL, no mezclados con
 * los demás: son los que vienen solo del árbol, y quedan visibles como un bloque
 * para que el negocio note que le falta categorizarlos.
 */
export const groupAssignableProductsByCategory = (products: AssignableProduct[]): AssignableProductGroup[] => {
    const groups = new Map<string, AssignableProductGroup>();

    for (const product of products) {
        const key = product.category ?? "";
        const group = groups.get(key);
        if (group) {
            group.products.push(product);
            continue;
        }
        groups.set(key, {
            category: product.category,
            label: product.category ?? UNCATEGORIZED_LABEL,
            products: [product],
        });
    }

    return [...groups.values()].sort((a, b) => {
        if (a.category === null) return 1;
        if (b.category === null) return -1;
        return a.label.localeCompare(b.label, "es");
    });
};

/**
 * A qué producto asignable corresponde el `producto` que el bot guardó.
 *
 * Devuelve el valor CANÓNICO (el de la lista), no lo que venía en el atributo:
 * el bot puede haber guardado "seguro de vehiculo todo riesgo" y la lista tener
 * "Seguro de Vehículo Todo Riesgo". Sin esta resolución, el filtro de la cola no
 * casaría con la adscripción del asesor.
 *
 * Devuelve `UNASSIGNED_PRODUCT_VALUE` cuando no hay valor o no encaja con nada:
 * un producto que el negocio ya borró del catálogo deja de ser asignable, y su
 * lead tiene que caer a la bandeja del admin en vez de quedar invisible.
 */
export const resolveProductBucket = (
    rawProduct: unknown,
    products: AssignableProduct[],
): string => {
    const fold = foldProductValue(rawProduct);
    if (!fold) return UNASSIGNED_PRODUCT_VALUE;
    const match = products.find((product) => foldProductValue(product.value) === fold);
    return match ? match.value : UNASSIGNED_PRODUCT_VALUE;
};

/** Etiqueta visible de un bucket, resolviendo el sentinela. */
export const productBucketLabel = (bucket: string): string =>
    bucket === UNASSIGNED_PRODUCT_VALUE ? UNASSIGNED_PRODUCT_LABEL : bucket;
