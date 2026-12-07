// Errors the API may show to clients. Anything else becomes a generic 500, so database and
// configuration details stay in the server log.

export const SERVER_ERROR = "Something went wrong. Please try again.";

// An error with an HTTP status and a message that is safe to send to the client.
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "HttpError";
  }
}

interface DatabaseError {
  code?: string;
  message?: string;
}

type Mapping = [status: number, message: string];

// Postgres / PostgREST codes caused by the request itself, not by the server.
const CLIENT_ERRORS: Record<string, Mapping> = {
  "22P02": [400, "Invalid request"], // a value in the wrong format, e.g. an id that isn't a UUID
  "23502": [400, "Invalid request"], // a required value is missing
  "23514": [400, "Invalid request"], // a value outside the allowed range
  "23503": [400, "Invalid request"], // refers to a row that doesn't exist
  "23505": [409, "Already exists"],
  P0001: [400, "Invalid request"], // raised by our own SQL functions' input checks
  PGRST116: [404, "Not found"], // .single() matched no row
  "42501": [403, "Not allowed"], // blocked by Row Level Security or grants
};

// Turns a Supabase/Postgres error into an HttpError. `overrides` lets a service give a clearer
// message for a code it expects (e.g. 23503 -> 404 "Meal not found").
export function fromDatabaseError(
  error: DatabaseError,
  overrides: Record<string, Mapping> = {},
): HttpError {
  const code = error.code ?? "";
  const [status, message] = overrides[code] ?? CLIENT_ERRORS[code] ?? [500, SERVER_ERROR];
  return new HttpError(status, message, { cause: error });
}

// What the API's error handler sends for any thrown value.
export function toErrorResponse(err: unknown): { status: number; message: string } {
  if (err instanceof HttpError) return { status: err.status, message: err.message };
  // express.json() rejects a malformed or oversized body with a 4xx `http-errors` error.
  const status = (err as { status?: unknown } | null)?.status;
  if (typeof status === "number" && status >= 400 && status < 500) {
    const type = (err as { type?: unknown }).type;
    if (type === "entity.parse.failed") return { status: 400, message: "Invalid JSON body" };
    if (status === 413) return { status, message: "Request body too large" };
    return { status, message: "Invalid request body" };
  }
  return { status: 500, message: SERVER_ERROR };
}
