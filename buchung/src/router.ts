import type { Env } from "./env.ts";
import {
  requireAdmin,
  verifyAdminPassword,
  createSessionCookie,
  clearSessionCookie,
} from "./auth.ts";
import { todayYmdBerlin } from "./dates.ts";
import { listBookingsInMonth, listUpcomingBookings, getBooking } from "./db.ts";
import { BookingService } from "./booking-service.ts";
import { QuickPinService } from "./quick-pin-service.ts";
import { listRecentQuickPins } from "./quick-pins.ts";
import { UnifiClient } from "./unifi/client.ts";
import { getUniFiMode } from "./env.ts";
import {
  renderLogin,
  renderCalendar,
  renderNewBooking,
  renderBookingDetail,
  renderUnifiDiagnose,
  renderQuickPinPage,
} from "./html/pages.ts";

function html(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

async function readForm(request: Request): Promise<URLSearchParams> {
  const ct = request.headers.get("Content-Type") ?? "";
  if (ct.includes("application/x-www-form-urlencoded")) {
    const text = await request.text();
    return new URLSearchParams(text);
  }
  return new URLSearchParams();
}

export async function handleRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/$/, "") || "/";
  const method = request.method;

  if (path === "/login") {
    if (method === "GET") {
      return html(renderLogin(url.searchParams.get("next") || "/"));
    }
    if (method === "POST") {
      const form = await readForm(request);
      const password = form.get("password") ?? "";
      const next = form.get("next") || "/";
      if (!(await verifyAdminPassword(env, password))) {
        return html(renderLogin(next, "Passwort falsch."), 401);
      }
      const cookie = await createSessionCookie(env, "admin@local");
      return new Response(null, {
        status: 302,
        headers: {
          Location: next,
          "Set-Cookie": cookie,
        },
      });
    }
  }

  if (path === "/logout" && method === "POST") {
    return new Response(null, {
      status: 302,
      headers: { Location: "/login", "Set-Cookie": clearSessionCookie() },
    });
  }

  const admin = await requireAdmin(request, env);
  if (admin instanceof Response) return admin;

  const svc = new BookingService(env);
  const quickPins = new QuickPinService(env);

  async function renderQuickPinList(highlightId?: string, flash?: { type: string; msg: string }) {
    const recent = await listRecentQuickPins(env.DB, 10);
    const withPins = await Promise.all(
      recent.map(async (pin) => ({
        pin,
        plainPin: pin.status === "revoked" ? null : await quickPins.revealPin(pin),
      })),
    );
    return html(renderQuickPinPage(withPins, flash, highlightId));
  }

  if (path === "/schnell-pin") {
    if (method === "GET") {
      const flashMsg = url.searchParams.get("flash");
      const flash = flashMsg ? { type: "ok", msg: flashMsg } : undefined;
      const highlight = url.searchParams.get("id") ?? undefined;
      return renderQuickPinList(highlight, flash);
    }
    if (method === "POST") {
      const form = await readForm(request);
      const label = (form.get("label") ?? "").trim() || "Kurzzeit-PIN";
      try {
        const created = await quickPins.create(label, admin.email);
        return new Response(null, {
          status: 302,
          headers: {
            Location: `/schnell-pin?id=${encodeURIComponent(created.id)}&flash=${encodeURIComponent("PIN erzeugt.")}`,
          },
        });
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Fehler beim Erzeugen";
        return renderQuickPinList(undefined, { type: "err", msg });
      }
    }
  }

  const revokeQuickMatch = /^\/schnell-pin\/([^/]+)\/revoke$/.exec(path);
  if (revokeQuickMatch && method === "POST") {
    const id = revokeQuickMatch[1]!;
    try {
      const result = await quickPins.revoke(id);
      return new Response(null, {
        status: 302,
        headers: {
          Location: `/schnell-pin?flash=${encodeURIComponent(result.message)}&id=${encodeURIComponent(id)}`,
        },
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Widerruf fehlgeschlagen";
      return new Response(null, {
        status: 302,
        headers: {
          Location: `/schnell-pin?flash=${encodeURIComponent(msg)}&id=${encodeURIComponent(id)}`,
        },
      });
    }
  }

  if (path === "/" && method === "GET") {
    const now = new Date();
    const y = Number(url.searchParams.get("y")) || now.getFullYear();
    const m = Number(url.searchParams.get("m")) || now.getMonth() + 1;
    const bookings = await listBookingsInMonth(env.DB, y, m);
    const list = await listUpcomingBookings(env.DB, todayYmdBerlin());
    return html(renderCalendar(y, m, bookings, list, env));
  }

  if (path === "/buchungen/neu") {
    if (method === "GET") return html(renderNewBooking());
    if (method === "POST") {
      const form = await readForm(request);
      const result = await svc.create(
        {
          guestName: (form.get("guest_name") ?? "").trim(),
          guestEmail: (form.get("guest_email") ?? "").trim(),
          arrivalDate: form.get("arrival_date") ?? "",
          departureDate: form.get("departure_date") ?? "",
          createdBy: admin.email,
        },
        { sendMail: true },
      );
      if (!result.ok) {
        return html(
          renderNewBooking({ type: "err", msg: result.message }),
          result.reason === "overlap" ? 409 : 400,
        );
      }
      const flash = result.mail.sent
        ? "Buchung angelegt, UniFi sync OK, E-Mail gesendet."
        : `Buchung angelegt. ${result.mail.detail}`;
      return new Response(null, {
        status: 302,
        headers: {
          Location: `/buchungen/${result.booking.id}?flash=${encodeURIComponent(flash)}`,
        },
      });
    }
  }

  const detailMatch = /^\/buchungen\/([^/]+)$/.exec(path);
  if (detailMatch && method === "GET") {
    const booking = await getBooking(env.DB, detailMatch[1]!);
    if (!booking) return html("<p>Nicht gefunden.</p>", 404);
    const pin = booking.status === "confirmed" ? await svc.revealPin(booking) : null;
    const flashMsg = url.searchParams.get("flash");
    const flash = flashMsg ? { type: "ok", msg: flashMsg } : undefined;
    return html(renderBookingDetail(booking, pin, null, flash));
  }

  const idFromPath = (suffix: string): string | null => {
    const m = new RegExp(`^/buchungen/([^/]+)${suffix}$`).exec(path);
    return m?.[1] ?? null;
  };

  if (method === "POST") {
    const retryId = idFromPath("/retry-sync");
    if (retryId) {
      let booking = await getBooking(env.DB, retryId);
      if (!booking) return html("Nicht gefunden", 404);
      booking = await svc.syncUnifi(booking, { sendMail: false });
      return new Response(null, {
        status: 302,
        headers: {
          Location: `/buchungen/${retryId}?flash=${encodeURIComponent(booking.sync_status === "ok" ? "Sync OK" : booking.last_error ?? "Fehler")}`,
        },
      });
    }

    const resendId = idFromPath("/resend-mail");
    if (resendId) {
      const booking = await getBooking(env.DB, resendId);
      if (!booking) return html("Nicht gefunden", 404);
      const mail = await svc.resendMail(booking);
      return new Response(null, {
        status: 302,
        headers: {
          Location: `/buchungen/${resendId}?flash=${encodeURIComponent(mail.detail)}`,
        },
      });
    }

    const datesId = idFromPath("/update-dates");
    if (datesId) {
      const form = await readForm(request);
      const res = await svc.updateDates(
        datesId,
        form.get("arrival_date") ?? "",
        form.get("departure_date") ?? "",
        true,
      );
      return new Response(null, {
        status: 302,
        headers: {
          Location: `/buchungen/${datesId}?flash=${encodeURIComponent(res.message)}`,
        },
      });
    }

    const guestId = idFromPath("/update-guest");
    if (guestId) {
      const form = await readForm(request);
      await svc.updateGuestInfo(
        guestId,
        (form.get("guest_name") ?? "").trim(),
        (form.get("guest_email") ?? "").trim(),
        true,
      );
      return new Response(null, {
        status: 302,
        headers: { Location: `/buchungen/${guestId}?flash=Gast+aktualisiert` },
      });
    }

    const cancelId = idFromPath("/cancel");
    if (cancelId) {
      await svc.cancel(cancelId, true);
      return new Response(null, {
        status: 302,
        headers: { Location: `/buchungen/${cancelId}?flash=Storniert` },
      });
    }
  }

  if (path === "/admin/unifi" && method === "GET") {
    const client = new UnifiClient(env);
    try {
      const doors = await client.listDoors();
      return html(renderUnifiDiagnose(doors, null, getUniFiMode(env)));
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Fehler";
      return html(renderUnifiDiagnose(null, msg, getUniFiMode(env)));
    }
  }

  return html("<p>Seite nicht gefunden.</p>", 404);
}