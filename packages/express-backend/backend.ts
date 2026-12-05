import cors from "cors";
import express, { type Response } from "express";
import { pathToFileURL } from "node:url";
import { ApiError, errorCodeOf } from "./services/api-errors.js";
import {
  BODY_LIMIT,
  REQUEST_ID_HEADER,
  consoleLog,
  corsOrigins,
  errorHandler,
  notFound,
  requestLogger,
  requireAuth,
  supabaseAuthentication,
  type AuthedRequest,
  type AuthenticateToken,
  type Log,
} from "./services/http.js";
import * as menu from "./services/menu-service.js";
import * as recommendations from "./services/recommendation-service.js";
import * as svc from "./services/user-service.js";
import * as v from "./services/validators.js";

export interface AppDependencies {
  authenticateToken?: AuthenticateToken;
  log?: Log;
}

export function createApp(dependencies: AppDependencies = {}) {
  const log = dependencies.log ?? consoleLog;
  const auth = requireAuth(dependencies.authenticateToken ?? supabaseAuthentication);
  const jsonBody = express.json({ limit: BODY_LIMIT });

  const app = express();
  app.disable("x-powered-by");
  app.use(requestLogger(log));
  app.use(
    cors({
      origin: corsOrigins(process.env.CORS_ORIGIN),
      exposedHeaders: [REQUEST_ID_HEADER],
    }),
  );

  // Every /api route: check the token first, so bodies from strangers are never parsed.
  // A handler returns the JSON body, or sends the response itself and returns undefined.
  const route = (
    method: "get" | "post" | "put" | "patch" | "delete",
    path: `/api/${string}`,
    handler: (req: AuthedRequest, res: Response) => unknown,
  ) =>
    app[method](path, auth, jsonBody, async (req, res) => {
      const body = await handler(req as unknown as AuthedRequest, res);
      if (body !== undefined) res.json(body);
    });

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  route("get", "/api/profile", (req) => svc.getProfile(req.db, req.userId));
  route("patch", "/api/profile", (req) =>
    svc.updateProfile(req.db, req.userId, v.parseProfileUpdate(req.body)),
  );

  route("get", "/api/goals", (req) => svc.getGoals(req.db, req.userId));
  route("put", "/api/goals", (req) =>
    svc.upsertGoals(req.db, req.userId, v.parseGoals(req.body)),
  );
  // The database function takes the user from the access token (auth.uid()).
  route("post", "/api/onboarding/complete", (req) =>
    svc.completeOnboarding(req.db, v.parseOnboarding(req.body)),
  );

  route("get", "/api/preferences", (req) => svc.getPreferences(req.db, req.userId));
  route("put", "/api/preferences", (req) =>
    svc.upsertPreferences(req.db, req.userId, v.parsePreferences(req.body)),
  );

  route("get", "/api/locations", (req) => svc.listLocations(req.db));
  // Full imported campus menu: every item with its latest price per location, plus combos.
  // ?open_now=true drops offerings at closed locations (unknown hours stay, with open_status "unknown").
  route("get", "/api/menu", (req) => menu.getMenu(req.db, v.parseMenuQuery(req.query)));

  // Per-meal targets and budget, and the optimizer's top locations (see recommendation-service.ts).
  const recommendationOptions = (req: AuthedRequest) => {
    const query = v.parseRecommendationQuery(req.query);
    return { ...query, limit: query.limit ?? 3, at: new Date() };
  };
  route("get", "/api/meal-targets", (req) =>
    recommendations.getMealTargets(req.db, req.userId, recommendationOptions(req)),
  );
  route("get", "/api/recommendations", (req) =>
    recommendations.getRecommendations(req.db, req.userId, recommendationOptions(req)),
  );

  route("get", "/api/menu-offerings", (req) =>
    svc.listOfferings(req.db, v.parseOfferingsQuery(req.query)),
  );

  route("get", "/api/dashboard", (req) => {
    const query = v.parseDashboardQuery(req.query);
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfWeek = new Date(startOfDay);
    startOfWeek.setDate(startOfDay.getDate() - ((startOfDay.getDay() + 6) % 7));
    return svc.getDashboard(req.db, req.userId, {
      dayStart: query.dayStart ?? startOfDay.toISOString(),
      weekStart: query.weekStart ?? startOfWeek.toISOString(),
    });
  });

  route("get", "/api/meal-logs", (req) =>
    svc.listMealLogs(req.db, req.userId, v.parseMealLogQuery(req.query)),
  );
  route("post", "/api/meal-logs", async (req, res) => {
    const meal = v.parseMealLog(req.body);
    res.status(201).json(await svc.createMealLog(req.db, req.userId, meal));
  });
  route("delete", "/api/meal-logs/:logId", async (req, res) => {
    const logId = v.uuid(req.params.logId, "logId");
    if (!(await svc.deleteMealLog(req.db, req.userId, logId))) {
      throw new ApiError("not_found", "Meal log not found");
    }
    res.status(204).end();
  });

  route("get", "/api/saved-meals", (req) => svc.listSavedMeals(req.db, req.userId));
  route("put", "/api/saved-meals/:mealId", async (req) => {
    const mealId = v.uuid(req.params.mealId, "mealId");
    try {
      return await svc.saveMeal(req.db, req.userId, mealId);
    } catch (error) {
      // Foreign key on saved_meals.meal_id: there is no such meal.
      const { message } = error as { message?: string };
      if (errorCodeOf(error) === "23503" && message?.includes("meal_id")) {
        throw new ApiError("not_found", "Meal not found");
      }
      throw error;
    }
  });
  route("delete", "/api/saved-meals/:mealId", async (req, res) => {
    await svc.unsaveMeal(req.db, req.userId, v.uuid(req.params.mealId, "mealId"));
    res.status(204).end();
  });

  // Anything else under /api still needs a token before it 404s.
  app.use("/api", auth);
  app.use(notFound);
  app.use(errorHandler(log));
  return app;
}

const entryPoint = process.argv[1]
  ? pathToFileURL(process.argv[1]).href
  : undefined;
if (entryPoint === import.meta.url) {
  const port = Number(process.env.PORT ?? 8000);
  createApp().listen(port, () => console.log(`Backend listening on port ${port}`));
}
