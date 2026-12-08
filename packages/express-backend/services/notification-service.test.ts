import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AddressInfo } from "node:net";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PACE_WARNING_TITLE, zonedClock } from "@csc-3100-ama/shared";
import { createApp } from "../backend.js";
import {
  planNotifications,
  syncNotifications,
  updateNotification,
  type OpenNotification,
} from "./notification-service.js";

type Row = Record<string, unknown>;
const LA = "America/Los_Angeles";
const DAY = 86_400_000;
const USER = "user-a";

// Monday Apr 26 2027, 12:00 in California: 30 days left in a Jan 25 - May 25 period.
const NOW = new Date("2027-04-26T19:00:00Z");
const PERIOD = { budget_start_date: "2027-01-25", budget_end_date: "2027-05-25" };
// $70 of Dining Dollars over the 7 days before today: $10/day, so $300 lasts exactly through May 25.
const WEEK_LOGS: Row[] = [
  { eaten_at: "2027-04-19T19:00:00Z", dining_dollars_charged: 20 },
  { eaten_at: "2027-04-21T19:00:00Z", dining_dollars_charged: 25 },
  { eaten_at: "2027-04-25T19:00:00Z", dining_dollars_charged: 25 },
];
const REMINDERS = {
  meal_reminder_days: ["mon", "tue", "wed", "thu", "fri"],
  breakfast_reminder: "08:00",
  lunch_reminder: "12:00",
  dinner_reminder: "18:00",
};

const plan = (overrides: Partial<Parameters<typeof planNotifications>[0]> = {}) =>
  planNotifications({
    now: NOW,
    timeZone: LA,
    profile: { dining_dollars_balance: 150, ...PERIOD },
    preferences: { budget_alerts_enabled: true },
    logs: WEEK_LOGS,
    open: [],
    lastPaceDismissedAt: null,
    ...overrides,
  });

describe("planNotifications: spending pace", () => {
  it("adds one warning when falling behind, labeled as a tracked estimate", () => {
    const result = plan();
    assert.equal(result.budget.kind, "warning");
    assert.equal(result.insert.length, 1);
    const [warning] = result.insert;
    assert.equal(warning?.kind, "budget_pace");
    assert.equal(warning?.dedupe_key, "budget_pace");
    assert.equal(warning?.title, PACE_WARNING_TITLE);
    assert.equal(warning?.action, "budget");
    assert.match(warning?.body ?? "", /tracked balance/);
    assert.match(warning?.body ?? "", /not your official Cal Poly account/);
    assert.doesNotMatch(warning?.body ?? "", /checked your (Cal Poly )?account/i);
  });

  it("doesn't add another while one is open (even dismissed), but refreshes its numbers", () => {
    const body = plan().insert[0]?.body ?? "";
    const open: OpenNotification[] = [{ id: "n1", kind: "budget_pace", dedupe_key: "budget_pace", body }];
    assert.deepEqual(plan({ open }), { ...plan({ open }), insert: [], update: [], resolve: [] });
    const lower = plan({ open, profile: { dining_dollars_balance: 120, ...PERIOD } });
    assert.deepEqual(lower.insert, []);
    assert.equal(lower.update[0]?.id, "n1");
    assert.match(lower.update[0]?.body ?? "", /\$120\.00/);
  });

  it("comes back no sooner than 3 days after a dismissal", () => {
    const at = (ms: number) => new Date(NOW.getTime() - ms).toISOString();
    assert.equal(plan({ lastPaceDismissedAt: at(3 * DAY - 1) }).insert.length, 0);
    assert.equal(plan({ lastPaceDismissedAt: at(3 * DAY) }).insert.length, 1);
  });

  it("resolves the open warning once it no longer applies", () => {
    const open: OpenNotification[] = [{ id: "n1", kind: "budget_pace", dedupe_key: "budget_pace", body: "x" }];
    const cases: Partial<Parameters<typeof planNotifications>[0]>[] = [
      { profile: { dining_dollars_balance: 300, ...PERIOD } }, // balance raised: back on pace
      { profile: { dining_dollars_balance: 150 } }, // dates removed
      { profile: { dining_dollars_balance: 0, ...PERIOD } }, // nothing left to pace
      { logs: WEEK_LOGS.slice(1) }, // a log deleted: too few logs for an estimate
      { preferences: { budget_alerts_enabled: false } }, // alerts turned off
    ];
    for (const overrides of cases) {
      const result = plan({ open, ...overrides });
      assert.deepEqual(result.resolve, ["n1"], JSON.stringify(overrides));
      assert.deepEqual(result.insert, []);
    }
  });

  it("recalculates from the current balance, logs and dates", () => {
    const onPace = { dining_dollars_balance: 300, ...PERIOD };
    assert.equal(plan({ profile: onPace }).budget.kind, "on_pace");
    // A new $10 log today lowers the balance but is added back: still on pace.
    const logged = plan({
      profile: { ...onPace, dining_dollars_balance: 290 },
      logs: [...WEEK_LOGS, { eaten_at: "2027-04-26T18:00:00Z", dining_dollars_charged: 10 }],
    });
    assert.equal(logged.budget.kind, "on_pace");
    // A later end date with the same balance falls behind.
    assert.equal(plan({ profile: { ...onPace, budget_end_date: "2027-06-10" } }).budget.kind, "warning");
  });

  it("gives a status instead of a forecast before the period's first week is over", () => {
    const result = plan({ now: new Date("2027-01-28T19:00:00Z") });
    assert.equal(result.budget.kind, "too_early");
    assert.deepEqual(result.insert, []);
  });
});

describe("planNotifications: meal reminders", () => {
  const withReminders = (overrides: Partial<Parameters<typeof planNotifications>[0]> = {}) =>
    plan({ profile: null, preferences: { budget_alerts_enabled: true, ...REMINDERS }, ...overrides });

  it("adds the due reminder once, keyed by slot and local date", () => {
    const result = withReminders();
    assert.deepEqual(
      result.insert.map((n) => [n.kind, n.dedupe_key, n.title, n.action]),
      [["meal_reminder", "meal_reminder:lunch:2027-04-26", "Lunch reminder", "log_meal"]],
    );
    const open: OpenNotification[] = [{ id: "r1", kind: "meal_reminder", dedupe_key: "meal_reminder:lunch:2027-04-26", body: "" }];
    assert.deepEqual(withReminders({ open }).insert, []);
    assert.deepEqual(withReminders({ open }).resolve, []);
  });

  it("resolves a reminder once its meal is logged, its time has passed, or reminders are off", () => {
    const open: OpenNotification[] = [{ id: "r1", kind: "meal_reminder", dedupe_key: "meal_reminder:lunch:2027-04-26", body: "" }];
    // A meal logged before the reminder's time doesn't count; one at or after it does.
    const earlier = { eaten_at: "2027-04-26T18:30:00Z", dining_dollars_charged: 0 }; // 11:30 local
    assert.deepEqual(withReminders({ open, logs: [earlier] }).resolve, []);
    const lunchLog = { eaten_at: "2027-04-26T19:00:00Z", dining_dollars_charged: 0 }; // 12:00 local
    assert.deepEqual(withReminders({ open, logs: [lunchLog] }).resolve, ["r1"]);
    assert.deepEqual(withReminders({ open, logs: [lunchLog] }).insert, []);
    assert.deepEqual(withReminders({ open, now: new Date("2027-04-27T01:00:00Z") }).resolve, ["r1"]); // 18:00: dinner
    assert.deepEqual(withReminders({ open, preferences: { budget_alerts_enabled: true } }).resolve, ["r1"]);
  });

  it("uses the student's local day: an evening log counts for that evening, not the next UTC day", () => {
    const evening = new Date("2027-04-27T04:00:00Z"); // Apr 26, 21:00 in California
    const dinnerLog = { eaten_at: "2027-04-27T02:00:00Z", dining_dollars_charged: 9 }; // 19:00
    assert.deepEqual(withReminders({ now: evening, logs: [dinnerLog] }).insert, []);
    assert.equal(withReminders({ now: evening, logs: [] }).insert[0]?.dedupe_key, "meal_reminder:dinner:2027-04-26");
    // The same instant in New York is Apr 27, 00:00: a Tuesday, before any reminder.
    assert.deepEqual(withReminders({ now: evening, timeZone: "America/New_York", logs: [] }).insert, []);
  });
});

// ---------- An in-memory stand-in for the user-scoped Supabase client ----------
// Applies RLS (only the signed-in user's rows) and the notifications table's unique indexes, and
// records which tables were written.
function fakeDb(tables: Record<string, Row[]>, userId: string) {
  const writes: string[] = [];
  let seq = 0;
  const db = {
    from(table: string) {
      const rows = (tables[table] ??= []);
      const filters: ((row: Row) => boolean)[] = [];
      let op: { kind: "select" } | { kind: "insert"; row: Row } | { kind: "update"; change: Row } = { kind: "select" };
      let sort: { column: string; ascending: boolean } | null = null;
      let limit = Infinity;
      const owned = (row: Row) => (table === "profiles" ? row.id : row.user_id) === userId;
      const value = (row: Row, column: string) => row[column] ?? null;
      const run = (): { data: unknown; error: { code: string; message: string } | null } => {
        if (op.kind === "insert") {
          const row = op.row;
          if (row.user_id !== userId) return { data: null, error: { code: "42501", message: "RLS" } };
          const clash = rows.some(
            (other) =>
              other.user_id === row.user_id &&
              other.dedupe_key === row.dedupe_key &&
              (other.resolved_at == null || row.kind === "meal_reminder"),
          );
          if (clash) return { data: null, error: { code: "23505", message: "duplicate key" } };
          writes.push(table);
          seq += 1;
          rows.push({
            id: `n${seq}`,
            created_at: new Date(Date.UTC(2027, 0, 1) + seq).toISOString(),
            read_at: null,
            dismissed_at: null,
            resolved_at: null,
            ...row,
          });
          return { data: null, error: null };
        }
        const matched = rows.filter((row) => owned(row) && filters.every((test) => test(row)));
        if (op.kind === "update") {
          if (matched.length) writes.push(table);
          for (const row of matched) Object.assign(row, op.change);
          return { data: null, error: null };
        }
        if (sort) {
          const { column, ascending } = sort;
          matched.sort((a, b) => String(value(a, column)).localeCompare(String(value(b, column))) * (ascending ? 1 : -1));
        }
        return { data: matched.slice(0, limit).map((row) => ({ ...row })), error: null };
      };
      const chain = {
        select: () => chain,
        eq: (column: string, v: unknown) => (filters.push((row) => value(row, column) === v), chain),
        is: (column: string, v: unknown) => (filters.push((row) => value(row, column) === v), chain),
        not: (column: string, _op: string, v: unknown) => (filters.push((row) => value(row, column) !== v), chain),
        gte: (column: string, v: string) => (filters.push((row) => String(value(row, column)) >= v), chain),
        lte: (column: string, v: string) => (filters.push((row) => String(value(row, column)) <= v), chain),
        in: (column: string, values: unknown[]) => (filters.push((row) => values.includes(value(row, column))), chain),
        order: (column: string, options: { ascending?: boolean } = {}) => ((sort = { column, ascending: options.ascending ?? true }), chain),
        limit: (n: number) => ((limit = n), chain),
        insert: (row: Row) => ((op = { kind: "insert", row }), chain),
        update: (change: Row) => ((op = { kind: "update", change }), chain),
        maybeSingle: () => {
          const result = run();
          return Promise.resolve({ ...result, data: Array.isArray(result.data) ? (result.data[0] ?? null) : null });
        },
        then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
          Promise.resolve(run()).then(resolve, reject),
      };
      return chain;
    },
  };
  return { db: db as unknown as SupabaseClient, writes, tables };
}

const studentTables = (balance = 150): Record<string, Row[]> => ({
  profiles: [
    { id: USER, dining_dollars_balance: balance, ...PERIOD },
    { id: "user-b", dining_dollars_balance: 5, ...PERIOD },
  ],
  user_preferences: [{ user_id: USER, budget_alerts_enabled: true, ...REMINDERS }],
  meal_logs: WEEK_LOGS.map((log, i) => ({ id: `log${i}`, user_id: USER, deleted_at: null, ...log })),
  notifications: [
    {
      id: "theirs",
      user_id: "user-b",
      kind: "budget_pace",
      dedupe_key: "budget_pace",
      title: "B's warning",
      body: "B",
      action: "budget",
      created_at: "2027-04-20T00:00:00Z",
      read_at: null,
      dismissed_at: null,
      resolved_at: null,
    },
  ],
});

describe("syncNotifications", () => {
  it("is idempotent: repeated checks list the same notifications, made once", async () => {
    const { db, tables } = fakeDb(studentTables(), USER);
    const first = await syncNotifications(db, USER, LA, NOW);
    const second = await syncNotifications(db, USER, LA, new Date(NOW.getTime() + 60_000));
    assert.deepEqual(first.notifications.map((n) => n.kind).sort(), ["budget_pace", "meal_reminder"]);
    assert.deepEqual(second.notifications.map((n) => n.id), first.notifications.map((n) => n.id));
    assert.equal(tables.notifications?.filter((n) => n.user_id === USER).length, 2);
    assert.equal(first.budget.kind, "warning");
  });

  it("only reads and writes the student's own notifications, and never changes the balance or logs", async () => {
    const { db, writes, tables } = fakeDb(studentTables(), USER);
    const result = await syncNotifications(db, USER, LA, NOW);
    assert.ok(result.notifications.every((n) => n.title !== "B's warning"));
    assert.deepEqual([...new Set(writes)], ["notifications"]);
    assert.equal(tables.profiles?.[0]?.dining_dollars_balance, 150);
    assert.ok(tables.notifications?.filter((n) => n.user_id !== "user-b").every((n) => n.user_id === USER));
    await assert.rejects(updateNotification(db, USER, "theirs", { dismissed: true }), /Notification not found/);
    assert.equal(tables.notifications?.find((n) => n.id === "theirs")?.dismissed_at, null);
  });

  it("dismissal: hidden, not repeated while the condition persists, back after it clears, recrosses and 3 days pass", async () => {
    const { db, tables } = fakeDb(studentTables(), USER);
    // More logs, so the 7-day window still has 3 charges three days from now.
    for (const day of [22, 23, 24]) {
      tables.meal_logs?.push({ id: `extra${day}`, user_id: USER, deleted_at: null, eaten_at: `2027-04-${day}T19:00:00Z`, dining_dollars_charged: 10 });
    }
    const warning = () => tables.notifications?.filter((n) => n.user_id === USER && n.kind === "budget_pace") ?? [];
    const visible = async (at: Date) =>
      (await syncNotifications(db, USER, LA, at)).notifications.filter((n) => n.kind === "budget_pace").length;

    assert.equal(await visible(NOW), 1);
    const id = String(warning()[0]?.id);
    await updateNotification(db, USER, id, { read: true }, NOW);
    assert.ok(warning()[0]?.read_at);
    await updateNotification(db, USER, id, { dismissed: true }, NOW);
    assert.equal(await visible(new Date(NOW.getTime() + DAY)), 0); // same condition: nothing new
    assert.equal(warning().length, 1);

    const profile = tables.profiles?.[0] as Row;
    profile.dining_dollars_balance = 400; // back on pace: resolved
    assert.equal(await visible(new Date(NOW.getTime() + DAY)), 0);
    assert.ok(warning()[0]?.resolved_at);
    profile.dining_dollars_balance = 150; // behind again, 2 days after the dismissal: still quiet
    assert.equal(await visible(new Date(NOW.getTime() + 2 * DAY)), 0);
    assert.equal(await visible(new Date(NOW.getTime() + 3 * DAY)), 1); // 3 days on: a new warning
    assert.equal(warning().length, 2);
  });

  it("doesn't remake a reminder resolved by a log that was later deleted", async () => {
    const { db, tables } = fakeDb(studentTables(300), USER);
    await syncNotifications(db, USER, LA, NOW);
    const lunchLog = { id: "lunch", user_id: USER, deleted_at: null, eaten_at: "2027-04-26T19:30:00Z", dining_dollars_charged: 9 };
    tables.meal_logs?.push(lunchLog);
    const later = new Date(NOW.getTime() + 60 * 60_000);
    assert.equal((await syncNotifications(db, USER, LA, later)).notifications.length, 0);
    lunchLog.deleted_at = "2027-04-26T20:45:00Z" as unknown as null;
    assert.equal((await syncNotifications(db, USER, LA, later)).notifications.length, 0);
    assert.equal(tables.notifications?.filter((n) => n.kind === "meal_reminder").length, 1);
  });
});

// ---------- The HTTP routes ----------

async function withServer(db: SupabaseClient, run: (url: string) => Promise<void>) {
  const app = createApp({
    authenticateToken: async (token) => (token === "valid-test-token" ? { db, userId: USER } : null),
  });
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
}

const auth = { Authorization: "Bearer valid-test-token", "Content-Type": "application/json" };

// Dates around the real current time, since the route uses the real clock.
function liveTables(): Record<string, Row[]> {
  const now = Date.now();
  const iso = (ms: number) => zonedClock(new Date(ms), LA).date;
  return {
    profiles: [{ id: USER, dining_dollars_balance: 100, budget_start_date: iso(now - 20 * DAY), budget_end_date: iso(now + 30 * DAY) }],
    user_preferences: [{ user_id: USER, budget_alerts_enabled: true, meal_reminder_days: [] }],
    meal_logs: [1, 2, 3].map((days) => ({
      id: `log${days}`,
      user_id: USER,
      deleted_at: null,
      eaten_at: new Date(now - days * DAY).toISOString(),
      dining_dollars_charged: 30,
    })),
    notifications: [],
  };
}

describe("/api/notifications", () => {
  it("requires a signed-in student and a real time zone", async () => {
    const { db } = fakeDb(liveTables(), USER);
    await withServer(db, async (url) => {
      assert.equal((await fetch(`${url}/api/notifications`)).status, 401);
      const bad = await fetch(`${url}/api/notifications?tz=Mars%2FBase`, { headers: auth });
      assert.equal(bad.status, 400);
    });
  });

  it("lists the pace warning once across reloads; PATCH marks it read or dismisses it", async () => {
    const { db } = fakeDb(liveTables(), USER);
    await withServer(db, async (url) => {
      const get = async () => {
        const response = await fetch(`${url}/api/notifications?tz=${encodeURIComponent(LA)}`, { headers: auth });
        assert.equal(response.status, 200);
        return (await response.json()) as { notifications: { id: string; kind: string; read_at: string | null }[]; budget: { kind: string } };
      };
      const first = await get();
      assert.equal(first.budget.kind, "warning");
      assert.equal(first.notifications.length, 1);
      assert.equal((await get()).notifications.length, 1);
      const id = first.notifications[0]?.id ?? "";

      const patch = (target: string, body: unknown) =>
        fetch(`${url}/api/notifications/${target}`, { method: "PATCH", headers: auth, body: JSON.stringify(body) });
      assert.equal((await patch(id, {})).status, 400);
      assert.equal((await patch(id, { read: "yes" })).status, 400);
      assert.equal((await patch("missing", { read: true })).status, 404);
      assert.equal((await patch(id, { read: true })).status, 204);
      assert.ok((await get()).notifications[0]?.read_at);
      assert.equal((await patch(id, { dismissed: true })).status, 204);
      assert.equal((await get()).notifications.length, 0);
    });
  });

  it("validates reminder settings on PUT /api/preferences", async () => {
    let saved: Row | undefined;
    const db = {
      from: () => {
        const chain = {
          upsert: (row: Row) => ((saved = row), chain),
          select: () => chain,
          single: () => Promise.resolve({ data: saved, error: null }),
        };
        return chain;
      },
    } as unknown as SupabaseClient;
    await withServer(db, async (url) => {
      const put = (body: Row) => fetch(`${url}/api/preferences`, { method: "PUT", headers: auth, body: JSON.stringify(body) });
      assert.equal((await put({ lunch_reminder: "25:00" })).status, 400);
      assert.equal((await put({ meal_reminder_days: ["someday"] })).status, 400);
      assert.equal((await put({ ...REMINDERS, lunch_reminder: "19:00" })).status, 400);
      assert.equal(saved, undefined);
      const ok = await put({ ...REMINDERS, user_id: "someone-else" });
      assert.equal(ok.status, 200);
      assert.deepEqual(saved, { user_id: USER, ...REMINDERS });
    });
  });
});
