import type { Env } from "../../src/env.ts";
import { createAdminUser } from "../../src/admin-users.ts";

export async function seedActiveAdmin(
  env: Env,
  email: string,
  role: "super_admin" | "admin" | "door_helper" = "super_admin",
): Promise<void> {
  const existing = await env.DB.prepare(
    "SELECT id FROM admin_users WHERE email = ?",
  )
    .bind(email.toLowerCase())
    .first();
  if (existing) return;
  const created = await createAdminUser(env.DB, {
    email,
    role,
    createdByAdminId: null,
  });
  await env.DB.prepare(
    `UPDATE admin_users SET status = 'active' WHERE id = ?`,
  )
    .bind(created.id)
    .run();
}