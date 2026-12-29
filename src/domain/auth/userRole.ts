/**
 * Los 7 roles de la app (`public.user_profiles.role`, `organization_members.role`). Etiquetas y descripciones en
 * `roleLabels.ts`; qué puede hacer cada uno, en `permissions.ts`. Vive en `domain` porque las reglas lo usan:
 * antes estaba en `context/authContextValue.ts` y el dominio dependía de React (revisión de arquitectura, 2026-12-27).
 */
export type UserRole = 'platform_admin' | 'company_owner' | 'company_admin' | 'project_admin' | 'marketing' | 'operator' | 'viewer';
