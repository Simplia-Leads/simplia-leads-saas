/**
 * «Entrar como administrador» sin pasar por el portal (pedido del dueño, 2026-12-27).
 *
 * Al confirmar el código, la ventana 2FA se cierra, y ese mismo cierre (`onOpenChange(false)`) es el «Cancelar».
 * Antes cualquier cierre volvía a /admin, así que el portal se veía 2-3 s hasta que el registro del acceso terminaba
 * y saltaba a la app del negocio. Ahora solo un cierre SIN verificar es cancelar: después de verificar se está
 * entrando.
 */
export const leaveOnDialogClose = (open: boolean, verified: boolean): boolean => !open && !verified;
