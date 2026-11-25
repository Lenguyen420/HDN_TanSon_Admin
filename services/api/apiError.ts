export class ApiError extends Error {
  statusCode: number;
  retryAfter?: number;

  code?: string;

  constructor(
    statusCode: number,
    message: string,
    retryAfter?: number,
    code?: string,
  ) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
    this.retryAfter = retryAfter;
    this.code = code;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}
