import { randomUUID } from "node:crypto";
import type { ErrorRequestHandler, Request, RequestHandler } from "express";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ApiError,
  errorBody,
  errorCodeOf,
  internalError,
  toApiError,
} from "./api-errors.js";
import { createUserClient } from "./supabase.js";

// Express plumbing shared by every route: configuration, logging, authentication and errors.

export const BODY_LIMIT = "32kb";
export const REQUEST_ID_HEADER = "X-Request-Id";
export const DEFAULT_CORS_ORIGINS = ["http://localhost:5173"];

// CORS_ORIGIN is a comma-separated list of browser origins; blank means the dev default.
export function corsOrigins(value: string | undefined): string[] {
  const origins = (value ?? "")
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  return origins.length ? origins : DEFAULT_CORS_ORIGINS;
}

// ---------- Logging (one JSON object per line, ready for CloudWatch) ----------

export interface LogEntry {
  level: "info" | "warn" | "error";
  msg: string;
  request_id: string;
  [field: string]: unknown;
}

export type Log = (entry: LogEntry) => void;

export const consoleLog: Log = (entry) => {
  const line = JSON.stringify({ time: new Date().toISOString(), ...entry });
  if (entry.level === "error") console.error(line);
  else console.log(line);
};

const requestIdOf = (res: { locals: Record<string, unknown> }) =>
  String(res.locals.requestId);

// The matched route pattern, never the URL: no ids, query strings, headers or bodies are logged.
const routeOf = (req: Request): string =>
  (req.route as { path?: string } | undefined)?.path ?? "unmatched";

export const requestLogger =
  (log: Log): RequestHandler =>
  (req, res, next) => {
    const started = process.hrtime.bigint();
    const requestId = randomUUID();
    res.locals.requestId = requestId;
    res.setHeader(REQUEST_ID_HEADER, requestId);
    // "close" also fires when the client goes away before the response is sent.
    res.once("close", () => {
      log({
        level: "info",
        msg: "request",
        request_id: requestId,
        method: req.method,
        route: routeOf(req),
        status: res.statusCode,
        duration_ms: Number(process.hrtime.bigint() - started) / 1e6,
        ...(res.writableFinished ? {} : { aborted: true }),
      });
    });
    next();
  };

// ---------- Authentication ----------

export interface Authenticated {
  db: SupabaseClient;
  userId: string;
}

export interface AuthedRequest extends Request, Authenticated {}

export type AuthenticateToken = (token: string) => Promise<Authenticated | null>;

// null means the token is bad. A failure to reach Supabase Auth is thrown instead, so an outage
// answers 500 rather than 401 (which makes the apps sign the user out).
export async function verifyToken(
  db: SupabaseClient,
  token: string,
): Promise<Authenticated | null> {
  const { data, error } = await db.auth.getUser(token);
  if (error) {
    const status = error.status;
    if (!status || status === 429 || status >= 500) throw error;
    return null;
  }
  return data.user ? { db, userId: data.user.id } : null;
}

export const supabaseAuthentication: AuthenticateToken = (token) =>
  verifyToken(createUserClient(token), token);

// Verifies the access token and attaches a user-scoped client (RLS applies). Handlers take the
// user id from here and nowhere else.
export const requireAuth =
  (authenticate: AuthenticateToken): RequestHandler =>
  async (req, _res, next) => {
    const token = /^Bearer\s+(\S+)\s*$/i.exec(req.headers.authorization ?? "")?.[1];
    if (!token) throw new ApiError("unauthorized", "Missing access token");
    const authenticated = await authenticate(token);
    if (!authenticated) {
      throw new ApiError("unauthorized", "Invalid or expired access token");
    }
    Object.assign(req, { db: authenticated.db, userId: authenticated.userId });
    next();
  };

// ---------- Errors ----------

export const notFound: RequestHandler = () => {
  throw new ApiError("not_found", "No such endpoint");
};

// Name, message, code and stack only: database "details" and "hint" can quote row values.
function describe(error: unknown) {
  const { name, message, stack } = (error ?? {}) as Partial<Error>;
  return { name, message: message ?? String(error), code: errorCodeOf(error), stack };
}

export const errorHandler =
  (log: Log): ErrorRequestHandler =>
  (error, _req, res, next) => {
    const known = toApiError(error);
    const requestId = requestIdOf(res);
    if (!known) {
      log({ level: "error", msg: "unhandled error", request_id: requestId, error: describe(error) });
    } else if (errorCodeOf(error) && !(error instanceof ApiError)) {
      // The database refused something the validators let through.
      log({ level: "warn", msg: "database error", request_id: requestId, db_code: errorCodeOf(error) });
    }
    // Too late for an error response; let Express drop the connection.
    if (res.headersSent) {
      next(error);
      return;
    }
    const apiError = known ?? internalError();
    res.status(apiError.status).json(errorBody(apiError));
  };
