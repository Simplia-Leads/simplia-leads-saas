# invite-organization-member

API para que `company_owner`/`company_admin` gestionen el equipo de su negocio: invitar usuarios nuevos (correo + rol), listar miembros/invitaciones pendientes, revocar invitaciones y deshabilitar miembros. Solo el navegador la llama, con JWT de Supabase; se despliega con verificación JWT del gateway activada (default).

```bash
supabase functions deploy invite-organization-member
```

## Acciones (`body.action`)

- `list`: miembros activos + invitaciones pendientes de la organización del usuario.
- `invite` (`{ email, role }`): usa `supabase.auth.admin.inviteUserByEmail`, que crea el usuario y envía el correo de invitación (Supabase gestiona el enlace/token). El trigger `handle_new_user` (ver migración `20260701140000_handle_invited_user_signup.sql`) detecta `invited_organization_id` en los metadatos y une al usuario a esa organización con el rol invitado, en vez de crearle una organización nueva.
- `revoke_invitation` (`{ invitationId }`).
- `remove_member` (`{ userId }`): deshabilita la membresía (no borra el usuario de auth).
