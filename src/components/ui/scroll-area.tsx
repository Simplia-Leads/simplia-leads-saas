import * as React from "react";
import * as ScrollAreaPrimitive from "@radix-ui/react-scroll-area";

import { cn } from "@/lib/utils";

const ScrollArea = React.forwardRef<
  React.ElementRef<typeof ScrollAreaPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof ScrollAreaPrimitive.Root>
>(({ className, children, ...props }, forwardedRef) => {
  const rootRef = React.useRef<React.ElementRef<typeof ScrollAreaPrimitive.Root> | null>(null);
  const viewportRef = React.useRef<HTMLDivElement | null>(null);

  // `height:100%` en el Viewport solo resuelve cuando el alto de Root viene de
  // un `height` explícito. Cuando Root lo recibe vía flex (el patrón `flex-1`
  // dentro de un `flex-col` con `max-h-*`, usado por los diálogos de historial
  // de conversación), el porcentaje no resuelve: el Viewport crece al alto de
  // su contenido en vez de recortarse al de Root, no aparece scrollbar y la
  // conversación solo muestra su cola. Medimos el alto real de Root y lo
  // fijamos explícito en el Viewport para no depender de esa resolución.
  React.useLayoutEffect(() => {
    const root = rootRef.current;
    const viewport = viewportRef.current;
    if (!root || !viewport) return;

    const applyHeight = () => {
      viewport.style.height = `${root.clientHeight}px`;
    };
    applyHeight();

    const observer = new ResizeObserver(applyHeight);
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  return (
    <ScrollAreaPrimitive.Root
      ref={(node) => {
        rootRef.current = node;
        if (typeof forwardedRef === "function") forwardedRef(node);
        else if (forwardedRef) forwardedRef.current = node;
      }}
      className={cn("relative overflow-hidden", className)}
      {...props}
    >
      <ScrollAreaPrimitive.Viewport ref={viewportRef} className="w-full rounded-[inherit]">
        {children}
      </ScrollAreaPrimitive.Viewport>
      <ScrollBar />
      <ScrollAreaPrimitive.Corner />
    </ScrollAreaPrimitive.Root>
  );
});
ScrollArea.displayName = ScrollAreaPrimitive.Root.displayName;

const ScrollBar = React.forwardRef<
  React.ElementRef<typeof ScrollAreaPrimitive.ScrollAreaScrollbar>,
  React.ComponentPropsWithoutRef<typeof ScrollAreaPrimitive.ScrollAreaScrollbar>
>(({ className, orientation = "vertical", ...props }, ref) => (
  <ScrollAreaPrimitive.ScrollAreaScrollbar
    ref={ref}
    orientation={orientation}
    className={cn(
      "flex touch-none select-none transition-colors",
      orientation === "vertical" && "h-full w-2.5 border-l border-l-transparent p-[1px]",
      orientation === "horizontal" && "h-2.5 flex-col border-t border-t-transparent p-[1px]",
      className,
    )}
    {...props}
  >
    <ScrollAreaPrimitive.ScrollAreaThumb className="relative flex-1 rounded-full bg-border" />
  </ScrollAreaPrimitive.ScrollAreaScrollbar>
));
ScrollBar.displayName = ScrollAreaPrimitive.ScrollAreaScrollbar.displayName;

export { ScrollArea, ScrollBar };
