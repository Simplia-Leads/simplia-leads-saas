// Durante la migración al Vault, la columna de configuración sigue siendo la
// fuente operativa. Un secreto antiguo no debe reemplazar un token recién guardado.
export const resolveMetaToken = (columnValue: unknown, vaultValue: unknown): {
    token: string;
    needsVaultSync: boolean;
} => {
    const column = String(columnValue ?? "").trim();
    const vault = String(vaultValue ?? "").trim();
    if (column) return { token: column, needsVaultSync: column !== vault };
    return { token: vault, needsVaultSync: false };
};
