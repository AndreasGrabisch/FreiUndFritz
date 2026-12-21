import type { Env } from "./env.ts";
import { mailConfigured } from "./email.ts";
import { parseAlertEmails } from "./env.ts";
import type { AuditAction } from "./audit.ts";

export type AlertKind =
  | "admin.create"
  | "admin.role_change"
  | "quick_pin.create"
  | "auth.login.denied_burst";

export async function sendSecurityAlert(
  env: Env,
  kind: AlertKind,
  subject: string,
  body: string,
): Promise<void> {
  const recipients = parseAlertEmails(env);
  if (!recipients.length || !mailConfigured(env)) return;

  await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: env.MAIL_FROM,
      to: recipients,
      subject,
      text: body,
    }),
  });
}

export function alertForAuditAction(action: AuditAction): AlertKind | null {
  if (action === "admin.create") return "admin.create";
  if (action === "admin.role_change") return "admin.role_change";
  if (action === "quick_pin.create") return "quick_pin.create";
  return null;
}

export async function maybeAlertAfterAudit(
  env: Env,
  action: AuditAction,
  summary: string,
): Promise<void> {
  const kind = alertForAuditAction(action);
  if (!kind) return;
  const subjects: Record<AlertKind, string> = {
    "admin.create": "[Buchung] Neuer Admin angelegt",
    "admin.role_change": "[Buchung] Admin-Rolle geändert",
    "quick_pin.create": "[Buchung] 5-Min-PIN erzeugt",
    "auth.login.denied_burst": "[Buchung] Verdächtige Login-Versuche",
  };
  await sendSecurityAlert(env, kind, subjects[kind], summary);
}