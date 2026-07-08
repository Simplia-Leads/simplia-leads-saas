import { QueryClient } from "@tanstack/react-query";

// Singleton compartido por AppProviders y AuthContext: la caché se limpia al
// cambiar de usuario (logout/login) para que los datos de una sesión (p. ej.
// el estado de integraciones de un negocio) nunca se filtren a la siguiente.
export const queryClient = new QueryClient();
