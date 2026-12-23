import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/useAuth';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Lock, Mail, MailCheck } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/shared/ui/forms/PasswordInput';
import { PublicAccessHeader, PublicAccessPage, publicCardClass, publicInputClass, publicPrimaryButtonClass } from '@/shared/ui/public-access/PublicAccessShell';
import { PASSWORD_HINT, PASSWORD_MIN_LENGTH, validatePassword } from '@/domain/auth/passwordPolicy';
import { AUTH_LINK_PROBLEM_COPY, classifyAuthLinkError, readAuthLinkError, type AuthLinkProblem } from '@/domain/auth/authLinkError';

const ResetPassword = () => {
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [sessionReady, setSessionReady] = useState(false);
    const { updatePassword, resetPassword } = useAuth();
    const navigate = useNavigate();

    // Esta misma pantalla sirve para dos cosas distintas: restablecer una
    // contrasena olvidada y ESTRENAR la de un invitado.
    //
    // NO se puede detectar leyendo `type=invite` del hash: el cliente de
    // Supabase se crea al importar su modulo, o sea ANTES de que React monte, y
    // `detectSessionInUrl` ya ha consumido y limpiado el hash para cuando este
    // componente renderiza. Se detecta por los metadatos que nosotros mismos
    // ponemos al invitar (`invited_organization_id`), que viajan en la sesion.
    const [isInvite, setIsInvite] = useState(false);

    // Qué pasó con el enlace cuando no abrió sesión (vencido, inválido o sin enlace). Antes no existía: con un enlace
    // vencido la página se quedaba para siempre en «Validando enlace...» (Metrovalores, 2026-12-23).
    const [linkProblem, setLinkProblem] = useState<AuthLinkProblem | null>(null);
    const [newLinkEmail, setNewLinkEmail] = useState('');
    const [newLinkSending, setNewLinkSending] = useState(false);
    const [newLinkSent, setNewLinkSent] = useState(false);
    const [newLinkError, setNewLinkError] = useState('');

    useEffect(() => {
        let cancelled = false;
        // Supabase canjea el enlace por una sesión al crear el cliente (detectSessionInUrl). `initialize()` devuelve
        // la MISMA promesa de ese canje, con el error si el enlace venció o no sirve (`otp_expired`, etc.).
        const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
            if (session && (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN')) {
                setLinkProblem(null);
                setSessionReady(true);
            }
            if (session?.user?.user_metadata?.invited_organization_id) setIsInvite(true);
        });
        void (async () => {
            const { error: linkError } = await supabase.auth.initialize();
            const { data: { session } } = await supabase.auth.getSession();
            if (cancelled) return;
            const parsed = readAuthLinkError(linkError);
            // Con error en la URL nunca se muestra el formulario, aunque la pestaña tenga otra sesión: se le
            // cambiaría la contraseña a quien estuviera conectado, no a quien abrió el enlace.
            if (parsed || !session) {
                setLinkProblem(classifyAuthLinkError(parsed));
                setSessionReady(false);
                // El error queda en la URL (#error=...); se limpia para que una recarga no lo repita.
                if (parsed) window.history.replaceState(window.history.state, '', window.location.pathname);
                return;
            }
            setSessionReady(true);
            if (session.user?.user_metadata?.invited_organization_id) setIsInvite(true);
        })();
        return () => {
            cancelled = true;
            subscription.unsubscribe();
        };
    }, []);

    // Un enlace nuevo por la misma vía que «¿Olvidaste tu contraseña?». Sirve también a quien fue invitado y nunca
    // entró: Supabase confirma su correo al abrir el enlace, y la página lo reconoce como invitado por sus metadatos.
    const handleNewLink = async (e: React.FormEvent) => {
        e.preventDefault();
        setNewLinkError('');
        setNewLinkSending(true);
        try {
            const { error: sendError } = await resetPassword(newLinkEmail.trim());
            if (sendError) throw sendError;
            setNewLinkSent(true);
        } catch (err: unknown) {
            console.error('New auth link error:', err);
            setNewLinkError('No se pudo enviar el enlace. Espera un minuto e inténtalo de nuevo.');
        } finally {
            setNewLinkSending(false);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

        const invalid = validatePassword(password, confirmPassword);
        if (invalid) {
            setError(invalid);
            return;
        }

        setLoading(true);
        try {
            const { error: updateError } = await updatePassword(password);
            if (updateError) throw updateError;
            navigate('/', { replace: true });
        } catch (err: unknown) {
            console.error('Update password error:', err);
            // Se muestra el motivo REAL. La version anterior decia siempre "el
            // enlace pudo haber expirado", y eso mando a buscar un problema de
            // enlaces cuando lo que fallaba era la longitud de la contrasena.
            const motivo = err instanceof Error ? err.message : '';
            setError(motivo
                ? `No se pudo guardar la contraseña: ${motivo}`
                : isInvite
                    ? 'No se pudo crear la contraseña. Pide al administrador que te invite de nuevo.'
                    : 'No se pudo actualizar la contraseña. El enlace pudo haber expirado.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <PublicAccessPage header={<PublicAccessHeader eyebrow="Acceso seguro" />}>
                {linkProblem ? (
                <div className={`w-full max-w-md border p-8 sm:p-10 ${publicCardClass}`}>
                    {newLinkSent ? (
                        <div className="text-center">
                            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
                                <MailCheck className="h-8 w-8 text-primary" />
                            </div>
                            <h1 className="mt-6 font-display text-2xl font-bold text-foreground">Revisa tu correo</h1>
                            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                                Si <span className="font-semibold text-foreground">{newLinkEmail.trim()}</span> tiene una cuenta,
                                te enviamos un enlace nuevo. Ábrelo apenas llegue: vence al poco tiempo y sirve una sola vez.
                            </p>
                            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                                Si no aparece en unos minutos, revisa la carpeta de correo no deseado.
                            </p>
                        </div>
                    ) : (
                        <>
                            <h1 className="font-display text-2xl font-bold text-foreground">{AUTH_LINK_PROBLEM_COPY[linkProblem].title}</h1>
                            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{AUTH_LINK_PROBLEM_COPY[linkProblem].body}</p>

                            {newLinkError && (
                                <div className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-700" role="alert">
                                    {newLinkError}
                                </div>
                            )}

                            <form onSubmit={handleNewLink} className="mt-6 space-y-5">
                                <div className="space-y-2">
                                    <Label htmlFor="newLinkEmail" className="text-foreground">Tu correo</Label>
                                    <div className="relative">
                                        <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                        <Input
                                            id="newLinkEmail"
                                            type="email"
                                            placeholder="tu@negocio.com"
                                            autoCapitalize="none"
                                            autoCorrect="off"
                                            disabled={newLinkSending}
                                            value={newLinkEmail}
                                            onChange={(e) => setNewLinkEmail(e.target.value)}
                                            className={`${publicInputClass} pl-10`}
                                            required
                                        />
                                    </div>
                                </div>
                                <Button className={`w-full text-base ${publicPrimaryButtonClass}`} type="submit" disabled={newLinkSending}>
                                    {newLinkSending ? 'Enviando...' : 'Enviarme un enlace nuevo'}
                                </Button>
                            </form>

                            <p className="mt-5 text-xs leading-relaxed text-muted-foreground">
                                ¿Te invitaron a un equipo? También puedes pedirle a quien te invitó que use «Reenviar invitación» en Ajustes → Equipo.
                            </p>
                        </>
                    )}
                </div>
                ) : (
                <div className={`w-full max-w-md border p-8 sm:p-10 ${publicCardClass}`}>
                    <h1 className="font-display text-2xl font-bold text-foreground">
                        {isInvite ? 'Crea tu contraseña' : 'Nueva contraseña'}
                    </h1>
                    <p className="mt-2 text-sm text-muted-foreground">
                        {isInvite
                            ? 'Ya casi estás. Define la contraseña con la que entrarás a SimpliaLeads.'
                            : 'Elige una nueva contraseña para tu cuenta.'}
                    </p>

                    {error && (
                        <div className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-700" role="alert">
                            {error}
                        </div>
                    )}

                    <form onSubmit={handleSubmit} className="mt-6 space-y-5">
                        <div className="space-y-2">
                            <Label htmlFor="password" className="text-foreground">{isInvite ? 'Contraseña' : 'Nueva contraseña'}</Label>
                            <div className="relative">
                                <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                <PasswordInput
                                    id="password"
                                    placeholder={PASSWORD_HINT}
                                    disabled={loading || !sessionReady}
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    className={`${publicInputClass} pl-10`}
                                    required
                                    minLength={PASSWORD_MIN_LENGTH}
                                />
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="confirmPassword" className="text-foreground">Confirmar contraseña</Label>
                            <div className="relative">
                                <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                <PasswordInput
                                    id="confirmPassword"
                                    placeholder="Repite la contraseña"
                                    disabled={loading || !sessionReady}
                                    value={confirmPassword}
                                    onChange={(e) => setConfirmPassword(e.target.value)}
                                    className={`${publicInputClass} pl-10`}
                                    required
                                    minLength={PASSWORD_MIN_LENGTH}
                                />
                            </div>
                        </div>
                        <Button className={`w-full text-base ${publicPrimaryButtonClass}`} type="submit" disabled={loading || !sessionReady}>
                            {!sessionReady
                                ? 'Validando enlace...'
                                : loading
                                    ? 'Guardando...'
                                    : isInvite ? 'Crear contraseña y entrar' : 'Guardar nueva contraseña'}
                        </Button>
                    </form>
                </div>
                )}
        </PublicAccessPage>
    );
};

export default ResetPassword;
