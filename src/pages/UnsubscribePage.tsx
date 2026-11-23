import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, Loader2, MailX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/lib/supabase';

/**
 * /baja — página pública para darse de baja de las Campañas por correo de un
 * negocio. La abre el enlace del pie de cada correo (o la redirección del GET de
 * la Edge Function `campaign-email-unsubscribe`). No da de baja sola al abrirse:
 * los escáneres de enlaces de las empresas abren los enlaces de los correos, así
 * que pide confirmar con un botón. El botón «Anular suscripción» de Gmail no pasa
 * por aquí: le hace POST directo a la función (RFC 8058).
 *
 * Quien llega no es un usuario de SimpliaLeads: es un lead del negocio. Por eso
 * la página habla del negocio, no de SimpliaLeads. Doc: docs/campaigns/CAMPANAS_POR_CORREO.md §7.
 */

type Info = { businessName: string; email: string; alreadyUnsubscribed: boolean };
type State =
    | { step: 'loading' }
    | { step: 'ready'; info: Info }
    | { step: 'saving'; info: Info }
    | { step: 'done'; info: Info }
    | { step: 'test' }
    | { step: 'error'; message: string };

const call = async (token: string, action: 'info' | 'confirm'): Promise<Info> => {
    const { data, error } = await supabase.functions.invoke('campaign-email-unsubscribe', { body: { token, action } });
    const payload = (data ?? {}) as Record<string, unknown>;
    if (error || payload.ok !== true) {
        // Un 4xx llega como error; el mensaje legible viene en el cuerpo.
        let message = typeof payload.error === 'string' ? payload.error : '';
        if (!message && error && 'context' in error) {
            const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
            message = typeof body?.error === 'string' ? body.error : '';
        }
        throw new Error(message || 'No se pudo procesar la baja. Intenta de nuevo en unos minutos.');
    }
    return {
        businessName: String(payload.businessName ?? ''),
        email: String(payload.email ?? ''),
        alreadyUnsubscribed: payload.alreadyUnsubscribed === true,
    };
};

const UnsubscribePage = () => {
    const [params] = useSearchParams();
    const token = params.get('t') ?? '';
    const isTest = params.get('prueba') === '1';
    const [state, setState] = useState<State>(() => (isTest ? { step: 'test' } : { step: 'loading' }));

    useEffect(() => {
        if (isTest) return;
        if (!token) {
            setState({ step: 'error', message: 'El enlace de baja está incompleto. Ábrelo de nuevo desde el correo.' });
            return;
        }
        let cancelled = false;
        call(token, 'info')
            .then((info) => !cancelled && setState(info.alreadyUnsubscribed ? { step: 'done', info } : { step: 'ready', info }))
            .catch((error: unknown) => !cancelled && setState({ step: 'error', message: error instanceof Error ? error.message : String(error) }));
        return () => {
            cancelled = true;
        };
    }, [token, isTest]);

    const confirm = async (info: Info) => {
        setState({ step: 'saving', info });
        try {
            setState({ step: 'done', info: await call(token, 'confirm') });
        } catch (error) {
            setState({ step: 'error', message: error instanceof Error ? error.message : String(error) });
        }
    };

    const business = (info: Info) => info.businessName || 'este negocio';

    return (
        <main className="flex min-h-screen items-center justify-center bg-[#F4F4F5] px-4 py-10">
            <section className="w-full max-w-md space-y-5 rounded-2xl border border-[#E5E7EB] bg-white p-6 text-center shadow-sm sm:p-8">
                {state.step === 'loading' && (
                    <p className="flex items-center justify-center gap-2 text-sm text-[#4B5563]"><Loader2 className="h-4 w-4 animate-spin" /> Cargando…</p>
                )}
                {state.step === 'test' && (
                    <>
                        <MailX className="mx-auto h-10 w-10 text-[#6B7280]" />
                        <h1 className="text-xl font-bold text-[#111827]">Este es un correo de prueba</h1>
                        <p className="text-sm text-[#4B5563]">En los correos reales de la campaña, este enlace da de baja a quien lo recibe.</p>
                    </>
                )}
                {(state.step === 'ready' || state.step === 'saving') && (
                    <>
                        <MailX className="mx-auto h-10 w-10 text-[#6B7280]" />
                        <h1 className="text-xl font-bold text-[#111827]">¿Dejar de recibir correos de {business(state.info)}?</h1>
                        <p className="text-sm text-[#4B5563]">
                            {state.info.email ? `Dejaremos de enviar campañas a ${state.info.email}.` : 'Dejaremos de enviarte campañas por correo.'}
                            {' '}Si tienes una cita o un trámite en curso, igual podrán escribirte sobre eso.
                        </p>
                        <Button type="button" className="w-full" disabled={state.step === 'saving'} onClick={() => void confirm(state.info)}>
                            {state.step === 'saving' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Sí, darme de baja
                        </Button>
                    </>
                )}
                {state.step === 'done' && (
                    <>
                        <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
                        <h1 className="text-xl font-bold text-[#111827]">Listo, te diste de baja</h1>
                        <p className="text-sm text-[#4B5563]">
                            Ya no recibirás campañas por correo de {business(state.info)}. Si fue un error, escríbele directamente al negocio.
                        </p>
                    </>
                )}
                {state.step === 'error' && (
                    <>
                        <MailX className="mx-auto h-10 w-10 text-[#6B7280]" />
                        <h1 className="text-xl font-bold text-[#111827]">No pudimos procesar la baja</h1>
                        <p className="text-sm text-[#4B5563]">{state.message}</p>
                    </>
                )}
                <p className="text-[11px] text-[#9CA3AF]">Enviado con SimpliaLeads en nombre del negocio.</p>
            </section>
        </main>
    );
};

export default UnsubscribePage;
