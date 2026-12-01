import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export interface RequestContext {
  requestId: string;
  ip?: string;
  userAgent?: string;
}

const storage = new AsyncLocalStorage<RequestContext>();

/** The current HTTP request's id, IP and user agent (for audit logs and error bodies). */
export function getRequestContext(): RequestContext | undefined {
  return storage.getStore();
}

/**
 * Express middleware, registered first in main.ts so every response
 * (including guard rejections) carries an X-Request-Id.
 */
export function requestContextMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const incoming = req.header('x-request-id');
  const requestId =
    incoming && /^[\w.-]{1,128}$/.test(incoming) ? incoming : randomUUID();
  res.setHeader('X-Request-Id', requestId);
  const userAgent = req.header('user-agent');
  storage.run(
    { requestId, ip: req.ip, userAgent: userAgent?.slice(0, 500) },
    () => next(),
  );
}
