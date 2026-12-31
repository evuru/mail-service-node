import { Response } from 'express';

/** v2 error shape: { statusCode, name, message }. v1 keeps { error }. */
export function v2Error(res: Response, statusCode: number, name: string, message: string): void {
  res.status(statusCode).json({ statusCode, name, message });
}
