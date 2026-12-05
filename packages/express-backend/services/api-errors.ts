// The API's one error shape, { error: { code, message } }, and how thrown values map onto it.

const STATUS = {
  invalid_request: 400,
  invalid_json: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  payload_too_large: 413,
  unsupported_media_type: 415,
  internal_error: 500,
} as const;

export type ErrorCode = keyof typeof STATUS;

export interface ErrorBody {
  error: { code: ErrorCode; message: string };
}

export class ApiError extends Error {
  readonly status: number;

  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = STATUS[code];
  }
}

export const errorBody = ({ code, message }: ApiError): ErrorBody => ({
  error: { code, message },
});

// Postgres SQLSTATE and PostgREST codes that mean the request, not the server, was at fault.
// The messages are fixed so table, column and constraint names never reach the client.
const DATABASE_ERRORS: Record<string, [ErrorCode, string]> = {
  "23505": ["conflict", "That record already exists"],
  "23503": ["conflict", "The request refers to a record that doesn't exist"],
  "23502": ["invalid_request", "A required value is missing"],
  "23514": ["invalid_request", "A value is outside the allowed range"],
  "22001": ["invalid_request", "A value is too long"],
  "22003": ["invalid_request", "A number is out of range"],
  "22007": ["invalid_request", "A date or time is not valid"],
  "22008": ["invalid_request", "A date or time is out of range"],
  "22P02": ["invalid_request", "A value has the wrong format"],
  "42501": ["forbidden", "You don't have access to that"],
  PGRST116: ["not_found", "Not found"],
  PGRST301: ["unauthorized", "Invalid or expired access token"],
  PGRST303: ["unauthorized", "Invalid or expired access token"],
};

const field = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)[key]
    : undefined;

export const errorCodeOf = (error: unknown): string | undefined => {
  const code = field(error, "code");
  return typeof code === "string" ? code : undefined;
};

// Returns null for anything unexpected; the caller logs it and answers with a plain 500.
export function toApiError(error: unknown): ApiError | null {
  if (error instanceof ApiError) return error;

  // Errors from Express's body parser and router carry a 4xx status.
  const status = field(error, "status");
  const type = field(error, "type");
  if (type === "entity.parse.failed") {
    return new ApiError("invalid_json", "Request body is not valid JSON");
  }
  if (type === "entity.too.large") {
    return new ApiError("payload_too_large", "Request body is too large");
  }
  if (status === 415) {
    return new ApiError("unsupported_media_type", "Unsupported request encoding");
  }
  if (typeof type === "string" || error instanceof URIError) {
    if (typeof status === "number" && status >= 400 && status < 500) {
      return new ApiError("invalid_request", "The request could not be read");
    }
  }

  const known = DATABASE_ERRORS[errorCodeOf(error) ?? ""];
  return known ? new ApiError(...known) : null;
}

export const internalError = () =>
  new ApiError("internal_error", "Something went wrong. Please try again.");
