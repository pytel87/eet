// Creates (or resets the password of) the two accounts. Sign-up is disabled in the app.
// Usage: pnpm db:seed   (reads SEED_USER_{A,B}_{EMAIL,NAME,PASSWORD})
import { config } from "dotenv";
config({ path: [".env.local", ".env"], quiet: true });
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { account, user } from "../db/schema";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const db = drizzle(pool);

for (const key of ["A", "B"]) {
  const email = process.env[`SEED_USER_${key}_EMAIL`]?.trim().toLowerCase();
  const name = process.env[`SEED_USER_${key}_NAME`]?.trim();
  const password = process.env[`SEED_USER_${key}_PASSWORD`];
  if (!email || !name || !password) {
    console.error(`SEED_USER_${key}_EMAIL / _NAME / _PASSWORD must be set`);
    process.exit(1);
  }
  if (password.length < 10) {
    console.error(`SEED_USER_${key}_PASSWORD must have at least 10 characters`);
    process.exit(1);
  }
  const hash = await hashPassword(password);
  const [existing] = await db.select().from(user).where(eq(user.email, email));
  const userId = existing?.id ?? randomUUID();
  if (existing) {
    await db.update(user).set({ name, updatedAt: new Date() }).where(eq(user.id, userId));
  } else {
    await db.insert(user).values({ id: userId, email, name, emailVerified: true });
  }
  const [acc] = await db
    .select()
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, "credential")));
  if (acc) await db.update(account).set({ password: hash, updatedAt: new Date() }).where(eq(account.id, acc.id));
  else await db.insert(account).values({ id: randomUUID(), userId, accountId: userId, providerId: "credential", password: hash });
  console.log(`${existing ? "Updated" : "Created"} ${email} (${name})`);
}
await pool.end();
