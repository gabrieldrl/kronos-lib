/**
 * Base error for Kronos API failures
 */
export class KronosError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly code?: string,
    public readonly body?: unknown
  ) {
    super(message);
    this.name = 'KronosError';
    Object.setPrototypeOf(this, KronosError.prototype);
  }
}

/**
 * 400 Bad Request - invalid or missing parameters
 */
export class KronosBadRequestError extends KronosError {
  constructor(message: string, body?: unknown) {
    super(message, 400, 'bad_request', body);
    this.name = 'KronosBadRequestError';
    Object.setPrototypeOf(this, KronosBadRequestError.prototype);
  }
}

/**
 * 401 Unauthorized - invalid or missing API key
 */
export class KronosUnauthorizedError extends KronosError {
  constructor(message: string, body?: unknown) {
    super(message, 401, 'unauthorized', body);
    this.name = 'KronosUnauthorizedError';
    Object.setPrototypeOf(this, KronosUnauthorizedError.prototype);
  }
}

/**
 * 403 Forbidden - valid auth but insufficient permissions
 */
export class KronosForbiddenError extends KronosError {
  constructor(message: string, body?: unknown) {
    super(message, 403, 'forbidden', body);
    this.name = 'KronosForbiddenError';
    Object.setPrototypeOf(this, KronosForbiddenError.prototype);
  }
}

/**
 * 404 Not Found - resource does not exist
 */
export class KronosNotFoundError extends KronosError {
  constructor(message: string, body?: unknown) {
    super(message, 404, 'not_found', body);
    this.name = 'KronosNotFoundError';
    Object.setPrototypeOf(this, KronosNotFoundError.prototype);
  }
}

/**
 * 5xx or network/unknown errors
 */
export class KronosServerError extends KronosError {
  constructor(message: string, status?: number, body?: unknown) {
    super(message, status, 'server_error', body);
    this.name = 'KronosServerError';
    Object.setPrototypeOf(this, KronosServerError.prototype);
  }
}
