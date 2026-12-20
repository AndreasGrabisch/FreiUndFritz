import type { Env } from "./env.ts";
import {
  cancelBooking,
  createBookingAtomic,
  getBooking,
  updateBookingDatesAtomic,
  updateGuest,
  updateSyncState,
  newBookingId,
  type Booking,
} from "./db.ts";
import { bookingUnixRange } from "./dates.ts";
import { importPinKey, encryptPin, decryptPin } from "./crypto.ts";
import { UnifiClient } from "./unifi/client.ts";
import { sendBookingMail, mailConfigured, type MailKind } from "./email.ts";

export class BookingService {
  constructor(private env: Env) {}

  private nowIso(): string {
    return new Date().toISOString();
  }

  async create(
    input: {
      guestName: string;
      guestEmail: string;
      arrivalDate: string;
      departureDate: string;
      createdBy: string;
    },
    options?: { sendMail?: boolean },
  ): Promise<
    | { ok: true; booking: Booking; mail: Awaited<ReturnType<typeof sendBookingMail>> }
    | { ok: false; reason: "overlap" | "validation"; message: string }
  > {
    let range: { startsAt: number; endsAt: number };
    try {
      range = bookingUnixRange(
        input.arrivalDate,
        input.departureDate,
        this.env.CHECK_IN_TIME ?? "15:00",
        this.env.CHECK_OUT_TIME ?? "11:00",
      );
    } catch (e) {
      return {
        ok: false,
        reason: "validation",
        message: e instanceof Error ? e.message : "Ungültiger Zeitraum",
      };
    }

    const id = newBookingId();
    const result = await createBookingAtomic(this.env.DB, {
      id,
      guestName: input.guestName,
      guestEmail: input.guestEmail,
      arrivalDate: input.arrivalDate,
      departureDate: input.departureDate,
      startsAt: range.startsAt,
      endsAt: range.endsAt,
      createdBy: input.createdBy,
      nowIso: this.nowIso(),
    });
    if (result === "overlap") {
      return { ok: false, reason: "overlap", message: "Zeitraum überschneidet sich mit einer Buchung." };
    }
    if (result !== "created") {
      return { ok: false, reason: "validation", message: "Buchung konnte nicht gespeichert werden." };
    }

    let booking = (await getBooking(this.env.DB, id))!;
    const mailKind: MailKind = "confirm";
    booking = await this.syncUnifi(booking, { sendMail: options?.sendMail ?? true, mailKind });
    const mail =
      options?.sendMail === false
        ? { sent: false, detail: "nicht angefordert" }
        : mailConfigured(this.env)
          ? { sent: booking.sync_status === "ok", detail: booking.sync_status === "ok" ? "E-Mail gesendet." : (booking.last_error ?? "Sync-Fehler") }
          : { sent: false, detail: "E-Mail deaktiviert (kein Resend konfiguriert)" };
    return { ok: true, booking, mail };
  }

  async syncUnifi(
    booking: Booking,
    options?: { sendMail?: boolean; mailKind?: MailKind; pinForMail?: string },
  ): Promise<Booking> {
    if (booking.status === "cancelled") {
      return this.cleanupCancelled(booking, options);
    }

    const client = new UnifiClient(this.env);
    try {
      const { visitorId, pin } = await client.provisionBooking(booking, {
        existingVisitorId: booking.unifi_visitor_id,
      });
      const key = await importPinKey(this.env.PIN_ENCRYPTION_KEY);
      const pinCipher = await encryptPin(key, pin);
      await updateSyncState(
        this.env.DB,
        booking.id,
        { sync_status: "ok", last_error: null, unifi_visitor_id: visitorId, pin_ciphertext: pinCipher },
        this.nowIso(),
      );
      const updated = (await getBooking(this.env.DB, booking.id))!;
      if (options?.sendMail) {
        await sendBookingMail(this.env, updated, options.mailKind ?? "confirm", pin);
      }
      return updated;
    } catch (e) {
      const msg = e instanceof Error ? e.message : "UniFi-Sync fehlgeschlagen";
      await updateSyncState(
        this.env.DB,
        booking.id,
        { sync_status: "error", last_error: msg },
        this.nowIso(),
      );
      return (await getBooking(this.env.DB, booking.id))!;
    }
  }

  private async cleanupCancelled(
    booking: Booking,
    options?: { sendMail?: boolean; mailKind?: MailKind },
  ): Promise<Booking> {
    const client = new UnifiClient(this.env);
    try {
      if (booking.unifi_visitor_id) {
        await client.deleteVisitor(booking.unifi_visitor_id);
      }
      await updateSyncState(
        this.env.DB,
        booking.id,
        { sync_status: "ok", last_error: null },
        this.nowIso(),
      );
      const updated = (await getBooking(this.env.DB, booking.id))!;
      if (options?.sendMail) {
        await sendBookingMail(this.env, updated, options.mailKind ?? "cancel");
      }
      return updated;
    } catch (e) {
      const msg = e instanceof Error ? e.message : "UniFi-Löschen fehlgeschlagen";
      await updateSyncState(
        this.env.DB,
        booking.id,
        { sync_status: "error", last_error: msg },
        this.nowIso(),
      );
      return (await getBooking(this.env.DB, booking.id))!;
    }
  }

  async updateDates(
    id: string,
    arrivalDate: string,
    departureDate: string,
    sendMail: boolean,
  ): Promise<{ ok: boolean; message: string; booking?: Booking }> {
    let range: { startsAt: number; endsAt: number };
    try {
      range = bookingUnixRange(
        arrivalDate,
        departureDate,
        this.env.CHECK_IN_TIME ?? "15:00",
        this.env.CHECK_OUT_TIME ?? "11:00",
      );
    } catch (e) {
      return { ok: false, message: e instanceof Error ? e.message : "Ungültig" };
    }
    const result = await updateBookingDatesAtomic(
      this.env.DB,
      id,
      arrivalDate,
      departureDate,
      range.startsAt,
      range.endsAt,
      this.nowIso(),
    );
    if (result === "not_found") return { ok: false, message: "Buchung nicht gefunden." };
    if (result === "overlap") return { ok: false, message: "Zeitraum überschneidet sich." };
    let booking = (await getBooking(this.env.DB, id))!;
    booking = await this.syncUnifi(booking, { sendMail, mailKind: "update" });
    return { ok: true, message: "Gespeichert.", booking };
  }

  async updateGuestInfo(
    id: string,
    guestName: string,
    guestEmail: string,
    sendMail: boolean,
  ): Promise<Booking> {
    await updateGuest(this.env.DB, id, guestName, guestEmail, this.nowIso());
    let booking = (await getBooking(this.env.DB, id))!;
    if (booking.status === "confirmed") {
      booking = await this.syncUnifi(booking, { sendMail, mailKind: "update" });
    }
    return booking;
  }

  async cancel(id: string, sendMail: boolean): Promise<Booking> {
    await cancelBooking(this.env.DB, id, this.nowIso());
    const booking = (await getBooking(this.env.DB, id))!;
    return this.cleanupCancelled(booking, { sendMail, mailKind: "cancel" });
  }

  async revealPin(booking: Booking): Promise<string | null> {
    if (!booking.pin_ciphertext) return null;
    const key = await importPinKey(this.env.PIN_ENCRYPTION_KEY);
    return decryptPin(key, booking.pin_ciphertext);
  }

  async resendMail(booking: Booking): Promise<Awaited<ReturnType<typeof sendBookingMail>>> {
    const pin = await this.revealPin(booking);
    if (!pin) return { sent: false, detail: "Kein PIN gespeichert." };
    return sendBookingMail(this.env, booking, "confirm", pin);
  }
}