import type { ReactNode } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';

/**
 * Módulos dentro de una sección de Ajustes (2026-12-28): en vez de apilar tarjetas hacia abajo, cada tema es una
 * pestaña y se ve uno a la vez. Solo dibuja; qué módulos hay, cuál abre y quién los ve lo decide cada sección
 * (`src/features/settings/model/settingsModules.ts`). El módulo elegido vive en `?modulo=` (`useModuleParam`).
 */
export interface SectionModuleItem {
    id: string;
    label: string;
    /** Un número junto al nombre, por ejemplo las invitaciones pendientes. Cero o nada no se muestra. */
    badge?: number | null;
}

export const SectionModules = ({ eyebrow, title, ariaLabel, description, modules, value, onValueChange, children }: {
    eyebrow?: string;
    /** Sin título, solo se pintan los módulos: para una página que ya tiene su `PageHeader` (Facturación, Equipo). */
    title?: string;
    /** El nombre de la sección para los lectores de pantalla («Módulos de …»); si falta, el título. */
    ariaLabel?: string;
    description?: ReactNode;
    modules: readonly SectionModuleItem[];
    value: string;
    onValueChange: (next: string) => void;
    children: ReactNode;
}) => (
    <Tabs value={value} onValueChange={onValueChange} className="space-y-5">
        <header className="space-y-3">
            {title ? (
                <div>
                    {eyebrow ? (
                        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#773AFB]">{eyebrow}</p>
                    ) : null}
                    <h2 className="font-display text-2xl font-bold text-[#071D4F]">{title}</h2>
                    {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
                </div>
            ) : null}
            <TabsList
                aria-label={`Módulos de ${ariaLabel ?? title ?? 'la sección'}`}
                className="h-auto w-full flex-wrap justify-start gap-1 sm:w-auto"
            >
                {modules.map((module) => (
                    <TabsTrigger
                        key={module.id}
                        value={module.id}
                        className="min-h-11 gap-2 whitespace-normal text-left leading-tight sm:min-h-9"
                    >
                        {module.label}
                        {module.badge ? (
                            <span
                                className="inline-flex min-w-5 items-center justify-center rounded-full bg-[#773AFB] px-1.5 text-[11px] font-bold leading-5 text-white"
                                aria-label={`${module.badge} pendientes`}
                            >
                                {module.badge}
                            </span>
                        ) : null}
                    </TabsTrigger>
                ))}
            </TabsList>
        </header>
        {children}
    </Tabs>
);

/**
 * El contenido de un módulo. Siempre montado (`forceMount`) y solo oculto: cambiar de módulo no borra lo que se
 * escribió sin guardar, no repite consultas, y lo que confirma un regreso de PayPhone sigue corriendo aunque se vea
 * otro módulo.
 */
export const SectionModuleContent = ({ value, className, children }: {
    value: string;
    className?: string;
    children: ReactNode;
}) => (
    <TabsContent
        value={value}
        forceMount
        className={cn('mt-0 space-y-6 data-[state=inactive]:hidden', className)}
    >
        {children}
    </TabsContent>
);
