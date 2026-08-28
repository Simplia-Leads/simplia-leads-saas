// Catálogo de casos de prueba — War Room QA (docs/qa/WAR_ROOM_CASOS_DE_PRUEBA.md).
//
// Fuente única de verdad: scripts/qa/war-room/generate-excel.mjs y
// scripts/qa/war-room/build-artifact.mjs leen este mismo archivo, así que
// nunca hay que mantener la lista sincronizada a mano en dos sitios.
//
// Alcance deliberado (no es "todos los casos de uso posibles" del SaaS,
// sería una lista infinita): cubre el camino dorado + los bordes ya
// conocidos de cada área funcional del producto, priorizando las áreas que
// CLAUDE.md documenta como fuente de incidentes reales de producción
// (multi-tenancy, RLS, flujo de pagos, activación, RBAC interno). `automated`
// marca los casos que scripts/qa/ui-smoke-full.mjs ejecuta de verdad contra
// la app desplegada — el resto son manuales, listados para trazabilidad,
// no simulados como "pasando".

export const TEST_CATALOG = [
    // ------------------------------------------------------------------
    // Autenticación
    // ------------------------------------------------------------------
    { id: "AUTH-01", area: "Autenticación", title: "Login con credenciales válidas", role: "Cualquier usuario", priority: "P0",
        steps: ["Ir a /login", "Ingresar email y contraseña válidos", "Enviar"],
        expected: "Redirige al dashboard (o a /admin si es platform_admin); sesión persiste al recargar.", automated: true },
    { id: "AUTH-02", area: "Autenticación", title: "Login con contraseña incorrecta", role: "Cualquier usuario", priority: "P1",
        steps: ["Ir a /login", "Ingresar email válido + contraseña incorrecta", "Enviar"],
        expected: "Mensaje de error claro, sin redirigir, sin bloquear el formulario.", automated: false },
    { id: "AUTH-03", area: "Autenticación", title: "Registro de negocio nuevo (prueba gratuita)", role: "Visitante", priority: "P0",
        steps: ["Ir a /register", "Completar formulario (email, negocio)", "Enviar"],
        expected: "Se crea organization_trials; email no puede repetirse (fingerprint anti-abuso); redirige a onboarding.", automated: false,
        notes: "Anti-abuso: bloqueo de dominios desechables + límite de intentos por IP (SL-PMO-012)." },
    { id: "AUTH-04", area: "Autenticación", title: "Recuperar contraseña", role: "Cualquier usuario", priority: "P1",
        steps: ["Ir a /forgot-password", "Ingresar email", "Abrir el correo de recuperación", "Definir nueva contraseña en /reset-password"],
        expected: "Correo llega con la plantilla Brand V2; el enlace expira y solo funciona una vez.", automated: false },
    { id: "AUTH-05", area: "Autenticación", title: "Sesión de platform_admin no pierde su vista al refrescar token", role: "platform_admin", priority: "P1",
        steps: ["Iniciar sesión como platform_admin", "Entrar como administrador a un negocio (view-as)", "Esperar el refresh automático de token de Supabase (~1h) o forzarlo"],
        expected: "chatwootAccountId de la sesión view-as NO se limpia al re-resolverse el perfil (gotcha ya documentado en AuthContext).", automated: false },

    // ------------------------------------------------------------------
    // Onboarding BRE
    // ------------------------------------------------------------------
    { id: "ONB-01", area: "Onboarding", title: "Completar el wizard hasta 'Generar'", role: "company_owner", priority: "P0",
        steps: ["Ir a /configuracion-inicial", "Completar fuentes, catálogo, preguntas filtro, sedes/agenda", "Presionar Generar"],
        expected: "Se genera un prompt_version + matcher_version candidatos sin errores; ai_runs registra el intento.", automated: false },
    { id: "ONB-02", area: "Onboarding", title: "Ruta legacy /onboarding-bre redirige preservando query/hash", role: "Cualquier usuario con enlace viejo", priority: "P1",
        steps: ["Visitar /onboarding-bre/:projectId?x=1#y"],
        expected: "Redirige a /configuracion-inicial/:projectId?x=1#y (LegacyOnboardingRedirect, permanente).", automated: true },
    { id: "ONB-03", area: "Onboarding", title: "Solicitar activación con integraciones obligatorias incompletas", role: "company_owner", priority: "P0",
        steps: ["Sin completar Google Calendar/Gmail ni la API key de OpenAI del bot", "Intentar 'Solicitar activación'"],
        expected: "400 explicando qué falta; no se marca activation_requested_at.", automated: false },
    { id: "ONB-04", area: "Onboarding", title: "Solicitar activación dos veces (idempotencia)", role: "company_owner", priority: "P1",
        steps: ["Completar integraciones obligatorias", "Solicitar activación", "Solicitar activación de nuevo"],
        expected: "La segunda llamada responde alreadyRequested:true, no reenvía el correo interno, y organization_action_log registra ambas.", automated: false,
        notes: "Verificado en vivo el 2026-08-28 al construir la auditoría de negocio (Fase 1)." },
    { id: "ONB-05", area: "Onboarding", title: "Meta Ads/CAPI quedan como opcionales", role: "company_owner", priority: "P2",
        steps: ["Completar el wizard sin tocar las tarjetas de Meta"],
        expected: "El contador de progreso no las cuenta como pendientes; se puede solicitar activación igual.", automated: false },

    // ------------------------------------------------------------------
    // Checkout / Pagos
    // ------------------------------------------------------------------
    { id: "PAY-01", area: "Pagos", title: "Checkout con transferencia bancaria", role: "Visitante", priority: "P0",
        steps: ["Ir a /checkout", "Elegir plan, aceptar T&C, elegir Transferencia", "Subir comprobante", "Enviar a revisión"],
        expected: "payment_intent queda pending_review; llega el aviso interno a Simplia.", automated: true,
        notes: "Cubierto por scripts/qa/ui-smoke-checkout.mjs (estructura de pasos, sin pago real)." },
    { id: "PAY-02", area: "Pagos", title: "Checkout con tarjeta (PayPhone Cajita)", role: "Visitante", priority: "P0",
        steps: ["Elegir Tarjeta en /checkout", "Completar el widget con tarjeta real de monto bajo"],
        expected: "Pago aprobado, sin reversión a 5 min; payment_intent -> approved; se genera tax_document; correo de registro enviado.", automated: false,
        notes: "Requiere tarjeta real — no se automatiza. Ver docs/payments-qa/PAYPHONE_GOLIVE_ESTADO.md." },
    { id: "PAY-03", area: "Pagos", title: "Confirmación de PayPhone valida el monto pagado", role: "Sistema (webhook)", priority: "P0",
        steps: ["Simular una confirmación con un monto distinto al esperado"],
        expected: "Se rechaza — la Cajita compara el monto pagado contra el esperado antes de aprobar (gap de seguridad ya cerrado).", automated: false },
    { id: "PAY-04", area: "Pagos", title: "Pago recurrente: subir comprobante y enviarlo a revisión", role: "company_owner", priority: "P0",
        steps: ["Desde /ajustes/facturacion iniciar un pago recurrente", "Subir comprobante", "Enviar a revisión"],
        expected: "organization_action_log registra start_recurring_payment/upload_recurring_proof/submit_recurring_for_review con result=success.", automated: false,
        notes: "Instrumentado en la Fase 1 de auditoría (2026-08-28)." },
    { id: "PAY-05", area: "Pagos", title: "Código de descuento se aplica y respeta el tope de canjes", role: "Visitante", priority: "P2",
        steps: ["Ingresar un discount code válido en /checkout", "Confirmar que el total baja"],
        expected: "increment_discount_redemption incrementa el contador; un código agotado se rechaza.", automated: false },

    // ------------------------------------------------------------------
    // Dashboard
    // ------------------------------------------------------------------
    { id: "DASH-01", area: "Dashboard", title: "Executive Overview carga KPIs sin datos cruzados entre negocios", role: "company_admin", priority: "P0",
        steps: ["Iniciar sesión como negocio A", "Abrir el Dashboard"],
        expected: "Los KPIs, funnel y tendencias muestran SOLO datos de la organización A (tenant-safe v2, RLS por organization_id).", automated: true },
    { id: "DASH-02", area: "Dashboard", title: "Funnel refleja el estándar fijo de etiquetas", role: "company_admin", priority: "P1",
        steps: ["Abrir FunnelLayer", "Comparar contra las etiquetas sqlTags/appointmentTags/saleTags reales"],
        expected: "El embudo clasifica según DEFAULT_TAG_CONFIG, no según arrays vacíos residuales.", automated: false },
    { id: "DASH-03", area: "Dashboard", title: "Exportar reporte a Excel/CSV", role: "company_admin", priority: "P1",
        steps: ["Ir a Reportes", "Exportar un reporte crítico"],
        expected: "Archivo descarga con nombre seguro, columnas correctas, sin celdas rotas por caracteres especiales.", automated: false },
    { id: "DASH-04", area: "Dashboard", title: "Tendencias históricas respetan el rango de fechas elegido", role: "company_admin", priority: "P2",
        steps: ["Cambiar el DateRangePicker a un mes específico"],
        expected: "TrendLayer/HistoricalTrendLayer recalculan sin mezclar meses fuera de rango.", automated: false },

    // ------------------------------------------------------------------
    // Seguimiento (Lead Action Queue)
    // ------------------------------------------------------------------
    { id: "SEG-01", area: "Seguimiento", title: "Marcar una cita manualmente", role: "operator/company_admin", priority: "P0",
        steps: ["Abrir un lead en la Cola de Trabajo Diaria", "Marcar cita con fecha/hora"],
        expected: "El estado cambia y el label se aplica en Chatwoot; requiere 'Configurar flujo humano' ya definido.", automated: false },
    { id: "SEG-02", area: "Seguimiento", title: "Un asesor solo ve los leads de sus productos asignados", role: "operator", priority: "P0",
        steps: ["Iniciar sesión como asesor con productos limitados", "Abrir Seguimiento"],
        expected: "La cola excluye leads de productos no asignados; 'Sin producto' y 'Sin asignar' se comportan según reparto por producto.", automated: false },
    { id: "SEG-03", area: "Seguimiento", title: "Enviar un mensaje desde el panel de conversación", role: "operator/company_admin", priority: "P0",
        steps: ["Abrir el historial de un lead con WhatsApp activo", "Escribir y enviar un mensaje"],
        expected: "Se envía vía chatwoot-proxy; se bloquea automáticamente si la ventana de 24h de WhatsApp ya cerró.", automated: false },
    { id: "SEG-04", area: "Seguimiento", title: "Checkbox 'agente' apaga el bot para ese contacto", role: "operator/company_admin", priority: "P1",
        steps: ["Marcar el checkbox 'agente' en el panel de conversación"],
        expected: "El atributo de Chatwoot cambia; el bot deja de responder a ese contacto (evaluado por el nodo Agent? de n8n).", automated: false },

    // ------------------------------------------------------------------
    // Calidad (Scoring)
    // ------------------------------------------------------------------
    { id: "CAL-01", area: "Calidad", title: "Distribución de score por rango configurado", role: "marketing/company_admin", priority: "P1",
        steps: ["Abrir Calidad", "Revisar la distribución de scores"],
        expected: "Los rangos usan los umbrales configurados en ScoringConfigPanel, no un valor fijo hardcodeado.", automated: false },
    { id: "CAL-02", area: "Calidad", title: "Panel de auditoría de un lead muestra su historial real", role: "marketing/company_admin", priority: "P1",
        steps: ["Abrir un lead con SQL/cita/preguntas filtro respondidas", "Abrir LeadAuditTrailPanel en ScoringHistoryDialog"],
        expected: "Muestra lead_sql_classifications/lead_appointment_status_events/lead_qualifying_answers reales, o 'Sin registro' si no hay.", automated: false },

    // ------------------------------------------------------------------
    // Conversaciones
    // ------------------------------------------------------------------
    { id: "CONV-01", area: "Conversaciones", title: "Cambiar la etiqueta de un lead desde el panel", role: "operator/company_admin", priority: "P1",
        steps: ["Abrir un lead", "Cambiar su etiqueta desde el panel de conversación"],
        expected: "executeTagChange reemplaza el label (single-replace, no multi-label estilo Chatwoot).", automated: false },
    { id: "CONV-02", area: "Conversaciones", title: "Historial visible incluso en trial (solo lectura)", role: "operator en negocio trial", priority: "P2",
        steps: ["Iniciar sesión en un negocio trial", "Abrir el historial de un lead"],
        expected: "Se ve el historial completo; enviar mensaje/cambiar etiqueta está bloqueado (TrialLockedFeature).", automated: false },

    // ------------------------------------------------------------------
    // Ajustes
    // ------------------------------------------------------------------
    { id: "AJU-01", area: "Ajustes", title: "Editar datos de Cuenta", role: "Cualquier rol", priority: "P1",
        steps: ["Ir a /ajustes/cuenta", "Editar nombre del negocio", "Guardar"],
        expected: "Persiste en public.organizations; visible tras recargar.", automated: true },
    { id: "AJU-02", area: "Ajustes", title: "Ver el propio historial de actividad", role: "Cualquier rol", priority: "P0",
        steps: ["Ir a /ajustes/actividad"],
        expected: "Lista SOLO las acciones de la propia organización (RLS is_organization_member); paginación funciona.", automated: true,
        notes: "Feature nueva (Fase 1 de auditoría, 2026-08-28) — verificada en producción sin navegador." },
    { id: "AJU-03", area: "Ajustes", title: "Configurar 3 correos de notificación del bot", role: "company_owner/company_admin", priority: "P1",
        steps: ["Ir a Notificaciones", "Completar dudas/errores/cancelaciones", "Guardar"],
        expected: "Los 3 correos quedan en organization_notification_settings; los usan los nodos Code de n8n.", automated: false },
    { id: "AJU-04", area: "Ajustes", title: "'Configuración del asistente' bloqueada en trial", role: "company_owner en trial", priority: "P1",
        steps: ["Iniciar sesión en un negocio trial", "Ir a Asistente de Ventas"],
        expected: "Overlay de plan bloqueado; el backend rechaza update_bot_settings_module/publish/rollback con 403.", automated: false },
    { id: "AJU-05", area: "Ajustes", title: "Publicar una versión de prompt y verla aplicada", role: "company_owner/company_admin", priority: "P0",
        steps: ["Editar un módulo del bot", "Generar candidato", "Publicar"],
        expected: "publish_prompt_version archiva la anterior; n8n carga la nueva versión en el siguiente mensaje.", automated: false },

    // ------------------------------------------------------------------
    // Integraciones
    // ------------------------------------------------------------------
    { id: "INT-01", area: "Integraciones", title: "Conectar un canal de Telegram", role: "company_owner/company_admin", priority: "P0",
        steps: ["Ir a Integraciones → Canales", "Conectar Telegram con un bot token válido"],
        expected: "Se crea el inbox en Chatwoot y organization_channels registra la procedencia; queda en organization_action_log.", automated: false },
    { id: "INT-02", area: "Integraciones", title: "Trial limitado a Telegram, tope 1 canal", role: "company_owner en trial", priority: "P1",
        steps: ["Iniciar sesión en negocio trial", "Intentar conectar WhatsApp"],
        expected: "403 real del backend (enforceChannelPlanGate), no solo un candado visual.", automated: false },
    { id: "INT-03", area: "Integraciones", title: "Eliminar un canal creado por SimpliaLeads", role: "company_owner/company_admin", priority: "P1",
        steps: ["Eliminar un canal propio desde la tarjeta"],
        expected: "Se borra en Chatwoot y en organization_channels; el inbox de WhatsApp provisionado a mano por Simplia NUNCA se puede borrar desde aquí.", automated: false },
    { id: "INT-04", area: "Integraciones", title: "Guardar Meta Ads Insights", role: "company_owner/company_admin", priority: "P2",
        steps: ["Ir a Meta Ads y CAPI", "Guardar ad_account_id + token"],
        expected: "Se guarda en organization_pending_meta_configs (pre-activación) o cw.meta_ads_configs (post-activación).", automated: false },

    // ------------------------------------------------------------------
    // Campañas
    // ------------------------------------------------------------------
    { id: "CAMP-01", area: "Campañas", title: "Configurar recordatorios de seguimiento automático", role: "company_owner/company_admin", priority: "P1",
        steps: ["Ir a Campañas → Seguimiento automático", "Ajustar minutos de recordatorio y handoff"],
        expected: "Guarda en organization_campaign_settings; bloqueado en trial (RLS exige plan pagado).", automated: false },
    { id: "CAMP-02", area: "Campañas", title: "Activar la campaña no reprocesa conversaciones viejas", role: "company_owner/company_admin", priority: "P1",
        steps: ["Activar la campaña en un negocio con conversaciones inactivas antiguas"],
        expected: "enabled_at evita que se disparen recordatorios retroactivos sobre conversaciones previas a la activación.", automated: false },

    // ------------------------------------------------------------------
    // Ayuda / Soporte
    // ------------------------------------------------------------------
    { id: "AYU-01", area: "Ayuda", title: "Buscar una FAQ publicada", role: "Cualquier rol", priority: "P0",
        steps: ["Ir a /ayuda → Preguntas FAQ", "Buscar un término"],
        expected: "Aparecen resultados reales filtrados por el rol del usuario (no 'sin resultados' por el bug de audience_roles ya corregido).", automated: true },
    { id: "AYU-02", area: "Ayuda", title: "Crear un ticket de soporte y recibir respuesta", role: "Cualquier rol", priority: "P0",
        steps: ["Ir a Soporte → Contactarnos", "Enviar una solicitud", "Como admin, responder desde /admin"],
        expected: "El ticket queda numerado SUP-000NNN; la respuesta llega por correo y aparece en 'Mis solicitudes'.", automated: false },
    { id: "AYU-03", area: "Ayuda", title: "Adjuntar un archivo a una respuesta de ticket", role: "Cualquier rol", priority: "P2",
        steps: ["Responder un ticket adjuntando una imagen"],
        expected: "El adjunto se abre con un <a> real (nunca window.open(await …)), visible para el cliente si visible_to_customer=true.", automated: false },

    // ------------------------------------------------------------------
    // Admin — Empresas / Finanzas
    // ------------------------------------------------------------------
    { id: "ADM-01", area: "Admin — Empresas", title: "Buscar y filtrar Suscripciones", role: "platform_admin", priority: "P0",
        steps: ["Ir a /admin → Empresas → Suscripciones", "Buscar por nombre/RUC/estado"],
        expected: "Resultados correctos; 'Entrar como administrador' requiere Chatwoot configurado y step-up.", automated: false },
    { id: "ADM-02", area: "Admin — Empresas", title: "Activar Chatwoot + OpenAI de un negocio", role: "platform_admin (manage_clients/manage_operations)", priority: "P0",
        steps: ["Ir a Activaciones → Chatwoot y OpenAI", "Ingresar URL + account id + token + openai_api_key_app"],
        expected: "Aprovisiona 10 labels + 18 atributos + 2 webhooks; copia el Meta config staged si existe.", automated: false },
    { id: "ADM-03", area: "Admin — Finanzas", title: "Marcar pago de un período recurrente", role: "platform_admin (manage_finance)", priority: "P1",
        steps: ["Ir a Facturas", "Marcar un período como pagado con nota"],
        expected: "admin_update_billing_period_payment ahora pasa por maker/checker (no ejecuta directo).", automated: false },
    { id: "ADM-04", area: "Admin — Finanzas", title: "Aprobar un pago desde la cola de revisión", role: "platform_admin (manage_clients, con approve_critical_action de otro)", priority: "P0",
        steps: ["Abrir un pago pending_review", "Aprobar"],
        expected: "Crea approval_request; requiere que OTRA persona con approve_critical_action decida — no auto-aprobación salvo bootstrap de único aprobador.", automated: false },

    // ------------------------------------------------------------------
    // Admin — Operación / Seguridad
    // ------------------------------------------------------------------
    { id: "OPS-01", area: "Admin — Operación", title: "Ver estado de proveedor Chatwoot", role: "platform_admin", priority: "P1",
        steps: ["Ir a Operación", "Revisar el estado de Chatwoot"],
        expected: "Dato marcado 'Sin verificar' si tiene más de 15 min de antigüedad, nunca 'Operativo' por defecto.", automated: false },
    { id: "SEC-01", area: "Admin — Seguridad", title: "MFA obligatorio para entrar a /admin", role: "platform_admin", priority: "P0",
        steps: ["Iniciar sesión como platform_admin sin MFA verificado", "Intentar abrir /admin"],
        expected: "MfaGate bloquea hasta completar TOTP; no hay forma de saltarlo.", automated: false },
    { id: "SEC-02", area: "Admin — Seguridad", title: "Asignar un rol interno requiere aprobación de otra persona", role: "security_admin", priority: "P0",
        steps: ["Solicitar asignar un rol interno a un usuario"],
        expected: "Crea approval_request; el propio solicitante no puede aprobarla (salvo bootstrap de único aprobador activo).", automated: false },
    { id: "SEC-03", area: "Admin — Seguridad", title: "Panel Auditoría → Staff muestra eventos reales", role: "platform_owner/security_admin/auditor", priority: "P0",
        steps: ["Ir a Seguridad → Auditoría → Staff"],
        expected: "Muestra filas reales de audit_events (no 0 eventos — bug corregido 2026-08-28, ver docs/admin/AUDITORIA_ACCIONES_NEGOCIO.md §8).", automated: false },
    { id: "SEC-04", area: "Admin — Seguridad", title: "Panel Auditoría → Negocios filtra por organización", role: "platform_owner/security_admin/auditor", priority: "P0",
        steps: ["Ir a Seguridad → Auditoría → Negocios", "Filtrar por una organización concreta"],
        expected: "Muestra solo las acciones de esa organización, con diff de previous_value/new_value.", automated: false,
        notes: "Feature nueva (Fase 1 de auditoría, 2026-08-28)." },
    { id: "SEC-05", area: "Admin — Seguridad", title: "Break-glass nunca concede capacidades de control del propio sistema", role: "platform_admin", priority: "P0",
        steps: ["Solicitar acceso de emergencia a manage_internal_staff/approve_critical_action/view_audit_log"],
        expected: "Rechazado tanto por el CHECK de base de datos como por el código, incluso insertando directo en la tabla.", automated: false },

    // ------------------------------------------------------------------
    // RBAC / permisos cruzados
    // ------------------------------------------------------------------
    { id: "RBAC-01", area: "RBAC", title: "operator no ve tabs de administración", role: "operator", priority: "P0",
        steps: ["Iniciar sesión como operator", "Revisar el sidebar y las rutas visibles"],
        expected: "getVisibleTabs(role) excluye Facturación/Equipo/Configuración avanzada; ProtectedRoute bloquea acceso directo por URL.", automated: false },
    { id: "RBAC-02", area: "RBAC", title: "Un rol interno sin view_analytics no puede leer Finanzas", role: "support_agent", priority: "P0",
        steps: ["Iniciar sesión como staff con solo agent_support", "Intentar listar pagos vía la API"],
        expected: "403 en admin_list_payments y equivalentes; el frontend tampoco muestra el tab.", automated: false },
    { id: "RBAC-03", area: "RBAC", title: "view-as no filtra por rol en cw.*", role: "platform_admin viendo un negocio", priority: "P2",
        steps: ["Entrar como administrador a un negocio", "Revisar qué ve Rendimiento Humano/Reportes"],
        expected: "Limitación conocida y documentada: la RLS de cw.* es ciega al rol; el filtrado real es solo en Seguimiento vía lead_assignments.", automated: false },
];

export const AREAS = Array.from(new Set(TEST_CATALOG.map((tc) => tc.area)));
export const PRIORITIES = ["P0", "P1", "P2"];
