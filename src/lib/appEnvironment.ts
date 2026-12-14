import { parseAppEnvironment } from "@/domain/environment/appEnvironment";

/** Entorno de este build (`VITE_APP_ENV`, horneado al compilar). Ver `@/domain/environment/appEnvironment`. */
export const APP_ENVIRONMENT = parseAppEnvironment(import.meta.env.VITE_APP_ENV);
