import cors from "cors";
import express, {
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import type { SupabaseClient } from "@supabase/supabase-js";
import { pathToFileURL } from "node:url";
import {
  DINING_TIME_ZONE,
  budgetPeriodProblem,
  displayNameProblem,
  isValidTimeZone,
  reminderSettingsProblem,
} from "@csc-3100-ama/shared";
import { toErrorResponse } from "./services/http-error.js";
import { verifySupabaseToken, type AuthenticatedUser } from "./services/supabase.js";
import * as menu from "./services/menu-service.js";
import * as notifications from "./services/notification-service.js";
import * as recommendations from "./services/recommendation-service.js";
import * as svc from "./services/user-service.js";

interface AuthedRequest extends Request {
  db: SupabaseClient;
  userId: string;
}

export interface AppDependencies {
  authenticateToken?: (token: string) => Promise<AuthenticatedUser | null>;
}

export function createApp(dependencies: AppDependencies = {}) {
  const app = express();
  app.use(
    cors({
      origin: (process.env.CORS_ORIGIN ?? "http://localhost:5173")
        .split(",")
        .map((origin) => origin.trim()),
    }),
  );
  app.use(express.json());

  // Verifies the Supabase access token and attaches a user-scoped client (RLS applies).
  const requireAuth: RequestHandler = async (req, res, next) => {
    const token = req.headers.authorization?.replace(/^Bearer\s+/i, "");
    if (!token) {
      res.status(401).json({ error: "Missing access token" });
      return;
    }

    const authenticate = dependencies.authenticateToken ?? verifySupabaseToken;
    const authenticated = await authenticate(token);
    if (!authenticated) {
      res.status(401).json({ error: "Invalid or expired access token" });
      return;
    }
    (req as AuthedRequest).db = authenticated.db;
    (req as AuthedRequest).userId = authenticated.userId;
    next();
  };

const handle =
  (fn: (req: AuthedRequest, res: Response) => Promise<unknown> | unknown): RequestHandler =>
  (req, res, next: NextFunction) => {
    Promise.resolve(fn(req as AuthedRequest, res)).then((body) => {
      if (body !== undefined) res.json(body);
    }, next);
  };

const queryString = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

const isoDate = (value: unknown): string | undefined => {
  const text = queryString(value);
  return text && !Number.isNaN(Date.parse(text)) ? text : undefined;
};

// Optional whole-number query param within [min, max]; null means present but invalid.
const queryInt = (
  value: unknown,
  min: number,
  max: number,
): number | undefined | null => {
  if (value === undefined) return undefined;
  const text = queryString(value);
  if (!text || !/^\d+$/.test(text)) return null;
  const parsed = Number(text);
  return parsed >= min && parsed <= max ? parsed : null;
};

// Returns an error message when any listed field is present but not a non-negative number.
function invalidNumber(body: unknown, keys: string[]): string | null {
  const record = (body ?? {}) as Record<string, unknown>;
  for (const key of keys) {
    const value = record[key];
    if (value === undefined || value === null) continue;
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
      return `${key} must be a non-negative number`;
    }
  }
  return null;
}

const GOAL_KEYS = ["calories", "protein_g", "carbs_g", "fat_g"];
const PROFILE_KEYS = ["dining_dollars_balance", "daily_spending_target"];
const ONBOARDING_KEYS = [
  "dining_dollars_balance",
  "daily_spending_target",
  "calories",
  "protein_g",
  "carbs_g",
  "fat_g",
];
const MEAL_LOG_KEYS = ["price", ...GOAL_KEYS];

const validate =
  (keys: string[]): RequestHandler =>
  (req, res, next) => {
    const problem = invalidNumber(req.body, keys);
    if (problem) {
      res.status(400).json({ error: problem });
      return;
    }
    next();
  };

// The name shown in the app (profile-sections.ts): 1 to 60 characters, saved trimmed.
const validateDisplayName: RequestHandler = (req, res, next) => {
  const record = (req.body ?? {}) as Record<string, unknown>;
  if (record.display_name === undefined) {
    next();
    return;
  }
  const problem = displayNameProblem(record.display_name);
  if (problem) {
    res.status(400).json({ error: problem });
    return;
  }
  record.display_name = (record.display_name as string).trim();
  next();
};

// The Dining Dollars period fields: all three or none, real dates in order (budget-period.ts).
const validateBudgetPeriod: RequestHandler = (req, res, next) => {
  const problem = budgetPeriodProblem(req.body);
  if (problem) {
    res.status(400).json({ error: problem });
    return;
  }
  next();
};

const validateIntegers =
  (keys: string[]): RequestHandler =>
  (req, res, next) => {
    const record = (req.body ?? {}) as Record<string, unknown>;
    const invalid = keys.find(
      (key) =>
        record[key] !== undefined &&
        record[key] !== null &&
        !Number.isInteger(record[key]),
    );
    if (invalid) {
      res.status(400).json({ error: `${invalid} must be a whole number` });
      return;
    }
    next();
  };

const validateStringArrays =
  (keys: string[]): RequestHandler =>
  (req, res, next) => {
    const record = (req.body ?? {}) as Record<string, unknown>;
    const invalid = keys.find(
      (key) =>
        record[key] !== undefined &&
        (!Array.isArray(record[key]) ||
          !(record[key] as unknown[]).every(
            (value) => typeof value === "string" && value.length <= 100,
          )),
    );
    if (invalid) {
      res.status(400).json({ error: `${invalid} must be an array of strings` });
      return;
    }
    next();
  };

const validatePreferenceSettings: RequestHandler = (req, res, next) => {
  const record = (req.body ?? {}) as Record<string, unknown>;
  if (
    record.budget_alerts_enabled !== undefined &&
    typeof record.budget_alerts_enabled !== "boolean"
  ) {
    res.status(400).json({ error: "budget_alerts_enabled must be a boolean" });
    return;
  }
  if (
    record.theme !== undefined &&
    record.theme !== "light" &&
    record.theme !== "dark"
  ) {
    res.status(400).json({ error: "theme must be light or dark" });
    return;
  }
  // Meal reminder days and local times (notifications.ts); the database checks them too.
  const reminderProblem = reminderSettingsProblem(record);
  if (reminderProblem) {
    res.status(400).json({ error: reminderProblem });
    return;
  }
  next();
};

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use("/api", requireAuth);

app.get("/api/profile", handle((req) => svc.getProfile(req.db, req.userId)));
app.patch(
  "/api/profile",
  validate(PROFILE_KEYS),
  validateDisplayName,
  validateBudgetPeriod,
  handle((req) => svc.updateProfile(req.db, req.userId, req.body)),
);

app.get("/api/goals", handle((req) => svc.getGoals(req.db, req.userId)));
app.put(
  "/api/goals",
  validate(GOAL_KEYS),
  // user_goals stores whole numbers, the same rule as onboarding.
  validateIntegers(GOAL_KEYS),
  handle((req) => svc.upsertGoals(req.db, req.userId, req.body)),
);
app.post(
  "/api/onboarding/complete",
  validate(ONBOARDING_KEYS),
  validateIntegers(["calories", "protein_g", "carbs_g", "fat_g"]),
  validateStringArrays([
    "nutrition_priorities",
    "dietary_restrictions",
    "preferred_location_ids",
  ]),
  validateBudgetPeriod,
  handle((req, res) => {
    const missing = ONBOARDING_KEYS.find(
      (key) => typeof req.body?.[key] !== "number",
    );
    if (missing) {
      res.status(400).json({ error: `${missing} is required` });
      return;
    }
    return svc.completeOnboarding(req.db, req.body);
  }),
);

app.get(
  "/api/preferences",
  handle((req) => svc.getPreferences(req.db, req.userId)),
);
app.put(
  "/api/preferences",
  validateStringArrays([
    "dietary_restrictions",
    "allergens",
    "cuisine_preferences",
    "preferred_location_ids",
    "excluded_foods",
    "nutrition_priorities",
  ]),
  validatePreferenceSettings,
  handle((req) => svc.upsertPreferences(req.db, req.userId, req.body)),
);

app.get("/api/locations", handle((req) => svc.listLocations(req.db)));
// Full imported campus menu: every item with its latest price per location, plus combos.
// ?open_now=true drops offerings at closed locations (unknown hours stay, with open_status "unknown").
app.get(
  "/api/menu",
  handle((req) =>
    menu.getMenu(req.db, { openNow: queryString(req.query.open_now) === "true" }),
  ),
);
// Per-meal targets and budget, and the optimizer's top locations (see recommendation-service.ts).
const recommendationOptions = (req: AuthedRequest, res: Response) => {
  const limit = queryInt(req.query.limit, 1, 10);
  const mealsRemaining = queryInt(req.query.meals_remaining, 1, 6);
  if (limit === null || mealsRemaining === null) {
    res.status(400).json({
      error: "limit must be 1-10 and meals_remaining must be 1-6",
    });
    return null;
  }
  return {
    at: new Date(),
    limit: limit ?? 3,
    mealsRemaining,
    locationId: queryString(req.query.location_id) || undefined,
  };
};
app.get(
  "/api/meal-targets",
  handle((req, res) => {
    const options = recommendationOptions(req, res);
    return options ? recommendations.getMealTargets(req.db, req.userId, options) : undefined;
  }),
);
app.get(
  "/api/recommendations",
  handle((req, res) => {
    const options = recommendationOptions(req, res);
    return options ? recommendations.getRecommendations(req.db, req.userId, options) : undefined;
  }),
);

app.get(
  "/api/menu-offerings",
  handle((req) =>
    svc.listOfferings(req.db, {
      locationId: queryString(req.query.location_id),
      serviceDate: queryString(req.query.service_date),
    }),
  ),
);

app.get(
  "/api/dashboard",
  handle((req) => {
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfWeek = new Date(startOfDay);
    startOfWeek.setDate(startOfDay.getDate() - ((startOfDay.getDay() + 6) % 7));
    return svc.getDashboard(req.db, req.userId, {
      dayStart: isoDate(req.query.day_start) ?? startOfDay.toISOString(),
      weekStart: isoDate(req.query.week_start) ?? startOfWeek.toISOString(),
    });
  }),
);

app.get(
  "/api/meal-logs",
  handle((req) =>
    svc.listMealLogs(req.db, req.userId, {
      from: queryString(req.query.from),
      to: queryString(req.query.to),
    }),
  ),
);
app.post(
  "/api/meal-logs",
  validate(MEAL_LOG_KEYS),
  handle(async (req, res) => {
    if (typeof req.body?.name !== "string" || !req.body.name.trim()) {
      res.status(400).json({ error: "name is required" });
      return;
    }
    res.status(201).json(await svc.createMealLog(req.db, req.userId, req.body));
  }),
);
app.delete(
  "/api/meal-logs/:logId",
  handle((req) => svc.deleteMealLog(req.db, req.userId, String(req.params.logId))),
);

// In-app notifications. The app sends its IANA time zone (?tz=America/Los_Angeles) so reminders and
// "today" follow the student's local clock; without one, Cal Poly's zone is used.
app.get(
  "/api/notifications",
  handle((req, res) => {
    const tz = queryString(req.query.tz) ?? DINING_TIME_ZONE;
    if (!isValidTimeZone(tz)) {
      res.status(400).json({ error: "tz must be an IANA time zone, like America/Los_Angeles" });
      return;
    }
    return notifications.syncNotifications(req.db, req.userId, tz);
  }),
);
app.patch(
  "/api/notifications/:id",
  handle(async (req, res) => {
    const { read, dismissed } = (req.body ?? {}) as Record<string, unknown>;
    if ((read !== undefined && read !== true) || (dismissed !== undefined && dismissed !== true) || (!read && !dismissed)) {
      res.status(400).json({ error: "Send read: true or dismissed: true" });
      return;
    }
    await notifications.updateNotification(req.db, req.userId, String(req.params.id), {
      read: read === true,
      dismissed: dismissed === true,
    });
    res.status(204).end();
  }),
);

app.get(
  "/api/saved-meals",
  handle((req) => svc.listSavedMeals(req.db, req.userId)),
);
app.put(
  "/api/saved-meals/:mealId",
  handle((req) => svc.saveMeal(req.db, req.userId, String(req.params.mealId))),
);
app.delete(
  "/api/saved-meals/:mealId",
  handle(async (req, res) => {
    await svc.unsaveMeal(req.db, req.userId, String(req.params.mealId));
    res.status(204).end();
  }),
);

// Express identifies error handlers by their four-argument signature.
// Clients get only HttpError messages (or a generic one); the details stay in the server log.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const { status, message } = toErrorResponse(err);
  if (status >= 500) console.error(err);
  res.status(status).json({ error: message });
});
  return app;
}

const entryPoint = process.argv[1]
  ? pathToFileURL(process.argv[1]).href
  : undefined;
if (entryPoint === import.meta.url) {
  const port = Number(process.env.PORT ?? 8000);
  createApp().listen(port, () => console.log(`Backend listening on port ${port}`));
}
