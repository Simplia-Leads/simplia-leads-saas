import { Link, useNavigate } from "react-router-dom";
import { AlertCircle, CalendarClock, LogOut, Sparkles } from "lucide-react";
import { useAuth } from "@/context/useAuth";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { BrandPattern, BrandWordmark } from "@/shared/ui/brand";

export const AppShell = ({ children, projectName }: { children: React.ReactNode; projectName?: string }) => {
    const { signOut, role, accessState } = useAuth();
    const navigate = useNavigate();
    const onboardingExpired = accessState?.status === "onboarding" && !accessState.accessAllowed;
    const activationPaused = accessState?.status === "activation_pending";
    return (
        <div className="min-h-screen bg-background">
            <header className="sticky top-0 z-30 animate-fade-in border-b border-border bg-white/95 shadow-sm backdrop-blur">
                <div className="mx-auto flex w-full max-w-[1800px] items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-10">
                    <div className="flex min-w-0 items-center gap-3">
                        <BrandWordmark compact className="hidden sm:inline-flex" />
                        <div className="rounded-xl bg-primary/10 p-2 text-primary shadow-card transition-shadow duration-300 hover:shadow-card-hover"><Sparkles className="h-5 w-5" /></div>
                        <div className="min-w-0">
                            <p className="font-display font-semibold text-[#071D4F]">Configuración inicial</p>
                            <p className="truncate text-sm text-muted-foreground">{projectName || "Contexto base del negocio"}</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                                // Navegar ANTES de signOut() a propósito: si se
                                // espera a que termine, el ProtectedRoute de esta
                                // misma página sigue montado el tiempo suficiente
                                // para ver user=null primero y disparar su propio
                                // <Navigate to="/login" state={{from: location}}/>
                                // -- con la URL de ESTE onboarding -- que puede
                                // ganarle al navigate("/login") explícito de abajo.
                                // Si eso pasa, quien inicie sesión después en la
                                // misma pestaña (p. ej. un admin) hereda ese
                                // "from" ajeno y termina aterrizando en el
                                // onboarding de otro negocio en vez de en /admin.
                                // Navegar primero desmonta este árbol antes de que
                                // exista ese "from" que heredar.
                                navigate("/login", { replace: true });
                                void signOut();
                            }}
                            aria-label="Cerrar sesión"
                        >
                            <LogOut className="h-4 w-4" />
                        </Button>
                    </div>
                </div>
            </header>
            {role !== "platform_admin" && (accessState?.status === "onboarding" || activationPaused) && (
                <div className={`border-b px-4 py-3 text-sm ${onboardingExpired ? "border-red-200 bg-red-50 text-red-900" : activationPaused ? "border-blue-200 bg-blue-50 text-blue-950" : "border-amber-200 bg-amber-50 text-amber-950"}`}>
                    <div className="mx-auto flex w-full max-w-[1800px] items-center gap-2 sm:px-2 lg:px-6">
                        <CalendarClock className="h-4 w-4 shrink-0" />
                        {activationPaused ? (
                            <span><strong>Tu parte está completa.</strong> El reloj está pausado mientras Simplia conecta la bandeja de conversaciones y completa la sincronización inicial.</span>
                        ) : onboardingExpired ? (
                            <span><strong>El plazo de onboarding venció.</strong> Tu información quedó bloqueada; contacta a Simplia para una reactivación administrativa.</span>
                        ) : (
                            <span>
                                Completa el onboarding antes de <strong>{accessState?.onboardingDueAt ? new Intl.DateTimeFormat("es-EC", { dateStyle: "medium", timeStyle: "short" }).format(new Date(accessState.onboardingDueAt)) : "la fecha indicada"}</strong>.
                                Te recordaremos cuando resten 72 y 24 horas.
                            </span>
                        )}
                    </div>
                </div>
            )}
            <main className="relative mx-auto w-full max-w-[1800px] overflow-hidden px-4 py-8 sm:px-6 lg:px-10">
                <BrandPattern variant="dots" className="right-4 top-4 -z-0 opacity-20" />
                <div className="relative z-10">
                {onboardingExpired ? (
                    <div className="mx-auto max-w-xl py-16">
                        <Alert variant="destructive">
                            <AlertCircle className="h-4 w-4" />
                            <AlertTitle>Onboarding bloqueado</AlertTitle>
                            <AlertDescription>
                                No se crearán más datos hasta que Simplia reactive esta prueba. Puedes entrar al Centro de Ayuda para solicitar soporte.
                            </AlertDescription>
                        </Alert>
                        <Button asChild className="mt-4 w-full"><Link to="/ayuda">Ir al Centro de Ayuda</Link></Button>
                    </div>
                ) : children}
                </div>
            </main>
        </div>
    );
};
