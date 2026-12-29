import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import {
    LayoutDashboard,
    Filter,
    Zap,
    ListTodo,
    BarChart3,
    TrendingUp,
    FileText,
    Search,
    Database,
    Activity,
    RefreshCw,
    Gauge
} from 'lucide-react';
import { useDashboardContext } from '@/context/useDashboardContext';
import { DateRangePicker } from '@/shared/ui/dashboard/DateRangePicker';
import { ChannelSelector } from '@/shared/ui/dashboard/ChannelSelector';
import { TagConfigDialog } from '@/features/dashboard/components/TagConfigDialog';
import { TabExportMenu } from '@/features/dashboard/components/TabExportMenu';
import type { ReportTabId } from '@/domain/report/reportCatalog';
import { startOfMonth, endOfMonth } from 'date-fns';
import { DateRange } from 'react-day-picker';
import { useAuth } from '@/context/useAuth';
import { getVisibleTabs, getDefaultTab, type TabId } from '@/domain/auth/permissions';
import { PageHeader, StatusBadge } from '@/shared/ui/brand';

const ExecutiveOverview = lazy(() => import('@/features/dashboard/ExecutiveOverview'));
const FunnelLayer = lazy(() => import('@/features/dashboard/FunnelLayer'));
const OperationalEfficiency = lazy(() => import('@/features/dashboard/OperationalEfficiency'));
const LeadActionQueue = lazy(() => import('@/features/followup/LeadActionQueue'));
const PerformanceLayer = lazy(() => import('@/features/dashboard/PerformanceLayer'));
const TrendLayer = lazy(() => import('@/features/dashboard/TrendLayer'));
const LeadScoringLayer = lazy(() => import('@/features/scoring/LeadScoringLayer'));
const ReportingLayer = lazy(() => import('@/features/reporting/ReportingLayer'));
const ChatwootPage = lazy(() => import('@/features/conversations/ConversationsPage'));

const DASHBOARD_TABS: Array<{ id: TabId; label: string; description: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: 'Estrategia', description: 'Panorama ejecutivo de resultados, oportunidades y avance comercial.', icon: LayoutDashboard },
    { id: 'funnel', label: 'Embudo', description: 'Conversión entre etapas y puntos donde se están perdiendo oportunidades.', icon: Filter },
    { id: 'operational', label: 'Operación', description: 'Velocidad de respuesta, carga de trabajo, SLA y eficiencia del equipo.', icon: Zap },
    { id: 'followup', label: 'Seguimiento', description: 'Cola priorizada de leads que requieren una acción comercial.', icon: ListTodo },
    { id: 'performance', label: 'Rendimiento Humano', description: 'Resultados por responsable, canal y desempeño de la gestión manual.', icon: BarChart3 },
    { id: 'trends', label: 'Tendencias', description: 'Evolución histórica de demanda, conversión y tiempos de respuesta.', icon: TrendingUp },
    { id: 'scoring', label: 'Calidad', description: 'Distribución del potencial comercial y señales de riesgo en los leads.', icon: Gauge },
    { id: 'chats', label: 'Conversaciones', description: 'Revisa el contexto completo y continúa conversaciones desde un solo lugar.', icon: Search },
    { id: 'reporting', label: 'Reportes', description: 'Exporta resultados y programa entregas para tu operación.', icon: FileText },
];

const TabFallback = () => (
    <div className="flex min-h-[360px] items-center justify-center rounded-2xl border bg-card text-sm text-muted-foreground shadow-card">
        Cargando modulo...
    </div>
);

const DashboardLayout = () => {
    const { role, isAdminViewingAs } = useAuth();
    const location = useLocation();
    const [activeTab, setActiveTab] = useState<TabId>(() => {
        const requested = new URLSearchParams(window.location.search).get('tab') as TabId | null;
        return requested && getVisibleTabs(role).includes(requested) ? requested : getDefaultTab(role);
    });
    const {
        dataSource,
        globalFilters,
        setGlobalFilters,
        tagSettings,
        updateTagSettings,
        labels,
        inboxes,
        refetch,
        lastLiveFetchAt,
        liveError
    } = useDashboardContext();

    useEffect(() => {
        if (!globalFilters.startDate) {
            setGlobalFilters({
                startDate: startOfMonth(new Date()),
                endDate: endOfMonth(new Date()),
                selectedInboxes: []
            });
        }
    }, [globalFilters.startDate, setGlobalFilters]);

    // `location.key` cambia en CADA navegación del router (incluso al repetir el mismo
    // enlace), y NO cambia cuando el usuario hace clic en una pestaña, porque ese
    // camino escribe la URL con `window.history.replaceState` (ver `onValueChange`)
    // sin pasar por el router. Esa asimetría es justo la que hace falta: un enlace
    // como /?tab=chats&conversation=<id> disparado desde dentro del dashboard sí
    // cambia de pestaña, y un clic manual nunca "rebota" a la pestaña de la URL.
    // Antes el efecto solo dependía de [activeTab, role], así que esos enlaces
    // actualizaban la URL y no hacían nada visible: parecían botones muertos.
    useEffect(() => {
        const visibleTabs = getVisibleTabs(role);
        const requested = new URLSearchParams(window.location.search).get('tab') as TabId | null;
        if (requested && visibleTabs.includes(requested) && requested !== activeTab) {
            setActiveTab(requested);
            return;
        }
        if (role && !visibleTabs.includes(activeTab)) {
            setActiveTab(getDefaultTab(role));
        }
    }, [activeTab, role, location.key, location.search]);

    const handleDateRangeChange = (range: DateRange | undefined) => {
        setGlobalFilters(prev => ({ ...prev, startDate: range?.from, endDate: range?.to }));
    };

    const handleInboxesChange = (ids: number[]) => {
        setGlobalFilters(prev => ({ ...prev, selectedInboxes: ids }));
    };
    const activeMeta = DASHBOARD_TABS.find((tab) => tab.id === activeTab) ?? DASHBOARD_TABS[0];

    const renderTabExport = (tabId: ReportTabId) => (
        <div className="flex justify-end">
            <TabExportMenu tabId={tabId} compact />
        </div>
    );

    const renderLazyTab = (children: ReactNode) => (
        <Suspense fallback={<TabFallback />}>
            {children}
        </Suspense>
    );

    const statusBadge = () => {
        if (dataSource === 'HYBRID') {
            return (
                <StatusBadge
                    tone="success"
                    className="hidden md:inline-flex"
                    title={lastLiveFetchAt ? `Última actualización: ${lastLiveFetchAt.toLocaleTimeString()}` : undefined}
                >
                    <Activity className="w-3 h-3 mr-2 animate-pulse" />
                    Datos en vivo + historial
                </StatusBadge>
            );
        }

        if (dataSource === 'API_ONLY') {
            return (
                <StatusBadge tone="success" className="hidden md:inline-flex">
                    <Activity className="w-3 h-3 mr-2 animate-pulse" />
                    Datos en vivo
                </StatusBadge>
            );
        }

        return (
            <StatusBadge tone="warning" className="hidden md:inline-flex">
                <Database className="w-3 h-3 mr-2" />
                Historial disponible
            </StatusBadge>
        );
    };

    return (
        <div className="mx-auto max-w-[1600px] space-y-6">
            <PageHeader
                eyebrow="Control comercial"
                title={activeMeta.label}
                description={activeMeta.description}
                actions={<>{statusBadge()}{liveError && <StatusBadge tone="warning" className="hidden lg:inline-flex">Datos en vivo no disponibles</StatusBadge>}</>}
            />
                <Tabs
                    defaultValue="overview"
                    value={activeTab}
                    onValueChange={(value) => {
                        const params = new URLSearchParams(window.location.search);
                        params.set('tab', value);
                        // `view` (Leads por atender) es de Conversaciones: fuera de ahí no significa nada.
                        if (value !== 'chats') {
                            params.delete('conversation');
                            params.delete('view');
                        }
                        window.history.replaceState(null, '', `${window.location.pathname}?${params}${window.location.hash}`);
                        setActiveTab(value as TabId);
                    }}
                    className="space-y-8"
                >
                    <div className="overflow-x-auto pb-2 -mx-1 px-1">
                        <TabsList className="inline-flex h-auto p-1 bg-background border shadow-sm rounded-xl overflow-x-auto whitespace-nowrap">
                            {DASHBOARD_TABS.filter(tab => getVisibleTabs(role).includes(tab.id))
                            .map((tab) => (
                                <TabsTrigger
                                    key={tab.id}
                                    value={tab.id}
                                    className="flex min-h-10 items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold transition-all data-[state=active]:brand-gradient data-[state=active]:text-primary-foreground"
                                >
                                    <tab.icon className="h-4 w-4" />
                                    {tab.label}
                                </TabsTrigger>
                            ))}
                        </TabsList>
                    </div>

                    {activeTab !== 'followup' && (
                        <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-border bg-card p-4 shadow-card lg:flex-row lg:items-center">
                            <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
                                <ChannelSelector
                                    inboxes={inboxes}
                                    selectedInboxes={globalFilters.selectedInboxes || []}
                                    onChange={handleInboxesChange}
                                />
                                <DateRangePicker
                                    value={{ from: globalFilters.startDate, to: globalFilters.endDate }}
                                    onChange={handleDateRangeChange}
                                />
                                {/* El embudo (SQL/Citas/Ventas/No aplica) es un estándar fijo
                                    de SimpliaLeads (DEFAULT_TAG_CONFIG) — el negocio nunca lo edita.
                                    Solo Simplia, viendo el negocio desde /admin ("Entrar como
                                    administrador"), puede personalizarlo por excepción. */}
                                {activeTab === 'overview' && isAdminViewingAs && (
                                    <>
                                        <div className="h-8 w-px bg-border mx-1 hidden sm:block" />
                                        <TagConfigDialog
                                            availableLabels={labels}
                                            config={tagSettings}
                                            onSave={updateTagSettings}
                                        />
                                    </>
                                )}
                            </div>

                            <div className="flex items-center gap-2 w-full lg:w-auto lg:ml-auto justify-end">
                                <Button variant="outline" size="icon" onClick={refetch} title="Actualizar datos">
                                    <RefreshCw className="h-4 w-4" />
                                </Button>
                            </div>
                        </div>
                    )}

                    <div className="mt-6 transition-all duration-300">
                        <TabsContent value="overview" className="mt-0 space-y-6">
                            {renderTabExport('overview')}
                            {renderLazyTab(<ExecutiveOverview />)}
                        </TabsContent>

                        <TabsContent value="funnel" className="mt-0 space-y-6">
                            {renderTabExport('funnel')}
                            {renderLazyTab(<FunnelLayer />)}
                        </TabsContent>

                        <TabsContent value="operational" className="mt-0 space-y-6">
                            {renderTabExport('operational')}
                            {renderLazyTab(<OperationalEfficiency />)}
                        </TabsContent>

                        <TabsContent value="followup" className="mt-0">
                            {renderLazyTab(<LeadActionQueue />)}
                        </TabsContent>

                        <TabsContent value="performance" className="mt-0 space-y-6">
                            {renderTabExport('performance')}
                            {renderLazyTab(<PerformanceLayer />)}
                        </TabsContent>

                        <TabsContent value="trends" className="mt-0 space-y-6">
                            {renderTabExport('trends')}
                            {renderLazyTab(<TrendLayer />)}
                        </TabsContent>

                        <TabsContent value="scoring" className="mt-0 space-y-6">
                            {renderTabExport('scoring')}
                            {renderLazyTab(<LeadScoringLayer />)}
                        </TabsContent>

                        <TabsContent value="chats" className="mt-0 space-y-6">
                            {renderTabExport('chats')}
                            {renderLazyTab(<ChatwootPage />)}
                        </TabsContent>

                        <TabsContent value="reporting" className="mt-0">
                            {renderLazyTab(<ReportingLayer />)}
                        </TabsContent>
                    </div>
                </Tabs>
        </div>
    );
};

export default DashboardLayout;
