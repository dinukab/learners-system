import {
  BadRequestException,
  ForbiddenException,
  Logger,
  type ArgumentsHost,
} from '@nestjs/common';
import { HttpErrorFilter } from './http-error.filter';
import { Prisma } from '../generated/prisma/client';

function run(exception: unknown) {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
  const host = {
    switchToHttp: () => ({ getResponse: () => res }),
  } as unknown as ArgumentsHost;
  new HttpErrorFilter().catch(exception, host);
  return { status: res.status.mock.calls[0][0], body: res.json.mock.calls[0][0] };
}

describe('HttpErrorFilter', () => {
  it('shapes HttpExceptions', () => {
    const { status, body } = run(new ForbiddenException('Nope'));
    expect(status).toBe(403);
    expect(body).toMatchObject({ statusCode: 403, error: 'Forbidden', message: 'Nope' });
  });

  it('lists validation messages in details', () => {
    const { status, body } = run(new BadRequestException(['email: Invalid', 'name: Required']));
    expect(status).toBe(400);
    expect(body.message).toBe('Validation failed');
    expect(body.details).toEqual(['email: Invalid', 'name: Required']);
  });

  it('maps a Prisma unique violation to 409', () => {
    const error = new Prisma.PrismaClientKnownRequestError('Unique', {
      code: 'P2002',
      clientVersion: 'test',
    });
    expect(run(error).status).toBe(409);
  });

  it('hides internal errors', () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { status, body } = run(new Error('database password is hunter2'));
    expect(status).toBe(500);
    expect(JSON.stringify(body)).not.toContain('hunter2');
  });
});
