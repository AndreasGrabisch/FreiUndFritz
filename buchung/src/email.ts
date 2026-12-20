import type { Env } from "./env.ts";
import type { Booking } from "./db.ts";
import { formatDateDE } from "./dates.ts";

export type MailKind = "confirm" | "update" | "cancel";

export type MailResult = { sent: boolean; detail: string };

export function mailConfigured(env: Env): boolean {
  return Boolean(env.RESEND_API_KEY && env.MAIL_FROM);
}

const subjects: Record<MailKind, string> = {
  confirm: "Buchungsbestätigung Frei und Fritz",
  update: "Änderung Ihrer Buchung — Frei und Fritz",
  cancel: "Storno Ihrer Buchung — Frei und Fritz",
};

export async function sendBookingMail(
  env: Env,
  booking: Booking,
  kind: MailKind,
  pin?: string,
): Promise<MailResult> {
  if (!mailConfigured(env)) {
    return { sent: false, detail: "E-Mail deaktiviert (kein Resend konfiguriert)" };
  }

  const arrival = formatDateDE(booking.arrival_date);
  const departure = formatDateDE(booking.departure_date);
  const intro =
    kind === "cancel"
      ? "Ihre Buchung wurde storniert."
      : kind === "update"
        ? "Ihre Buchung wurde geändert."
        : "Ihre Buchung ist bestätigt.";

  const pinBlock =
    kind === "cancel"
      ? "Der zuvor mitgeteilte PIN ist nicht mehr gültig."
      : `Ihr Zugangs-PIN für die Apartment-Tür (UA-G3-Flex): **${pin}**\nGültig von Anreise 15:00 bis Abreise 11:00 (Europe/Berlin).`;

  const text = `${intro}

Zeitraum: ${arrival} (Check-in ab 15:00) bis ${departure} (Check-out bis 11:00)

${pinBlock.replace(/\*\*/g, "")}

Frei und Fritz`;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: env.MAIL_FROM,
      to: [booking.guest_email],
      subject: subjects[kind],
      text,
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    return { sent: false, detail: `Resend-Fehler (${res.status}): ${body.slice(0, 200)}` };
  }
  return { sent: true, detail: "E-Mail gesendet." };
}