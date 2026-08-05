import { Navigate, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Bell, CreditCard, ReceiptText, UserRound, Users } from 'lucide-react';
import { useAuth } from '@/context/useAuth';
import {
    getDefaultSettingsPath,
    getVisibleSettingsSectionIds,
    SETTINGS_SECTIONS,
    settingsPath,
    settingsSectionFromPathname,
    type SettingsSectionId,
} from '../model/settingsNavigation';

const SECTION_ICONS: Record<SettingsSectionId, typeof UserRound> = {
    cuenta: UserRound,
    notificaciones: Bell,
    'elegir-plan': CreditCard,
    facturacion: ReceiptText,
    equipo: Users,
};

const useSettingsNavigationContext = () => {
    const { role, isAdminViewingAs, accessState, subscriptionStatus, planTier } = useAuth();
    return {
        role,
        isAdminViewingAs,
        accessStatus: accessState?.status,
        subscriptionStatus,
        planTier,
    };
};

export const SettingsIndexRedirect = () => {
    const context = useSettingsNavigationContext();
    const location = useLocation();
    return (
        <Navigate
            to={`${getDefaultSettingsPath(context)}${location.search}${location.hash}`}
            replace
        />
    );
};

const SettingsPage = () => {
    const location = useLocation();
    const context = useSettingsNavigationContext();
    const visibleIds = getVisibleSettingsSectionIds(context);
    const currentSection = settingsSectionFromPathname(location.pathname);
    const isSettingsRoot = location.pathname === '/ajustes' || location.pathname === '/ajustes/';
    const isLegacyBotRoute = location.pathname === '/ajustes/bot' || location.pathname === '/ajustes/bot/';

    if (!isSettingsRoot && !isLegacyBotRoute && (!currentSection || !visibleIds.includes(currentSection))) {
        return <Navigate to={getDefaultSettingsPath(context)} replace />;
    }

    const visibleSections = SETTINGS_SECTIONS.filter((section) => visibleIds.includes(section.id));

    return (
        <div className="mx-auto flex max-w-7xl flex-col gap-6 lg:flex-row">
            <nav className="w-full shrink-0 lg:w-64" aria-label="Secciones de Ajustes">
                <ul className="flex gap-2 overflow-x-auto pb-2 lg:flex-col lg:gap-1 lg:overflow-visible lg:pb-0">
                    {visibleSections.map((section) => {
                        const Icon = SECTION_ICONS[section.id];
                        return (
                            <li key={section.id}>
                                <NavLink
                                    to={settingsPath(section.id)}
                                    className={({ isActive }) => `flex w-full items-center gap-3 whitespace-nowrap rounded-lg px-3 py-2 text-left text-sm transition-colors lg:whitespace-normal ${
                                        isActive
                                            ? 'bg-[#152252] text-white'
                                            : 'text-foreground hover:bg-muted'
                                    }`}
                                >
                                    {({ isActive }) => (
                                        <>
                                            <Icon className="h-4 w-4 shrink-0" />
                                            <span className="flex flex-col">
                                                <span className="font-medium">{section.label}</span>
                                                <span className={`hidden text-xs lg:block ${isActive ? 'text-white/70' : 'text-muted-foreground'}`}>
                                                    {section.description}
                                                </span>
                                            </span>
                                        </>
                                    )}
                                </NavLink>
                            </li>
                        );
                    })}
                </ul>
            </nav>
            <div className="min-w-0 flex-1"><Outlet /></div>
        </div>
    );
};

export default SettingsPage;
