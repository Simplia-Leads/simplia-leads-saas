import { Link, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { ArrowLeft, SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BrandPattern, BrandWordmark } from "@/shared/ui/brand";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error("404 Error: El usuario intentó acceder a una ruta inexistente:", location.pathname);
  }, [location.pathname]);

  return (
    <div className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-background px-5 py-12">
      <BrandPattern className="right-8 top-10 -z-10" />
      <BrandPattern className="bottom-0 left-0 -z-10 h-72 w-72" variant="arc" />
      <div className="brand-surface w-full max-w-xl px-6 py-10 text-center sm:px-10">
        <BrandWordmark className="items-center" compact />
        <span className="mx-auto mt-8 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <SearchX className="h-7 w-7" />
        </span>
        <p className="mt-6 text-sm font-bold uppercase tracking-[0.2em] text-primary">Error 404</p>
        <h1 className="mt-2 text-3xl font-bold text-[#071D4F]">Página no encontrada</h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted-foreground">La ruta que intentaste abrir no existe o cambió de ubicación.</p>
        <Button asChild className="mt-7">
          <Link to="/"><ArrowLeft className="h-4 w-4" /> Volver al inicio</Link>
        </Button>
      </div>
    </div>
  );
};

export default NotFound;
