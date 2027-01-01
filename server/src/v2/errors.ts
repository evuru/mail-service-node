import { Response } from 'express';

/** v2 error shape: { statusCode, name, message }. v1 keeps { error }. */
export function v2Error(res: Response, statusCode: number, name: string, message: string): void {
  res.status(statusCode).json({ statusCode, name, message });
}

/** Thrown inside v2 handlers; `wrap` turns it into a v2 error response. */
export class V2Error extends Error {
  constructor(public statusCode: number, public errName: string, message: string) {
    super(message);
  }
}

export const validation = (message: string) => new V2Error(422, 'validation_error', message);
export const notFound = (what: string) => new V2Error(404, 'not_found', `${what} not found.`);
