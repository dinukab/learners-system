import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { Prisma } from '../generated/prisma/client';
import { getRequestContext } from './request-context';

/** The one error body every API response uses. */
export interface ErrorBody {
  statusCode: number;
  error: string;
  message: string;
  details?: string[];
  /** Machine-readable reason, for errors the client handles specially. */
  code?: string;
  requestId?: string;
}

/**
 * Maps every error to `{ statusCode, error, message, details?, requestId }`.
 * Prisma's "unique violation" and "record not found" become 409 and 404 so
 * services don't need to translate them by hand.
 */
@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpErrorFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const requestId = getRequestContext()?.requestId;
    const body = this.toBody(exception);
    if (body.statusCode >= 500) {
      this.logger.error(exception instanceof Error ? exception.stack : exception);
    }
    res.status(body.statusCode).json({ ...body, requestId });
  }

  private toBody(exception: unknown): ErrorBody {
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();
      const raw =
        typeof response === 'string'
          ? response
          : ((response as { message?: string | string[] }).message ??
            exception.message);
      const messages = [raw].flat().map(String);
      const code = typeof response === 'object' ? (response as { code?: unknown }).code : undefined;
      return {
        statusCode: status,
        error: reasonPhrase(status),
        message: messages.length > 1 ? 'Validation failed' : messages[0],
        ...(messages.length > 1 || status === 400 ? { details: messages } : {}),
        ...(typeof code === 'string' ? { code } : {}),
      };
    }
    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        return {
          statusCode: 409,
          error: 'Conflict',
          message: 'A record with these details already exists',
        };
      }
      if (exception.code === 'P2025') {
        return { statusCode: 404, error: 'Not Found', message: 'Not found' };
      }
    }
    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'Internal Server Error',
      message: 'Something went wrong. Please try again.',
    };
  }
}

function reasonPhrase(status: number): string {
  const name = HttpStatus[status] as string | undefined;
  if (!name) return 'Error';
  return name
    .toLowerCase()
    .split('_')
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
}
