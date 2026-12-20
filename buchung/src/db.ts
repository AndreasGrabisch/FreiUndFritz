import { OVERLAP_SQL } from "./overlap.ts";

export type BookingStatus = "confirmed" | "cancelled";
export type SyncStatus = "ok" | "pending" | "error";

export interface Booking {
  id: string;
  guest_name: string;
  guest_email: string;
  arrival_date: string;
  departure_date: string;
  starts_at: number;
  ends_at: number;
  status: BookingStatus;
  unifi_visitor_id: string | null;
  pin_ciphertext: string | null;
  sync_status: SyncStatus;
  last_error: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export function newBookingId(): string {
  return crypto.randomUUID();
}

export function rowToBooking(row: Record<string, unknown>): Booking {
  return {
    id: String(row.id),
    guest_name: String(row.guest_name),
    guest_email: String(row.guest_email),
    arrival_date: String(row.arrival_date),
    departure_date: String(row.departure_date),
    starts_at: Number(row.starts_at),
    ends_at: Number(row.ends_at),
    status: row.status as BookingStatus,
    unifi_visitor_id: row.unifi_visitor_id != null ? String(row.unifi_visitor_id) : null,
    pin_ciphertext: row.pin_ciphertext != null ? String(row.pin_ciphertext) : null,
    sync_status: row.sync_status as SyncStatus,
    last_error: row.last_error != null ? String(row.last_error) : null,
    created_by: String(row.created_by),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export async function getBooking(db: D1Database, id: string): Promise<Booking | null> {
  const row = await db.prepare("SELECT * FROM bookings WHERE id = ?").bind(id).first();
  return row ? rowToBooking(row as Record<string, unknown>) : null;
}

export async function listUpcomingBookings(db: D1Database, fromDate: string): Promise<Booking[]> {
  const res = await db
    .prepare(
      `SELECT * FROM bookings
       WHERE status = 'confirmed' AND departure_date >= ?
       ORDER BY arrival_date ASC`,
    )
    .bind(fromDate)
    .all();
  return (res.results ?? []).map((r) => rowToBooking(r as Record<string, unknown>));
}

export async function listBookingsInMonth(
  db: D1Database,
  year: number,
  month: number,
): Promise<Booking[]> {
  const start = `${year}-${String(month).padStart(2, "0")}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const end = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  const res = await db
    .prepare(
      `SELECT * FROM bookings
       WHERE status = 'confirmed'
         AND arrival_date <= ?
         AND departure_date >= ?
       ORDER BY arrival_date`,
    )
    .bind(end, start)
    .all();
  return (res.results ?? []).map((r) => rowToBooking(r as Record<string, unknown>));
}

export interface CreateBookingInput {
  id: string;
  guestName: string;
  guestEmail: string;
  arrivalDate: string;
  departureDate: string;
  startsAt: number;
  endsAt: number;
  createdBy: string;
  nowIso: string;
}

export type CreateBookingResult = "created" | "overlap" | "error";

export async function createBookingAtomic(
  db: D1Database,
  input: CreateBookingInput,
): Promise<CreateBookingResult> {
  const stmt = db.prepare(`
    INSERT INTO bookings (
      id, guest_name, guest_email, arrival_date, departure_date,
      starts_at, ends_at, status, sync_status, created_by, created_at, updated_at
    )
    SELECT ?, ?, ?, ?, ?, ?, ?, 'confirmed', 'pending', ?, ?, ?
    WHERE NOT EXISTS (
      SELECT 1 FROM bookings
      WHERE ${OVERLAP_SQL}
    )
  `);
  const result = await stmt
    .bind(
      input.id,
      input.guestName,
      input.guestEmail,
      input.arrivalDate,
      input.departureDate,
      input.startsAt,
      input.endsAt,
      input.createdBy,
      input.nowIso,
      input.nowIso,
      input.departureDate,
      input.arrivalDate,
    )
    .run();
  if (result.success && (result.meta.changes ?? 0) > 0) return "created";
  if (result.success && (result.meta.changes ?? 0) === 0) return "overlap";
  return "error";
}

export async function updateBookingDatesAtomic(
  db: D1Database,
  id: string,
  arrivalDate: string,
  departureDate: string,
  startsAt: number,
  endsAt: number,
  nowIso: string,
): Promise<"updated" | "overlap" | "not_found"> {
  const stmt = db.prepare(`
    UPDATE bookings SET
      arrival_date = ?,
      departure_date = ?,
      starts_at = ?,
      ends_at = ?,
      updated_at = ?
    WHERE id = ?
      AND status = 'confirmed'
      AND NOT EXISTS (
        SELECT 1 FROM bookings
        WHERE ${OVERLAP_SQL} AND id != ?
      )
  `);
  const result = await stmt
    .bind(
      arrivalDate,
      departureDate,
      startsAt,
      endsAt,
      nowIso,
      id,
      departureDate,
      arrivalDate,
      id,
    )
    .run();
  if ((result.meta.changes ?? 0) > 0) return "updated";
  const exists = await getBooking(db, id);
  if (!exists) return "not_found";
  return "overlap";
}

export async function updateGuest(
  db: D1Database,
  id: string,
  guestName: string,
  guestEmail: string,
  nowIso: string,
): Promise<void> {
  await db
    .prepare(
      `UPDATE bookings SET guest_name = ?, guest_email = ?, updated_at = ? WHERE id = ?`,
    )
    .bind(guestName, guestEmail, nowIso, id)
    .run();
}

export async function updateSyncState(
  db: D1Database,
  id: string,
  fields: {
    sync_status: SyncStatus;
    last_error?: string | null;
    unifi_visitor_id?: string | null;
    pin_ciphertext?: string | null;
  },
  nowIso: string,
): Promise<void> {
  await db
    .prepare(
      `UPDATE bookings SET
        sync_status = ?,
        last_error = ?,
        unifi_visitor_id = COALESCE(?, unifi_visitor_id),
        pin_ciphertext = COALESCE(?, pin_ciphertext),
        updated_at = ?
       WHERE id = ?`,
    )
    .bind(
      fields.sync_status,
      fields.last_error ?? null,
      fields.unifi_visitor_id ?? null,
      fields.pin_ciphertext ?? null,
      nowIso,
      id,
    )
    .run();
}

export async function cancelBooking(db: D1Database, id: string, nowIso: string): Promise<void> {
  await db
    .prepare(
      `UPDATE bookings SET status = 'cancelled', updated_at = ?, sync_status = 'pending' WHERE id = ?`,
    )
    .bind(nowIso, id)
    .run();
}

export async function listExpiredVisitors(db: D1Database, nowUnix: number): Promise<Booking[]> {
  const res = await db
    .prepare(
      `SELECT * FROM bookings
       WHERE status = 'confirmed'
         AND unifi_visitor_id IS NOT NULL
         AND ends_at < ?`,
    )
    .bind(nowUnix)
    .all();
  return (res.results ?? []).map((r) => rowToBooking(r as Record<string, unknown>));
}

export async function listSyncErrors(db: D1Database): Promise<Booking[]> {
  const res = await db
    .prepare(
      `SELECT * FROM bookings
       WHERE sync_status = 'error' AND status != 'cancelled'
       ORDER BY updated_at ASC`,
    )
    .all();
  return (res.results ?? []).map((r) => rowToBooking(r as Record<string, unknown>));
}