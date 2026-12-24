import { eq } from "drizzle-orm";
import { db, rootDb, schema, getPool, withUser } from "@/db";
import { getBoss, Q } from "@/core/queue";
import { handlers, tick } from "@/core/jobs";

/** Long-running worker (VPS / Docker). For free serverless hosting see src/worker/once.ts. */
async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  const boss = await getBoss("worker");
  const users = () => rootDb().select({ id: schema.users.id }).from(schema.users);
  for (const u of await users()) {
    await withUser(u.id, () => db.update(schema.searchRuns).set({ status: "interrupted", finishedAt: new Date() }).where(eq(schema.searchRuns.status, "running")));
  }
  await boss.schedule(Q.tick, "* * * * *", {}, { tz: "UTC" });
  // Every minute: for each account whose search is due, queue a search in that account's context.
  await boss.work(Q.tick, async () => {
    for (const u of await users()) {
      if (await withUser(u.id, () => tick())) await boss.send(Q.search, { trigger: "schedule", userId: u.id }, { singletonKey: `search:${u.id}`, retryLimit: 1 });
    }
  });
  // Every job carries the user it belongs to (core/queue.ts dispatch adds it) and runs as that user.
  for (const name of [Q.search, Q.scoreAi, Q.materials, Q.submit]) {
    await boss.work<Record<string, unknown>>(name, async ([job]) => {
      const data = job.data ?? {};
      if (typeof data.userId !== "string") { console.error(`job ${name} without userId skipped`); return; }
      await withUser(data.userId, () => handlers[name](data));
    });
  }
  console.log("worker started");
  const stop = async (sig: string) => {
    console.log(`received ${sig}, stopping`);
    await boss.stop({ graceful: true, timeout: 30000 } as never).catch(() => undefined);
    await getPool().end().catch(() => undefined);
    process.exit(0);
  };
  process.on("SIGTERM", () => void stop("SIGTERM"));
  process.on("SIGINT", () => void stop("SIGINT"));
}

main().catch((e) => { console.error("worker failed to start", e); process.exit(1); });
