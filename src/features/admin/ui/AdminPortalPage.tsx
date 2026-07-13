import { Link, Navigate } from "react-router-dom";
import { FolderOpen, LogOut, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/context/useAuth";
import { PendingActivationsTab } from "./PendingActivationsTab";
import { PaymentsReviewTab } from "./PaymentsReviewTab";
import { SubscriptionsTab } from "./SubscriptionsTab";

export const AdminPortalPage = () => {
    const { role, user, signOut } = useAuth();

    if (role !== "platform_admin") {
        return <Navigate to="/" replace />;
    }

    return (
        <div className="min-h-screen bg-background">
            <header className="border-b bg-card">
                <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
                    <div className="flex items-center gap-3">
                        <div className="rounded-lg bg-primary/10 p-2">
                            <ShieldCheck className="h-6 w-6 text-primary" />
                        </div>
                        <div>
                            <h1 className="text-lg font-bold">Portal interno de Simplia</h1>
                            <p className="text-sm text-muted-foreground">Activaciones y suscripciones de todos los negocios</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        <span className="hidden text-sm text-muted-foreground sm:inline">{user?.email}</span>
                        <Button variant="outline" size="sm" asChild>
                            <Link to="/onboarding-bre">
                                <FolderOpen className="mr-2 h-4 w-4" />
                                Proyectos
                            </Link>
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => void signOut()}>
                            <LogOut className="mr-2 h-4 w-4" />
                            Salir
                        </Button>
                    </div>
                </div>
            </header>

            <main className="mx-auto max-w-6xl px-6 py-8">
                <Tabs defaultValue="payments">
                    <TabsList className="mb-6">
                        <TabsTrigger value="payments">Pagos</TabsTrigger>
                        <TabsTrigger value="activations">Activaciones pendientes</TabsTrigger>
                        <TabsTrigger value="subscriptions">Suscripciones</TabsTrigger>
                    </TabsList>
                    <TabsContent value="payments">
                        <PaymentsReviewTab />
                    </TabsContent>
                    <TabsContent value="activations">
                        <PendingActivationsTab />
                    </TabsContent>
                    <TabsContent value="subscriptions">
                        <SubscriptionsTab />
                    </TabsContent>
                </Tabs>
            </main>
        </div>
    );
};

export default AdminPortalPage;
