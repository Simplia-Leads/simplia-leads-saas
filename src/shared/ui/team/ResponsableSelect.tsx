import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';

export interface ResponsableOption {
    /** user_id del miembro. */
    value: string;
    /** «Operador 1 · Lukas · lukas@negocio.com» (`memberOptionLabel`). */
    label: string;
}

interface ResponsableSelectProps {
    options: ResponsableOption[];
    value: string | null;
    onChange: (userId: string) => void;
    placeholder?: string;
    emptyLabel?: string;
    disabled?: boolean;
    invalid?: boolean;
    className?: string;
    ariaLabel?: string;
}

/**
 * Desplegable de responsable/asesor: solo personas que existen en el equipo, con su grupo, nombre y correo. Las
 * opciones ya vienen ordenadas (administradores primero) por `orderResponsableCandidates`; aquí solo se pintan.
 */
export const ResponsableSelect = ({
    options,
    value,
    onChange,
    placeholder = 'Elige a una persona del equipo',
    emptyLabel = 'Este negocio no tiene miembros',
    disabled = false,
    invalid = false,
    className,
    ariaLabel = 'Responsable',
}: ResponsableSelectProps) => (
    <Select value={value ?? ''} onValueChange={onChange} disabled={disabled || options.length === 0}>
        <SelectTrigger
            className={cn('bg-background', invalid ? 'border-amber-400' : '', className)}
            aria-label={ariaLabel}
        >
            <SelectValue placeholder={options.length === 0 ? emptyLabel : placeholder} />
        </SelectTrigger>
        <SelectContent className="max-w-[28rem]">
            {options.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                    {option.label}
                </SelectItem>
            ))}
        </SelectContent>
    </Select>
);
