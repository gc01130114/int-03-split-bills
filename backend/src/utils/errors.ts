export class HttpError extends Error {
  public readonly statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.name = 'HttpError';
  }
}

export function badRequest(message: string): HttpError {
  return new HttpError(400, message);
}

export function unauthorized(message = 'Authentication required.'): HttpError {
  return new HttpError(401, message);
}

export function forbidden(message = 'You are not a member of this group.'): HttpError {
  return new HttpError(403, message);
}

export function notFound(message = 'Resource not found.'): HttpError {
  return new HttpError(404, message);
}
