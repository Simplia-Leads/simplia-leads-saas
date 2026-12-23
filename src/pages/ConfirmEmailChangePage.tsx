import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Loader2, MailWarning } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/lib/supabase';

/**
 * /confirmar-correo — página pública para confirmar el correo nuevo de una persona del equipo (2026-12-23).
 *
 * La abre el enlace que llega al correo nuevo cuando un administrador lo cambia en Ajustes → Equipo. Decisión del dueño
 * (2026-12-22): el correo no cambia hasta que la persona confirma aquí; mientras tanto entra con el actual. No confirma
 * sola al abrirse (los escáneres de enlaces de las empresas abren los enlaces de los correos): pide un clic. La función
 * es `member-email-change-confirm`. Doc: docs/operacion/PERFILES_DE_ASESOR_EN_LA_APP.md §1 ter.
 */

type Info = { maskedEmail: string; businessName: string };
type State =
    | { step: 'loading' }
    | { step: 'ready'; info: Info }
    | { step: 'saving'; info: Info }
    | { step: 'done'; maskedEmail: string }
    | { step: 'error'; message: string };

type Reply = { status: 'pending' | 'confirmed'; maskedEmail: string; businessName: string };

const call = async (token: string, action: 'info' | 'confirm'): Promise<Reply> => {
    const { data, error } = await supabase.functions.invoke('member-email-change-confirm', { body: { token, action } });
    const payload = (data ?? {}) as Record<string, unknown>;
    if (error || payload.ok !== true) {
        // Un 4xx llega como error; el mensaje legible viene en el cuerpo.
        let message = typeof payload.error === 'string' ? payload.error : '';
        if (!message && error && 'context' in error) {
            const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
            message = typeof body?.error === 'string' ? body.error : '';
        }
        throw new Error(message || 'No pudimos procesar el enlace. Intenta de nuevo en unos minutos.');
    }
    return {
        status: payload.status === 'confirmed' ? 'confirmed' : 'pending',
        maskedEmail: String(payload.maskedEmail ?? ''),
        businessName: String(payload.businessName ?? ''),
    };
};

const ConfirmEmailChangePage = () => {
    const [params] = useSearchParams();
    const token = params.get('token') ?? '';
    const [state, setState] = useState<State>({ step: 'loading' });

    useEffect(() => {
        if (!token) {
            setState({ step: 'error', message: 'El enlace está incompleto. Ábrelo de nuevo desde el correo.' });
            return;
        }
        let cancelled = false;
        call(token, 'info')
            .then((reply) => {
                if (cancelled) return;
                setState(reply.status === 'confirmed'
                    ? { step: 'done', maskedEmail: reply.maskedEmail }
                    : { step: 'ready', info: { maskedEmail: reply.maskedEmail, businessName: reply.businessName } });
            })
            .catch((error: unknown) => !cancelled && setState({ step: 'error', message: error instanceof Error ? error.message : String(error) }));
        return () => {
            cancelled = true;
        };
    }, [token]);

    const confirm = async (info: Info) => {
        setState({ step: 'saving', info });
        try {
            const reply = await call(token, 'confirm');
            setState({ step: 'done', maskedEmail: reply.maskedEmail || info.maskedEmail });
        } catch (error) {
            setState({ step: 'error', message: error instanceof Error ? error.message : String(error) });
        }
    };

    return (
        <main className="flex min-h-screen items-center justify-center bg-[#F5F5F8] px-4 py-10">
            <section className="w-full max-w-md space-y-5 rounded-2xl border border-[#DFDDED] bg-white p-6 text-center shadow-sm sm:p-8">
                {state.step === 'loading' && (
                    <p className="flex items-center justify-center gap-2 text-sm text-[#5F6F8C]"><Loader2 className="h-4 w-4 animate-spin" /> Cargando…</p>
                )}
                {(state.step === 'ready' || state.step === 'saving') && (
                    <>
                        <MailWarning className="mx-auto h-10 w-10 text-[#773AFB]" />
                        <h1 className="text-xl font-bold text-[#071D4F]">Confirma tu nuevo correo de acceso</h1>
                        <p className="text-sm text-[#5F6F8C]">
                            Un administrador de {state.info.businessName || 'tu negocio'} cambió el correo con el que entras a
                            SimpliaLeads por <strong>{state.info.maskedEmail}</strong>. Al confirmar, entrarás con ese correo y
                            tu contraseña de siempre.
                        </p>
                        <Button type="button" className="w-full" disabled={state.step === 'saving'} onClick={() => void confirm(state.info)}>
                            {state.step === 'saving' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Confirmar mi nuevo correo
                        </Button>
                        <p className="text-xs text-[#5F6F8C]">Si no esperabas este cambio, no confirmes: nada cambiará.</p>
                    </>
                )}
                {state.step === 'done' && (
                    <>
                        <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
                        <h1 className="text-xl font-bold text-[#071D4F]">Listo, tu correo cambió</h1>
                        <p className="text-sm text-[#5F6F8C]">
                            Desde ahora entras a SimpliaLeads con <strong>{state.maskedEmail}</strong> y tu contraseña de siempre.
                        </p>
                        <Button asChild className="w-full"><Link to="/login">Iniciar sesión</Link></Button>
                    </>
                )}
                {state.step === 'error' && (
                    <>
                        <MailWarning className="mx-auto h-10 w-10 text-[#5F6F8C]" />
                        <h1 className="text-xl font-bold text-[#071D4F]">No pudimos confirmar el correo</h1>
                        <p className="text-sm text-[#5F6F8C]">{state.message}</p>
                    </>
                )}
            </section>
        </main>
    );
};

export default ConfirmEmailChangePage;
