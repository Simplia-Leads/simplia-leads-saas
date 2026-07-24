import { useMemo, useState } from 'react';
import { Bell, Bot, SlidersHorizontal, UserRound } from 'lucide-react';
import { useAuth } from '@/context/useAuth';
import { canManageOrganization } from '@/domain/auth/permissions';
import { AccountSection } from './sections/AccountSection';
import { PreferencesSection } from './sections/PreferencesSection';
import { NotificationsSection } from './sections/NotificationsSection';
import { BotSection } from './sections/BotSection';

type SettingsSectionId = 'cuenta' | 'preferencias' | 'notificaciones' | 'bot';

interface SectionDefinition {
    id: SettingsSectionId;
    label: string;
    description: string;
    icon: typeof UserRound;
    adminOnly: boolean;
}

const SECTIONS: SectionDefinition[] = [
    { id: 'cuenta', label: 'Cuenta', description: 'Perfil, negocio y contraseña', icon: UserRound, adminOnly: false },
    { id: 'preferencias', label: 'Preferencias', description: 'Embudo comercial', icon: SlidersHorizontal, adminOnly: true },
    { id: 'notificaciones', label: 'Notificaciones', description: 'Avisos del bot y reportes', icon: Bell, adminOnly: true },
    { id: 'bot', label: 'Bot', description: 'Comportamiento del asistente', icon: Bot, adminOnly: true },
];

const SettingsPage = () => {
    const { role } = useAuth();
    const canManage = canManageOrganization(role);
    const visibleSections = useMemo(
        () => SECTIONS.filter((section) => !section.adminOnly || canManage),
        [canManage],
    );
    const [activeSection, setActiveSection] = useState<SettingsSectionId>('cuenta');
    const currentSection = visibleSections.some((section) => section.id === activeSection)
        ? activeSection
        : 'cuenta';

    const renderSection = () => {
        switch (currentSection) {
            case 'preferencias':
                return <PreferencesSection />;
            case 'notificaciones':
                return <NotificationsSection />;
            case 'bot':
                return <BotSection />;
            case 'cuenta':
            default:
                return <AccountSection />;
        }
    };

    return (
        <div className="mx-auto flex max-w-5xl flex-col gap-6 lg:flex-row">
            <nav className="w-full shrink-0 lg:w-60">
                <ul className="flex gap-2 overflow-x-auto pb-2 lg:flex-col lg:gap-1 lg:overflow-visible lg:pb-0">
                    {visibleSections.map((section) => {
                        const isActive = section.id === currentSection;
                        return (
                            <li key={section.id}>
                                <button
                                    type="button"
                                    onClick={() => setActiveSection(section.id)}
                                    className={`flex w-full items-center gap-3 whitespace-nowrap rounded-lg px-3 py-2 text-left text-sm transition-colors lg:whitespace-normal ${
                                        isActive
                                            ? 'bg-[#152252] text-white'
                                            : 'text-foreground hover:bg-muted'
                                    }`}
                                >
                                    <section.icon className="h-4 w-4 shrink-0" />
                                    <span className="flex flex-col">
                                        <span className="font-medium">{section.label}</span>
                                        <span className={`hidden text-xs lg:block ${isActive ? 'text-white/70' : 'text-muted-foreground'}`}>
                                            {section.description}
                                        </span>
                                    </span>
                                </button>
                            </li>
                        );
                    })}
                </ul>
            </nav>
            <div className="min-w-0 flex-1">{renderSection()}</div>
        </div>
    );
};

export default SettingsPage;
