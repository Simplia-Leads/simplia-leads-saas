// Diff superficial (un nivel) entre previous_value/new_value de
// organization_action_log — ambos son resúmenes planos armados a propósito
// por cada acción (nunca el body completo de la request, ver
// docs/admin/AUDITORIA_ACCIONES_NEGOCIO.md), así que un diff de un solo nivel
// alcanza para mostrarlos en el portal.
export interface ActionDiffEntry {
    key: string;
    previous: unknown;
    next: unknown;
    changed: boolean;
}

type PlainRecord = Record<string, unknown>;

const isPlainRecord = (value: unknown): value is PlainRecord =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

export const buildActionDiff = (previous: unknown, next: unknown): ActionDiffEntry[] => {
    const prevRecord = isPlainRecord(previous) ? previous : {};
    const nextRecord = isPlainRecord(next) ? next : {};
    const keys = Array.from(new Set([...Object.keys(prevRecord), ...Object.keys(nextRecord)])).sort();
    return keys.map((key) => {
        const previousValue = prevRecord[key];
        const nextValue = nextRecord[key];
        return {
            key,
            previous: previousValue,
            next: nextValue,
            changed: JSON.stringify(previousValue) !== JSON.stringify(nextValue),
        };
    });
};
