import { ShieldCheck } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { META_PERMISSION_PACKAGES, META_UNNEEDED_SCOPES } from "@/domain/meta/metaPermissions";

/**
 * Qué permisos necesita el token de Meta, en los tres paquetes del manual: 1, 3 y 6.
 *
 * Se pinta desde `src/domain/meta/metaPermissions.ts`, que es el espejo del validador del servidor.
 * Antes la lista estaba escrita a mano aquí y en cada guía, y ninguna coincidía con lo que el
 * servidor exige de verdad: el negocio seguía la guía y el guardado le fallaba sin saber por qué.
 */
export const MetaPermissionsInfo = () => (
    <Popover>
        <PopoverTrigger asChild>
            <button
                type="button"
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
                <ShieldCheck className="h-3.5 w-3.5" />
                Ver qué permisos usa
            </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="max-h-[70vh] w-[24rem] overflow-y-auto text-sm">
            <div className="space-y-3">
                <div>
                    <p className="font-medium">Permisos del token</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                        Depende de hasta dónde quieras llegar. Se marcan al generar el token del usuario del
                        sistema, en Meta Business Suite → Configuración del negocio → Usuarios del sistema.
                    </p>
                </div>

                {META_PERMISSION_PACKAGES.map((entry, index) => (
                    <div key={entry.key} className="rounded-md border bg-muted/20 p-2">
                        <p className="text-xs font-medium">
                            {index + 1}. {entry.title}
                            <span className="ml-1 font-normal text-muted-foreground">
                                ({entry.scopes.length} {entry.scopes.length === 1 ? "permiso" : "permisos"})
                            </span>
                        </p>
                        <ul className="mt-1 space-y-0.5">
                            {entry.scopes.map((scope) => (
                                <li key={scope}>
                                    <code className="text-[11px]">{scope}</code>
                                </li>
                            ))}
                            {entry.recommended.map((scope) => (
                                <li key={scope} className="text-muted-foreground">
                                    <code className="text-[11px]">{scope}</code> — recomendado, no obligatorio
                                </li>
                            ))}
                        </ul>
                        <p className="mt-1.5 text-[11px] text-muted-foreground">
                            Activos que hay que asignarle: {entry.assets.join(", ")}.
                        </p>
                    </div>
                ))}

                <div className="rounded-md bg-muted/50 p-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">No hace falta marcar</span>{" "}
                    {META_UNNEEDED_SCOPES.map((scope) => <code key={scope} className="mr-1 text-[11px]">{scope}</code>)}
                    — no los usamos para nada.
                </div>

                <p className="text-xs text-muted-foreground">
                    Usa un token de usuario del sistema con caducidad <strong>Nunca</strong>. Un token que vence
                    deja de avisarle a Meta sin que nadie lo note.
                </p>
            </div>
        </PopoverContent>
    </Popover>
);
