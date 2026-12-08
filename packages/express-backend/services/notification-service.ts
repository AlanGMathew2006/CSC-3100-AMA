import type { SupabaseClient } from "@supabase/supabase-js";
import {
  NO_REMINDERS,
  PACE_REAPPEAR_AFTER_MS,
  PACE_WARNING_TITLE,
  REMINDER_BODY,
  budgetPace,
  dueReminders,
  paceWarningBody,
  reminderTitle,
  zonedClock,
  type AppNotification,
  type BudgetPace,
  type NotificationAction,
  type NotificationKind,
  type NotificationsResponse,
  type ReminderSettings,
} from "@csc-3100-ama/shared";
import { fromDatabaseError, HttpError } from "./http-error.js";
import { getPreferences, getProfile, listMealLogs } from "./user-service.js";

// In-app notifications (rules in packages/shared/src/notifications.ts). Checked when the app asks
// for the list: there's no scheduler or push service, so nothing happens while the app is closed.
// Every query uses the student's user-scoped client, so RLS limits it to their own rows, and the
// user id comes from the verified session, never the request. Making notifications never changes
// the tracked balance; it only reads the profile, preferences and meal logs.

type Row = Record<string, unknown>;
type Result = { data: unknown; error: { code?: string; message: string } | null };

function unwrap<T>({ data, error }: Result, overrides?: Parameters<typeof fromDatabaseError>[1]): T {
  if (error) throw fromDatabaseError(error, overrides);
  return data as T;
}

// The history the pace rule needs (7 full local days and today), with a day to spare for any time
// zone.
const LOG_LOOKBACK_MS = 9 * 86_400_000;
export const NOTIFICATION_LIST_LIMIT = 50;

export interface NewNotification {
  kind: NotificationKind;
  dedupe_key: string;
  title: string;
  body: string;
  action: NotificationAction;
}

export interface OpenNotification {
  id: string;
  kind: NotificationKind;
  dedupe_key: string;
  body: string;
}

export interface NotificationPlan {
  insert: NewNotification[];
  update: { id: string; body: string }[];
  resolve: string[];
  budget: BudgetPace;
}

// What to change, from a snapshot (pure, so the rules are tested without a database):
// - Pace warning: when budgetPace says "warning" and no warning is open, add one, unless the last
//   one was dismissed less than PACE_REAPPEAR_AFTER_MS ago. An open warning (even dismissed) blocks
//   another, so the same condition never alerts twice; its text is refreshed when the numbers
//   change. Any other pace result resolves the open warning, so a later warning is a new crossing.
// - Meal reminders: each due reminder (dueReminders) is added once; open reminders that aren't due
//   any more (meal logged, time passed, settings changed) are resolved.
export function planNotifications({
  now,
  timeZone,
  profile,
  preferences,
  logs,
  open,
  lastPaceDismissedAt,
}: {
  now: Date;
  timeZone: string;
  profile: Row | null;
  preferences: Row | null;
  logs: Row[];
  open: OpenNotification[];
  lastPaceDismissedAt: string | null;
}): NotificationPlan {
  const clock = zonedClock(now, timeZone);
  const local = logs.map((log) => ({
    ...zonedClock(new Date(String(log.eaten_at)), timeZone),
    charged: Number(log.dining_dollars_charged ?? 0),
  }));
  const balance = profile?.dining_dollars_balance;
  const budget = budgetPace({
    enabled: preferences?.budget_alerts_enabled !== false,
    balance: balance == null ? null : Number(balance),
    start: (profile?.budget_start_date as string | null | undefined) ?? null,
    end: (profile?.budget_end_date as string | null | undefined) ?? null,
    today: clock.date,
    charges: local,
  });

  const plan: NotificationPlan = { insert: [], update: [], resolve: [], budget };
  const openPace = open.find((n) => n.kind === "budget_pace");
  if (budget.kind === "warning") {
    const body = paceWarningBody(budget);
    if (openPace) {
      if (openPace.body !== body) plan.update.push({ id: openPace.id, body });
    } else {
      const dismissed = lastPaceDismissedAt == null ? null : Date.parse(lastPaceDismissedAt);
      if (dismissed == null || now.getTime() - dismissed >= PACE_REAPPEAR_AFTER_MS) {
        plan.insert.push({ kind: "budget_pace", dedupe_key: "budget_pace", title: PACE_WARNING_TITLE, body, action: "budget" });
      }
    }
  } else if (openPace) {
    plan.resolve.push(openPace.id);
  }

  const settings: ReminderSettings = {
    meal_reminder_days: (preferences?.meal_reminder_days as ReminderSettings["meal_reminder_days"]) ?? [],
    breakfast_reminder: (preferences?.breakfast_reminder as string | null) ?? NO_REMINDERS.breakfast_reminder,
    lunch_reminder: (preferences?.lunch_reminder as string | null) ?? NO_REMINDERS.lunch_reminder,
    dinner_reminder: (preferences?.dinner_reminder as string | null) ?? NO_REMINDERS.dinner_reminder,
  };
  const due = dueReminders(settings, clock, local);
  for (const reminder of due) {
    if (!open.some((n) => n.dedupe_key === reminder.key)) {
      plan.insert.push({
        kind: "meal_reminder",
        dedupe_key: reminder.key,
        title: reminderTitle(reminder.slot),
        body: REMINDER_BODY,
        action: "log_meal",
      });
    }
  }
  for (const n of open) {
    if (n.kind === "meal_reminder" && !due.some((reminder) => reminder.key === n.dedupe_key)) {
      plan.resolve.push(n.id);
    }
  }
  return plan;
}

// Checks the conditions for now in the student's time zone, applies the plan, and lists the active
// (not dismissed or resolved) notifications, newest first. Safe to call repeatedly or at the same
// time from two tabs: the database's unique indexes turn a duplicate insert into a no-op.
export async function syncNotifications(
  db: SupabaseClient,
  userId: string,
  timeZone: string,
  now = new Date(),
): Promise<NotificationsResponse> {
  const [profile, preferences, logs, open, lastDismissed] = await Promise.all([
    getProfile(db, userId),
    getPreferences(db, userId),
    listMealLogs(db, userId, { from: new Date(now.getTime() - LOG_LOOKBACK_MS).toISOString() }),
    db
      .from("notifications")
      .select("id, kind, dedupe_key, body")
      .eq("user_id", userId)
      .is("resolved_at", null)
      .then((result) => unwrap<OpenNotification[]>(result)),
    db
      .from("notifications")
      .select("dismissed_at")
      .eq("user_id", userId)
      .eq("kind", "budget_pace")
      .not("dismissed_at", "is", null)
      .order("dismissed_at", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then((result) => unwrap<{ dismissed_at: string } | null>(result)),
  ]);

  const plan = planNotifications({
    now,
    timeZone,
    profile,
    preferences,
    logs,
    open,
    lastPaceDismissedAt: lastDismissed?.dismissed_at ?? null,
  });

  for (const notification of plan.insert) {
    const { error } = await db.from("notifications").insert({ user_id: userId, ...notification });
    // 23505: another check made it first (or this reminder was already made today).
    if (error && error.code !== "23505") throw fromDatabaseError(error);
  }
  for (const { id, body } of plan.update) {
    unwrap(await db.from("notifications").update({ body }).eq("id", id).eq("user_id", userId));
  }
  if (plan.resolve.length) {
    unwrap(
      await db
        .from("notifications")
        .update({ resolved_at: now.toISOString() })
        .in("id", plan.resolve)
        .eq("user_id", userId),
    );
  }

  const notifications = unwrap<AppNotification[]>(
    await db
      .from("notifications")
      .select("id, kind, title, body, action, created_at, read_at")
      .eq("user_id", userId)
      .is("dismissed_at", null)
      .is("resolved_at", null)
      .order("created_at", { ascending: false })
      .limit(NOTIFICATION_LIST_LIMIT),
  );
  return { notifications, budget: plan.budget };
}

// Marks one of the student's notifications read, or dismisses it (which also marks it read).
// 404 when they have no such notification.
export async function updateNotification(
  db: SupabaseClient,
  userId: string,
  id: string,
  { read, dismissed }: { read?: boolean; dismissed?: boolean },
  now = new Date(),
): Promise<void> {
  const notFound: [number, string] = [404, "Notification not found"];
  const row = unwrap<{ id: string; read_at: string | null; dismissed_at: string | null } | null>(
    await db
      .from("notifications")
      .select("id, read_at, dismissed_at")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle(),
    { "22P02": notFound },
  );
  if (!row) throw new HttpError(...notFound);
  const at = now.toISOString();
  const change: Row = {};
  if ((read || dismissed) && !row.read_at) change.read_at = at;
  if (dismissed && !row.dismissed_at) change.dismissed_at = at;
  if (Object.keys(change).length === 0) return;
  unwrap(await db.from("notifications").update(change).eq("id", id).eq("user_id", userId));
}
