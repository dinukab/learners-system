import { Injectable } from '@nestjs/common';
import {
  AuthenticationRegistry,
  SessionCookieProvider,
  type SessionRecord,
} from '@nestjs/authentication';
import type { AuthUser } from './auth-user';

/**
 * Cookie sessions. The store already loaded the user (with roles and
 * permissions) in the same query; a user who is no longer ACTIVE ends the
 * session at once.
 */
@Injectable()
export class SessionAuth extends SessionCookieProvider<AuthUser> {
  constructor(registry: AuthenticationRegistry) {
    super();
    registry.registerProvider(this);
  }

  protected validate(session: SessionRecord): AuthUser | null {
    const user = session.extra?.user ?? null;
    return user && user.status === 'ACTIVE' ? user : null;
  }
}
