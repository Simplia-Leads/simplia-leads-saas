import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyServiceCaller } from "../_shared/service-caller.ts";
import { sendSimpliaEmail } from "../_shared/ses-email.ts";
import { resolveOrganizationChatwootBaseUrl } from "../_shared/chatwoot-instance.ts";
import { recordCronHeartbeat } from "../_shared/cron-heartbeat.ts";
import {
  buildHandoffEmail,
  buildTeamNoticeEmail,
  handoffAskedForPerson,
  handoffLabels,
  handoffSendPlan,
  type TeamNoticeKind,
} from "../_shared/handoff-email.ts";
import { readEnHistorial } from "../_shared/label-policy.ts";
import {
  assignLeadOnHandoff,
  reflectRelatedProductInChatwoot,
  resolveHandoffProduct,
  treeRelatesProducts,
} from "../_shared/lead-assignment.ts";
import { accountFailureFromNoticeDetail } from "../_shared/openai-account-failure.ts";
import { resolveAppBaseUrl } from "../_shared/environment.ts";
import { isSilentTestContact, SILENT_TEST_STATUS } from "../_shared/silent-test-conversation.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";

const SILENT_TEST_NOTE = "Conversación de prueba silenciosa: no se avisó a nadie ni se asignó asesor.";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8" },
});
const safe = (value: unknown, max = 200) => String(value ?? "").trim().slice(0, max);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

// deno-lint-ignore no-explicit-any
type Db = any;

type NotificationSettings = {
  notify_doubts?: boolean | null;
  doubts_email?: string | null;
  bot_events_email?: string | null;
  error_email?: string | null;
  copy_business_on_handoff?: boolean | null;
} | null;

/**
 * The owner only matters when the business configured no notification email: telling the customer
 * «ya avisé al equipo» with nobody notified is the worst outcome (PRODESEG, 2026-11-04).
 */
const ownerEmailFor = async (db: Db, organizationId: string): Promise<string | null> => {
  const { data: owner } = await db.from("organization_members").select("user_id")
    .eq("organization_id", organizationId).eq("role", "company_owner").eq("status", "active")
    .limit(1).maybeSingle();
  if (!owner?.user_id) return null;
  return (await db.auth.admin.getUserById(owner.user_id)).data?.user?.email ?? null;
};

/** The synced conversation: contact data, and the `producto` n8n detected from the catalog. */
const loadConversation = async (db: Db, organizationId: string, conversationId: string) => {
  const { data } = await db.schema("cw").from("conversations_current_v2")
    .select("nombre_completo,correo,celular,contact_custom_attributes,conversation_custom_attributes,custom_attributes")
    .eq("organization_id", organizationId)
    .eq("chatwoot_conversation_id", conversationId).maybeSingle();
  return data ?? null;
};

/**
 * Assigns the lead (exclusive products → generalists → everyone, shift, weight: see
 * `public.assign_lead_to_advisor`) and returns the advisor's email.
 *
 * Non-blocking, like in `chatwoot-label-webhook`: this sweep feeds the notices of every business and
 * cannot fall over because one business's assignment failed.
 */
const assignAndFindAdvisor = async (db: Db, input: {
  organizationId: string; conversationId: string; projectId: string | null; product: string | null;
}): Promise<{ userId: string | null; email: string | null; productValue: string | null }> => {
  let productValue: string | null = null;
  try {
    const result = await assignLeadOnHandoff({
      supabase: db,
      organizationId: input.organizationId,
      conversationId: input.conversationId,
      projectId: input.projectId,
      contactAttributes: { producto: input.product },
      // Without Chatwoot: `lead_assignments` is the source of truth, and reading the token here would
      // put an external call in the email's path.
      chatwoot: null,
    });
    productValue = result.productValue ?? null;
  } catch (assignmentError) {
    console.error("Reparto al avisar al equipo falló (no bloqueante):", assignmentError);
  }
  const { data: assignment } = await db.from("lead_assignments").select("assigned_user_id")
    .eq("organization_id", input.organizationId).eq("conversation_id", input.conversationId)
    .eq("status", "open").maybeSingle();
  const userId = assignment?.assigned_user_id ?? null;
  if (!userId) return { userId: null, email: null, productValue };
  const { data: advisor } = await db.from("user_profiles").select("email").eq("id", userId).maybeSingle();
  return { userId, email: advisor?.email ?? null, productValue };
};

/**
 * Sends to `primary`; if that fails and the advisor was in it, resends to the business alone
 * (`handoffSendPlan`). Returns the provider id and why the advisor was dropped, if it was.
 */
const sendWithFallback = async (
  plan: { primary: string[]; fallback: string[] },
  email: { subject: string; html: string; text: string },
): Promise<{ id?: string | null; advisorDropped: string | null }> => {
  try {
    const sent = await sendSimpliaEmail({ role: "operations", to: plan.primary, ...email });
    return { id: sent.id, advisorDropped: null };
  } catch (sendError) {
    if (!plan.fallback.length) throw sendError;
    const sent = await sendSimpliaEmail({ role: "operations", to: plan.fallback, ...email });
    return { id: sent.id, advisorDropped: safe(sendError instanceof Error ? sendError.message : sendError, 300) };
  }
};

serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Método no permitido." }, 405);
  const url = Deno.env.get("SUPABASE_URL") || "";
  const key = supabaseServiceKey();
  if (!url || !key) return json({ error: "No configurado." }, 503);
  const db = createClient(url, key, { auth: { persistSession: false } });
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* cron sends an empty object */ }
  const requestId = typeof body.requestId === "string" && UUID.test(body.requestId) ? body.requestId : null;
  const teamNoticeId = typeof body.teamNoticeId === "string" && UUID.test(body.teamNoticeId) ? body.teamNoticeId : null;
  // The product n8n detected in THIS turn: the synced conversation can be one message behind.
  const productHint = safe(body.productHint, 200) || null;
  // verify_jwt = false: the cron gets in only with a verified service key (exact, or confirmed by
  // Supabase Auth), never with a bare "service_role" claim; n8n, with its runtime secret.
  const serviceCaller = (await verifyServiceCaller(req)).trusted;
  if (!serviceCaller) {
    const { data: botSecret, error: secretError } = await db.rpc("get_qualification_runtime_secret");
    if ((!requestId && !teamNoticeId) || secretError || !botSecret
      || req.headers.get("x-bot-runtime-secret") !== botSecret) {
      return json({ error: "No autorizado." }, 401);
    }
  }
  // Only the cron sweep (no id) leaves a heartbeat: an immediate call from n8n does not prove the queue runs.
  const sweep = !requestId && !teamNoticeId;
  const beat = (ok: boolean, error?: string, result?: unknown) =>
    sweep && serviceCaller ? recordCronHeartbeat(db, "qualification-handoff-notifications", 5, ok, error, result) : Promise.resolve();

  const results: Array<{ requestId: string; status: string }> = [];
  const noticeResults: Array<{ noticeId: string; status: string }> = [];
  const settingsFields = "notify_doubts,doubts_email,bot_events_email,error_email,copy_business_on_handoff";

  // ===== 1. Handoffs from the qualification engine =====
  if (sweep || requestId) {
    const { data: jobs, error: claimError } = await db.rpc("claim_qualification_handoff_notifications", {
      p_request_id: requestId, p_limit: requestId ? 1 : 10,
    });
    if (claimError) {
      await beat(false, claimError.message);
      return json({ error: "No se pudo obtener la cola." }, 500);
    }
    for (const job of jobs || []) {
      try {
        const [{ data: settings, error: settingsError }, { data: request, error: requestError }] = await Promise.all([
          db.from("organization_notification_settings").select(settingsFields)
            .eq("organization_id", job.organization_id).maybeSingle(),
          db.from("qualification_requests").select("id,state,tree_snapshot,project_id")
            .eq("id", job.request_id).single(),
        ]);
        if (settingsError || requestError || !request) throw new Error("No se pudo leer la configuración del aviso.");
        const notificationSettings = settings as NotificationSettings;
        const conversationId = String(job.conversation_id);
        const conversation = await loadConversation(db, job.organization_id, conversationId);
        // Prueba silenciosa (2026-12-10): ni asesor ni correo. Va antes de asignar, para no dejarle el lead a nadie.
        if (isSilentTestContact(conversation?.contact_custom_attributes)) {
          await db.from("qualification_handoff_notifications").update({
            status: SILENT_TEST_STATUS, lease_until: null, last_error: SILENT_TEST_NOTE,
          }).eq("request_id", job.request_id).eq("status", "processing");
          results.push({ requestId: job.request_id, status: SILENT_TEST_STATUS });
          continue;
        }
        const captures = record(request.state?.captures);

        // The assignment goes BEFORE choosing recipients: the advisor it picks is the one who must hear
        // about it, and a business that muted the email (`notify_doubts = false`) still needs its lead
        // to have an owner. The product comes from the exit of the tree that handed the lead off
        // (`state.exit.relatedProductName`) when the business relates exits to products; a business that has not
        // republished keeps the old chain (captures, then what n8n detected from the catalog: `resolveHandoffProduct`).
        const product = resolveHandoffProduct({
          captures,
          contactAttributes: record(conversation?.contact_custom_attributes),
          conversationAttributes: {
            ...record(conversation?.custom_attributes),
            ...record(conversation?.conversation_custom_attributes),
          },
          hint: requestId === job.request_id ? productHint : null,
          exit: record(request.state?.exit),
          treeRelatesProducts: treeRelatesProducts(request.tree_snapshot),
        });
        const advisor = await assignAndFindAdvisor(db, {
          organizationId: job.organization_id, conversationId, projectId: request.project_id ?? null, product,
        });

        const ownerEmail = notificationSettings?.doubts_email || notificationSettings?.bot_events_email
          ? null : await ownerEmailFor(db, job.organization_id);
        const plan = handoffSendPlan(notificationSettings, ownerEmail, advisor.email, {
          copyBusiness: notificationSettings?.copy_business_on_handoff !== false,
        });
        // `notify_doubts = false` still silences EVERYTHING: the business turned the notice off and the
        // advisor is not an exception to that decision.
        if (notificationSettings?.notify_doubts === false || plan.primary.length === 0) {
          await db.from("qualification_handoff_notifications").update({
            status: "no_recipient", lease_until: null,
            last_error: "Configura un correo para avisos de dudas y atención humana.",
          }).eq("request_id", job.request_id).eq("status", "processing");
          results.push({ requestId: job.request_id, status: "no_recipient" });
          continue;
        }
        const { data: values, error: valuesError } = await db.from("lead_request_values")
          .select("field_key,field_value").eq("request_id", job.request_id)
          .in("field_key", ["full_name", "email", "phone"]);
        if (valuesError) throw valuesError;
        const field = (fieldKey: string) =>
          safe((values || []).find((row: { field_key: string }) => row.field_key === fieldKey)?.field_value);
        const [{ data: organization }, { data: turns }] = await Promise.all([
          db.from("organizations").select("name").eq("id", job.organization_id).maybeSingle(),
          db.from("qualification_turns").select("node_key_before,selected_option_keys,response_value")
            .eq("request_id", job.request_id).not("node_key_before", "is", null)
            .order("created_at", { ascending: true }).limit(12),
        ]);
        type TreeQuestion = { nodeKey: string; question: string; options?: Array<{ optionKey: string; label: string }> };
        const questions = (request.tree_snapshot?.questions || []) as TreeQuestion[];
        // Question → answer, using the chosen option label when there is one.
        // Health or identification answers are never copied into an email.
        const answers = (turns || []).flatMap((turn: {
          node_key_before: string; selected_option_keys: string[] | null; response_value: string | null;
        }) => {
          const question = questions.find((item) => item.nodeKey === turn.node_key_before);
          if (!question) return [];
          const labels = (turn.selected_option_keys || [])
            .map((optionKey) => question.options?.find((option) => option.optionKey === optionKey)?.label)
            .filter(Boolean) as string[];
          const answer = labels.length ? labels.join(", ") : safe(turn.response_value, 120);
          if (!answer) return [];
          const sensitive = /ident|cedula|c[eé]dula|salud|diagn[oó]s|enfermedad|historial m[eé]dico/i.test(question.question);
          return [{ question: safe(question.question, 160), answer: sensitive ? "(dato reservado)" : answer }];
        }).slice(-8);
        const handoffReason = request.state?.handoffReason;
        const email = buildHandoffEmail({
          businessName: safe(organization?.name, 120),
          conversationId,
          dashboardUrl: resolveAppBaseUrl(),
          leadName: field("full_name") || safe(conversation?.nombre_completo, 120) || null,
          contact: field("email") || field("phone") || conversation?.correo || conversation?.celular || null,
          product: safe(advisor.productValue || product, 100) || null,
          reason: handoffReason === "model_promised"
            ? "El asistente le indicó que una persona del equipo lo contactará."
            : handoffAskedForPerson(handoffReason, job.reason)
            ? "Pidió hablar con una persona del equipo."
            : "Llegó a un punto de las preguntas filtro que su negocio configuró para atención de una persona (eligió esa opción o no se pudo interpretar su respuesta).",
          answers,
        });
        const sent = await sendWithFallback(plan, email);
        const now = new Date().toISOString();
        const { error: markError } = await db.from("qualification_handoff_notifications").update({
          status: "sent", sent_at: now, first_sent_at: job.first_sent_at ?? now, lease_until: null,
          provider_message_id: sent.id,
          last_error: sent.advisorDropped ? `Enviado sin el asesor: ${sent.advisorDropped}` : null,
        }).eq("request_id", job.request_id).eq("status", "processing");
        if (markError) throw markError;
        results.push({ requestId: job.request_id, status: "sent" });
      } catch (error) {
        const retryMinutes = Math.min(60, Math.max(2, 2 ** Math.min(Number(job.attempts || 1), 5)));
        await db.from("qualification_handoff_notifications").update({
          status: "failed", lease_until: null,
          next_attempt_at: new Date(Date.now() + retryMinutes * 60_000).toISOString(),
          last_error: safe(error instanceof Error ? error.message : error, 500),
        }).eq("request_id", job.request_id).eq("status", "processing");
        results.push({ requestId: job.request_id, status: "failed" });
      }
    }

    const { data: labelJobs, error: labelClaimError } = await db.rpc("claim_qualification_handoff_labels", {
      p_request_id: requestId, p_limit: requestId ? 1 : 10,
    });
    if (labelClaimError) {
      await beat(false, labelClaimError.message);
      return json({ error: "No se pudo obtener la cola de etiquetas.", results }, 500);
    }
    for (const job of labelJobs || []) {
      try {
        const { data: mapping, error: mappingError } = await db.from("organization_chatwoot_accounts")
          .select("chatwoot_account_id,chatwoot_base_url")
          .eq("organization_id", job.organization_id).maybeSingle();
        const { data: token, error: tokenError } = await db.rpc("get_organization_secret", {
          p_organization_id: job.organization_id, p_secret_key: "chatwoot_api_token",
        });
        if (mappingError || tokenError || !mapping?.chatwoot_account_id || !token) {
          throw new Error("Falta la conexión de Chatwoot para asignar la etapa.");
        }
        const origin = resolveOrganizationChatwootBaseUrl(mapping.chatwoot_base_url,
          Deno.env.get("CHATWOOT_BASE_URL"));
        const endpoint = `${origin}/api/v1/accounts/${mapping.chatwoot_account_id}/conversations/${encodeURIComponent(job.conversation_id)}`;
        const headers = { "api_access_token": String(token), "content-type": "application/json" };
        const current = await fetch(endpoint, { headers, signal: AbortSignal.timeout(10000) });
        if (!current.ok) throw new Error(`Chatwoot rechazó la lectura de etiquetas (HTTP ${current.status}).`);
        const conversation = await current.json();
        const currentLabels: string[] = (Array.isArray(conversation.labels) ? conversation.labels : [])
          .filter((value: unknown): value is string => typeof value === "string");
        // `producto_relacionado` on the Chatwoot contact: what the team sees there. Best effort and before the label
        // decision, because that branch can end the job early. It never fails the job: `lead_assignments` is the truth.
        const sender = record(record(conversation?.meta).sender);
        const senderId = Number(sender.id);
        if (Number.isFinite(senderId) && senderId > 0) {
          const { data: assigned } = await db.from("lead_assignments").select("product_value")
            .eq("organization_id", job.organization_id).eq("conversation_id", String(job.conversation_id))
            .maybeSingle();
          if (assigned) {
            const reflected = await reflectRelatedProductInChatwoot(
              { baseUrl: origin, accountId: Number(mapping.chatwoot_account_id), apiToken: String(token) },
              senderId, record(sender.custom_attributes), assigned.product_value ?? null,
            );
            if (reflected.warning) console.error("producto_relacionado no se reflejó (no bloqueante):", reflected.warning);
          }
        }
        const { data: labelRequest, error: labelRequestError } = await db.from("qualification_requests")
          .select("status,state").eq("id", job.request_id).maybeSingle();
        if (labelRequestError) throw labelRequestError;
        // One label per conversation (_shared/label-policy.ts): tiene_dudas if the visitor asked for a
        // person, gestion_humana if the tree sent it to the team. Nothing to write if the visitor resumed
        // the flow before this ran, already booked (cita_agendada stays), or a person closed the lead.
        const enHistorial = readEnHistorial(conversation?.custom_attributes);
        const labelDecision = handoffLabels(currentLabels, labelRequest?.state?.handoffReason, job.reason, enHistorial);
        if (labelRequest?.status !== "handoff" || !labelDecision.changed) {
          await db.from("qualification_handoff_notifications")
            .update({ chatwoot_label_status: "sent", chatwoot_label_error: null })
            .eq("request_id", job.request_id).eq("chatwoot_label_status", "processing");
          continue;
        }
        const saved = await fetch(`${endpoint}/labels`, {
          method: "POST", headers, body: JSON.stringify({ labels: labelDecision.labels }),
          signal: AbortSignal.timeout(10000),
        });
        if (!saved.ok) throw new Error(`Chatwoot rechazó la etapa (HTTP ${saved.status}).`);
        const { error: markError } = await db.from("qualification_handoff_notifications")
          .update({ chatwoot_label_status: "sent", chatwoot_label_error: null })
          .eq("request_id", job.request_id).eq("chatwoot_label_status", "processing");
        if (markError) throw markError;
      } catch (error) {
        const delayMinutes = Math.min(60, 2 ** Math.min(Number(job.chatwoot_label_attempts || 1), 5));
        await db.from("qualification_handoff_notifications").update({
          chatwoot_label_status: "failed",
          next_label_attempt_at: new Date(Date.now() + delayMinutes * 60_000).toISOString(),
          chatwoot_label_error: safe(error instanceof Error ? error.message : error, 500),
        }).eq("request_id", job.request_id).eq("chatwoot_label_status", "processing");
      }
    }
  }

  // ===== 2. Team notices that are not an engine handoff (`public.lead_team_notices`) =====
  // No labels and no billing here, on purpose: a failure or a promise is not a qualified lead.
  if (sweep || teamNoticeId) {
    const { data: notices, error: noticeClaimError } = await db.rpc("claim_lead_team_notices", {
      p_id: teamNoticeId, p_limit: teamNoticeId ? 1 : 10,
    });
    if (noticeClaimError) {
      await beat(false, noticeClaimError.message);
      return json({ error: "No se pudo obtener la cola de avisos al equipo.", results }, 500);
    }
    for (const notice of notices || []) {
      try {
        const kind = notice.kind as TeamNoticeKind;
        const { data: settings, error: settingsError } = await db.from("organization_notification_settings")
          .select(settingsFields).eq("organization_id", notice.organization_id).maybeSingle();
        if (settingsError) throw settingsError;
        const notificationSettings = settings as NotificationSettings;
        const conversationId = String(notice.conversation_id);
        const conversation = await loadConversation(db, notice.organization_id, conversationId);
        if (isSilentTestContact(conversation?.contact_custom_attributes)) {
          await db.from("lead_team_notices").update({
            status: SILENT_TEST_STATUS, lease_until: null, last_error: SILENT_TEST_NOTE,
          }).eq("id", notice.id).eq("status", "processing");
          noticeResults.push({ noticeId: notice.id, status: SILENT_TEST_STATUS });
          continue;
        }
        const product = resolveHandoffProduct({
          contactAttributes: record(conversation?.contact_custom_attributes),
          conversationAttributes: {
            ...record(conversation?.custom_attributes),
            ...record(conversation?.conversation_custom_attributes),
          },
          hint: notice.product_hint,
        });
        const advisor = await assignAndFindAdvisor(db, {
          organizationId: notice.organization_id, conversationId, projectId: notice.project_id ?? null, product,
        });

        // A promised person follows the doubts rule (and `notify_doubts = false` mutes it). A failure is
        // critical: it goes to the errors address first, and muting doubts does not mute it.
        const isFailure = kind !== "handoff_no_engine";
        const businessSettings = isFailure
          ? {
            doubts_email: notificationSettings?.error_email || notificationSettings?.doubts_email,
            bot_events_email: notificationSettings?.bot_events_email,
          }
          : notificationSettings;
        const ownerEmail = businessSettings?.doubts_email || businessSettings?.bot_events_email
          ? null : await ownerEmailFor(db, notice.organization_id);
        const plan = handoffSendPlan(businessSettings, ownerEmail, advisor.email, {
          copyBusiness: notificationSettings?.copy_business_on_handoff !== false,
        });
        if ((!isFailure && notificationSettings?.notify_doubts === false) || plan.primary.length === 0) {
          await db.from("lead_team_notices").update({
            status: "no_recipient", lease_until: null, advisor_user_id: advisor.userId,
            last_error: "Configura un correo para avisos de dudas y atención humana.",
          }).eq("id", notice.id).eq("status", "processing");
          noticeResults.push({ noticeId: notice.id, status: "no_recipient" });
          continue;
        }
        const { data: organization } = await db.from("organizations").select("name")
          .eq("id", notice.organization_id).maybeSingle();
        const email = buildTeamNoticeEmail({
          kind,
          businessName: safe(organization?.name, 120),
          conversationId,
          dashboardUrl: resolveAppBaseUrl(),
          leadName: safe(conversation?.nombre_completo, 120) || null,
          contact: conversation?.correo || conversation?.celular || null,
          product: safe(advisor.productValue || product, 100) || null,
          // Sin saldo o clave inválida en la cuenta de OpenAI del negocio: el correo dice la causa y cómo arreglarla.
          accountFailure: accountFailureFromNoticeDetail(notice.detail),
        });
        const sent = await sendWithFallback(plan, email);
        const { error: markError } = await db.from("lead_team_notices").update({
          status: "sent", sent_at: new Date().toISOString(), lease_until: null,
          provider_message_id: sent.id, advisor_user_id: advisor.userId,
          last_error: sent.advisorDropped ? `Enviado sin el asesor: ${sent.advisorDropped}` : null,
        }).eq("id", notice.id).eq("status", "processing");
        if (markError) throw markError;
        noticeResults.push({ noticeId: notice.id, status: "sent" });
      } catch (error) {
        const retryMinutes = Math.min(60, Math.max(2, 2 ** Math.min(Number(notice.attempts || 1), 5)));
        await db.from("lead_team_notices").update({
          status: "failed", lease_until: null,
          next_attempt_at: new Date(Date.now() + retryMinutes * 60_000).toISOString(),
          last_error: safe(error instanceof Error ? error.message : error, 500),
        }).eq("id", notice.id).eq("status", "processing");
        noticeResults.push({ noticeId: notice.id, status: "failed" });
      }
    }
  }

  // If nothing went out and something failed, the business's team is not hearing about it: alert.
  const all = [...results, ...noticeResults];
  const sent = all.filter((item) => item.status === "sent").length;
  const failed = all.filter((item) => item.status === "failed").length;
  await beat(!(failed > 0 && sent === 0), failed > 0 && sent === 0 ? `${failed} avisos al equipo fallaron` : undefined,
    { sent, failed, handoffs: results.length, teamNotices: noticeResults.length });
  return json({ ok: true, results, noticeResults });
});
