import type { Env } from "./env.ts";
import type { AdminRole } from "./env.ts";
import { passwordLoginEnabled } from "./env.ts";
import {
  requireAdmin,
  verifyAdminPassword,
  clearSessionCookie,
  establishPasswordSession,
  permissionDeniedResponse,
  type AdminSession,
} from "./auth.ts";
import { requestContextFrom } from "./request-context.ts";
import { todayYmdBerlin } from "./dates.ts";
import { listBookingsInMonth, listUpcomingBookings, getBooking } from "./db.ts";
import { BookingService } from "./booking-service.ts";
import { QuickPinService } from "./quick-pin-service.ts";
import { listRecentQuickPins, newQuickPinId } from "./quick-pins.ts";
import { UnifiClient } from "./unifi/client.ts";
import { getUniFiMode } from "./env.ts";
import {
  renderLogin,
  renderCalendar,
  renderNewBooking,
  renderBookingDetail,
  renderUnifiDiagnose,
  renderQuickPinPage,
  renderAdminUsersPage,
  renderAuditPage,
} from "./html/pages.ts";
import { permissionForPath, roleHasPermission } from "./permissions.ts";
import type { Permission } from "./permissions.ts";
import {
  appendAuditLog,
  appendAuditOrFail,
  AuditWriteError,
  listAuditLog,
  verifyAuditHashChain,
} from "./audit.ts";
import { maybeAlertAfterAudit } from "./alerts.ts";
import {
  assertLastSuperAdminProtected,
  createAdminUser,
  listAdminUsers,
  setAdminDisabled,
  updateAdminRole,
  type AdminUser,
} from "./admin-users.ts";

function html(body: string, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", ...extraHeaders },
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

function assertPermission(session: AdminSession, perm: Permission): Response | null {
  if (!roleHasPermission(session.user.role, perm)) {
    return permissionDeniedResponse();
  }
  return null;
}

async function auditDenied(
  env: Env,
  session: AdminSession | null,
  action: Parameters<typeof appendAuditLog>[1]["action"],
  requestCtx: Awaited<ReturnType<typeof requestContextFrom>>,
  targetType?: string,
  targetId?: string,
): Promise<void> {
  await appendAuditOrFail(env, {
    actorAdminId: session?.user.id ?? null,
    actorEmail: session?.user.email ?? "unknown",
    action,
    targetType,
    targetId,
    result: "denied",
    request: requestCtx,
  });
}

export async function handleRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/$/, "") || "/";
  const method = request.method;
  const requestCtx = await requestContextFrom(request);

  if (path === "/login") {
    if (!passwordLoginEnabled(env)) {
      return html("<p>Passwort-Login ist deaktiviert.</p>", 404);
    }
    if (method === "GET") {
      return html(renderLogin(url.searchParams.get("next") || "/"));
    }
    if (method === "POST") {
      const form = await readForm(request);
      const password = form.get("password") ?? "";
      const email = (form.get("email") ?? "admin@example.invalid").trim().toLowerCase();
      const next = form.get("next") || "/";
      if (!(await verifyAdminPassword(env, password))) {
        await appendAuditOrFail(env, {
          actorAdminId: null,
          actorEmail: email,
          action: "auth.login.denied",
          result: "denied",
          metadata: { reason: "bad_password" },
          request: requestCtx,
        });
        return html(renderLogin(next, "Zugangsdaten ungültig."), 401);
      }
      try {
        const { cookie, session } = await establishPasswordSession(env, email, requestCtx);
        return new Response(null, {
          status: 302,
          headers: { Location: next, "Set-Cookie": cookie },
        });
      } catch {
        return html(renderLogin(next, "Kein aktiver Admin-Eintrag für diese E-Mail."), 403);
      }
    }
  }

  const adminOrRedirect = await requireAdmin(request, env, requestCtx);
  if (adminOrRedirect instanceof Response) return adminOrRedirect;
  const admin: AdminSession = adminOrRedirect;

  const required = permissionForPath(method, path);
  if (required && required !== "auth_only") {
    const denied = assertPermission(admin, required);
    if (denied) {
      await auditDenied(env, admin, mapDeniedAction(required), requestCtx);
      return denied;
    }
  }

  if (path === "/admin/audit/export" && method === "GET") {
    if (admin.user.role !== "super_admin") {
      return permissionDeniedResponse();
    }
    const filters = {
      from: url.searchParams.get("from") ?? undefined,
      to: url.searchParams.get("to") ?? undefined,
      action: url.searchParams.get("action") ?? undefined,
      actorEmail: url.searchParams.get("actor") ?? undefined,
      result: url.searchParams.get("result") ?? undefined,
      page: 1,
      pageSize: 5000,
    };
    const { rows } = await listAuditLog(env.DB, filters);
    const format = url.searchParams.get("format") ?? "csv";
    await appendAuditLog(env, {
      actorAdminId: admin.user.id,
      actorEmail: admin.user.email,
      action: "audit.export",
      targetType: "audit",
      result: "ok",
      metadata: { format, count: rows.length },
      request: requestCtx,
    });
    await maybeAlertAfterAudit(
      env,
      "audit.export",
      `Audit-Export durch ${admin.user.email}, ${rows.length} Zeilen`,
    );
    if (format === "json") {
      return new Response(JSON.stringify(rows, null, 2), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": 'attachment; filename="audit-export.json"',
        },
      });
    }
    const header = "occurred_at,actor_email,action,target_type,target_id,result\n";
    const csv =
      header +
      rows
        .map((r) =>
          [r.occurred_at, r.actor_email, r.action, r.target_type, r.target_id, r.result]
            .map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`)
            .join(","),
        )
        .join("\n");
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="audit-export.csv"',
      },
    });
  }

  const svc = new BookingService(env);
  const quickPins = new QuickPinService(env);

  if (path === "/logout" && method === "POST") {
    await appendAuditOrFail(env, {
      actorAdminId: admin.user.id,
      actorEmail: admin.user.email,
      action: "auth.logout",
      targetType: "session",
      result: "ok",
      request: requestCtx,
    });
    return new Response(null, {
      status: 302,
      headers: { Location: "/login", "Set-Cookie": clearSessionCookie() },
    });
  }

  if (path === "/admin/admins") {
    if (method === "GET") {
      const users = await listAdminUsers(env.DB);
      const flashMsg = url.searchParams.get("flash");
      const flash = flashMsg ? { type: "ok", msg: flashMsg } : undefined;
      const err = url.searchParams.get("err");
      const flashErr = err ? { type: "err", msg: err } : undefined;
      return html(renderAdminUsersPage(users, admin.user, flash ?? flashErr));
    }
    if (method === "POST") {
      const form = await readForm(request);
      const email = (form.get("email") ?? "").trim().toLowerCase();
      const role = (form.get("role") ?? "admin") as AdminRole;
      if (!email.includes("@")) {
        return html(renderAdminUsersPage(await listAdminUsers(env.DB), admin.user, { type: "err", msg: "Ungültige E-Mail." }));
      }
      try {
        const created = await createAdminUser(env.DB, {
          email,
          role,
          createdByAdminId: admin.user.id,
        });
        await appendAuditLog(env, {
          actorAdminId: admin.user.id,
          actorEmail: admin.user.email,
          action: "admin.create",
          targetType: "admin_user",
          targetId: created.id,
          result: "ok",
          metadata: { email, role },
          request: requestCtx,
        });
        await maybeAlertAfterAudit(env, "admin.create", `Neuer Admin ${email} (${role})`);
        return Response.redirect(`${url.origin}/admin/admins?flash=Admin+angelegt`, 302);
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Fehler";
        return html(renderAdminUsersPage(await listAdminUsers(env.DB), admin.user, { type: "err", msg }));
      }
    }
  }

  const adminRoleMatch = /^\/admin\/admins\/([^/]+)\/role$/.exec(path);
  if (adminRoleMatch && method === "POST") {
    const id = adminRoleMatch[1]!;
    const form = await readForm(request);
    const role = form.get("role") as AdminRole;
    const target = (await listAdminUsers(env.DB)).find((u) => u.id === id);
    if (!target) return html("Nicht gefunden", 404);
    const guard = await assertLastSuperAdminProtected(env.DB, target, role, false);
    if (!guard.ok) {
      return Response.redirect(`${url.origin}/admin/admins?err=${encodeURIComponent(guard.message)}`, 302);
    }
    const prev = target.role;
    await updateAdminRole(env.DB, id, role);
    await appendAuditLog(env, {
      actorAdminId: admin.user.id,
      actorEmail: admin.user.email,
      action: "admin.role_change",
      targetType: "admin_user",
      targetId: id,
      result: "ok",
      metadata: { from: prev, to: role },
      request: requestCtx,
    });
    await maybeAlertAfterAudit(env, "admin.role_change", `Rolle ${target.email}: ${prev} → ${role}`);
    return Response.redirect(`${url.origin}/admin/admins?flash=Rolle+gespeichert`, 302);
  }

  const adminToggleMatch = /^\/admin\/admins\/([^/]+)\/(disable|enable)$/.exec(path);
  if (adminToggleMatch && method === "POST") {
    const id = adminToggleMatch[1]!;
    const disable = adminToggleMatch[2] === "disable";
    const target = (await listAdminUsers(env.DB)).find((u) => u.id === id);
    if (!target) return html("Nicht gefunden", 404);
    const guard = await assertLastSuperAdminProtected(env.DB, target, undefined, disable);
    if (!guard.ok) {
      return Response.redirect(`${url.origin}/admin/admins?err=${encodeURIComponent(guard.message)}`, 302);
    }
    await setAdminDisabled(env.DB, id, disable, admin.user.id);
    await appendAuditLog(env, {
      actorAdminId: admin.user.id,
      actorEmail: admin.user.email,
      action: disable ? "admin.disable" : "admin.enable",
      targetType: "admin_user",
      targetId: id,
      result: "ok",
      metadata: { email: target.email },
      request: requestCtx,
    });
    return Response.redirect(`${url.origin}/admin/admins?flash=Status+aktualisiert`, 302);
  }

  if (path === "/admin/audit" && method === "GET") {
    const page = Number(url.searchParams.get("page")) || 1;
    const filters = {
      from: url.searchParams.get("from") ?? undefined,
      to: url.searchParams.get("to") ?? undefined,
      action: url.searchParams.get("action") ?? undefined,
      actorEmail: url.searchParams.get("actor") ?? undefined,
      result: url.searchParams.get("result") ?? undefined,
      page,
      pageSize: 50,
    };
    const { rows, total } = await listAuditLog(env.DB, filters);
    const chain = await verifyAuditHashChain(env.DB, 2000);
    return html(renderAuditPage(rows, total, page, filters, chain, admin.user));
  }

  async function renderQuickPinList(highlightId?: string, flash?: { type: string; msg: string }) {
    const recent = await listRecentQuickPins(env.DB, 10);
    const withPins = await Promise.all(
      recent.map(async (pin) => ({
        pin,
        plainPin: pin.status === "revoked" ? null : await quickPins.revealPin(pin),
      })),
    );
    return html(renderQuickPinPage(withPins, flash, highlightId, admin.user));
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
        const presetId = newQuickPinId();
        await appendAuditLog(env, {
          actorAdminId: admin.user.id,
          actorEmail: admin.user.email,
          action: "quick_pin.create",
          targetType: "quick_pin",
          targetId: presetId,
          result: "ok",
          metadata: { label },
          request: requestCtx,
        });
        const created = await quickPins.create(label, admin.user.email, presetId);
        await maybeAlertAfterAudit(env, "quick_pin.create", `5-Min-PIN von ${admin.user.email}: ${label}`);
        return new Response(null, {
          status: 302,
          headers: {
            Location: `/schnell-pin?id=${encodeURIComponent(created.id)}&flash=${encodeURIComponent("PIN erzeugt.")}`,
          },
        });
      } catch (e) {
        if (e instanceof AuditWriteError) {
          return renderQuickPinList(undefined, { type: "err", msg: "Audit-Fehler — PIN nicht erzeugt." });
        }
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
      await appendAuditOrFail(env, {
        actorAdminId: admin.user.id,
        actorEmail: admin.user.email,
        action: "quick_pin.revoke",
        targetType: "quick_pin",
        targetId: id,
        result: "ok",
        request: requestCtx,
      });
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
    return html(renderCalendar(y, m, bookings, list, env, admin.user));
  }

  if (path === "/buchungen/neu") {
    if (method === "GET") return html(renderNewBooking(undefined, admin.user));
    if (method === "POST") {
      const form = await readForm(request);
      const result = await svc.create(
        {
          guestName: (form.get("guest_name") ?? "").trim(),
          guestEmail: (form.get("guest_email") ?? "").trim(),
          arrivalDate: form.get("arrival_date") ?? "",
          departureDate: form.get("departure_date") ?? "",
          createdBy: admin.user.email,
        },
        { sendMail: true },
      );
      if (!result.ok) {
        return html(
          renderNewBooking({ type: "err", msg: result.message }, admin.user),
          result.reason === "overlap" ? 409 : 400,
        );
      }
      await appendAuditOrFail(env, {
        actorAdminId: admin.user.id,
        actorEmail: admin.user.email,
        action: "booking.create",
        targetType: "booking",
        targetId: result.booking.id,
        result: "ok",
        request: requestCtx,
      });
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
    if (pin) {
      await appendAuditOrFail(env, {
        actorAdminId: admin.user.id,
        actorEmail: admin.user.email,
        action: "pin.view",
        targetType: "booking",
        targetId: booking.id,
        result: "ok",
        request: requestCtx,
      });
    }
    const flashMsg = url.searchParams.get("flash");
    const flash = flashMsg ? { type: "ok", msg: flashMsg } : undefined;
    return html(renderBookingDetail(booking, pin, null, flash, admin.user));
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
      await appendAuditOrFail(env, {
        actorAdminId: admin.user.id,
        actorEmail: admin.user.email,
        action: "booking.sync_retry",
        targetType: "booking",
        targetId: retryId,
        result: booking.sync_status === "ok" ? "ok" : "error",
        metadata: { sync_status: booking.sync_status },
        request: requestCtx,
      });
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
      await appendAuditOrFail(env, {
        actorAdminId: admin.user.id,
        actorEmail: admin.user.email,
        action: "booking.mail_resend",
        targetType: "booking",
        targetId: resendId,
        result: mail.sent ? "ok" : "error",
        request: requestCtx,
      });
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
      await appendAuditOrFail(env, {
        actorAdminId: admin.user.id,
        actorEmail: admin.user.email,
        action: "booking.update_dates",
        targetType: "booking",
        targetId: datesId,
        result: res.ok ? "ok" : "error",
        request: requestCtx,
      });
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
      await appendAuditOrFail(env, {
        actorAdminId: admin.user.id,
        actorEmail: admin.user.email,
        action: "booking.update_guest",
        targetType: "booking",
        targetId: guestId,
        result: "ok",
        request: requestCtx,
      });
      return new Response(null, {
        status: 302,
        headers: { Location: `/buchungen/${guestId}?flash=Gast+aktualisiert` },
      });
    }

    const cancelId = idFromPath("/cancel");
    if (cancelId) {
      try {
        await appendAuditLog(env, {
          actorAdminId: admin.user.id,
          actorEmail: admin.user.email,
          action: "booking.cancel",
          targetType: "booking",
          targetId: cancelId,
          result: "ok",
          request: requestCtx,
        });
        await svc.cancel(cancelId, true);
        return new Response(null, {
          status: 302,
          headers: { Location: `/buchungen/${cancelId}?flash=Storniert` },
        });
      } catch (e) {
        if (e instanceof AuditWriteError) {
          return html("Storno abgebrochen (Audit-Fehler).", 503);
        }
        throw e;
      }
    }
  }

  if (path === "/admin/unifi" && method === "GET") {
    const client = new UnifiClient(env);
    try {
      const doors = await client.listDoors();
      await appendAuditOrFail(env, {
        actorAdminId: admin.user.id,
        actorEmail: admin.user.email,
        action: "unifi.diagnose",
        targetType: "system",
        result: "ok",
        request: requestCtx,
      });
      return html(renderUnifiDiagnose(doors, null, getUniFiMode(env), admin.user));
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Fehler";
      await appendAuditOrFail(env, {
        actorAdminId: admin.user.id,
        actorEmail: admin.user.email,
        action: "unifi.diagnose",
        targetType: "system",
        result: "error",
        metadata: { message: msg },
        request: requestCtx,
      });
      return html(renderUnifiDiagnose(null, msg, getUniFiMode(env), admin.user));
    }
  }

  return html("<p>Seite nicht gefunden.</p>", 404);
}

function mapDeniedAction(perm: Permission): Parameters<typeof appendAuditLog>[1]["action"] {
  if (perm === "quick_pin") return "quick_pin.create";
  if (perm === "admin_manage") return "admin.create";
  if (perm === "audit_read" || perm === "audit_export") return "audit.export";
  if (perm === "unifi_diagnose") return "unifi.diagnose";
  return "auth.login.denied";
}