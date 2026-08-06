import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
    children: ReactNode;
}

interface State {
    error: Error | null;
}

// A chunk-load failure (stale hashed filename after a redeploy, served as
// index.html by Cloudflare's SPA fallback → text/html MIME) surfaces here as a
// render error thrown by React.lazy's Suspense. `main.tsx` already reloads once
// on Vite's `vite:preloadError`; this boundary is the safety net for when that
// auto-reload was already spent (its 10s guard) or for any other render crash,
// so the user gets a clean recover screen instead of a blank page.
const isChunkLoadError = (error: Error) =>
    /dynamically imported module|Loading chunk|Failed to fetch|module script|MIME type|ChunkLoadError/i.test(
        `${error?.name ?? ""} ${error?.message ?? ""}`,
    );

// Inline styles on purpose: the boundary must render even if a stylesheet
// chunk is the thing that failed to load.
const NAVY = "#071D4F";
const PURPLE = "#773AFB";

export class RootErrorBoundary extends Component<Props, State> {
    state: State = { error: null };

    static getDerivedStateFromError(error: Error): State {
        return { error };
    }

    componentDidCatch(error: Error, info: ErrorInfo) {
        console.error("RootErrorBoundary caught an error:", error, info.componentStack);
    }

    private handleReload = () => {
        // Reset the preload-reload guard so the fresh index.html + chunks load
        // even if the auto-reload had already fired within its 10s window.
        try {
            sessionStorage.removeItem("vite-preload-reload-at");
        } catch {
            // sessionStorage can be unavailable (private mode / blocked) — ignore.
        }
        window.location.reload();
    };

    render() {
        const { error } = this.state;
        if (!error) return this.props.children;

        const chunk = isChunkLoadError(error);
        return (
            <div
                role="alert"
                style={{
                    minHeight: "100vh",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "1rem",
                    padding: "2rem",
                    textAlign: "center",
                    background: "#F5F5F8",
                    color: NAVY,
                    fontFamily: "Inter, system-ui, -apple-system, sans-serif",
                }}
            >
                <div style={{ fontSize: "1.35rem", fontWeight: 700 }}>
                    Simplia<span style={{ color: PURPLE }}>Leads</span>
                </div>
                <h1 style={{ fontSize: "1.5rem", fontWeight: 700, margin: 0 }}>
                    {chunk ? "La aplicación se actualizó" : "Algo salió mal"}
                </h1>
                <p style={{ maxWidth: "28rem", color: "#5F6F8C", lineHeight: 1.5, margin: 0 }}>
                    {chunk
                        ? "Publicamos una versión nueva mientras tenías la app abierta. Recarga para cargar la versión más reciente."
                        : "Ocurrió un error inesperado. Recarga la página; si el problema persiste, contacta a soporte."}
                </p>
                <button
                    type="button"
                    onClick={this.handleReload}
                    style={{
                        marginTop: "0.5rem",
                        padding: "0.65rem 1.5rem",
                        borderRadius: "0.7rem",
                        border: "none",
                        background: "linear-gradient(115deg, #773AFB 0%, #8F64F4 100%)",
                        color: "#ffffff",
                        fontWeight: 700,
                        fontSize: "0.95rem",
                        cursor: "pointer",
                    }}
                >
                    Recargar
                </button>
            </div>
        );
    }
}
