import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { cookieFrom, createTestApp, hasTestDb, signIn, type FakeMail } from './helpers';

describe.skipIf(!hasTestDb)('Phase 1: authentication & RBAC (e2e)', () => {
  let app: NestExpressApplication;
  let mail: FakeMail;
  let admin: string;
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app, mail } = await createTestApp());
    admin = await signIn(app, 'admin@example.com');
  });

  afterAll(async () => {
    await app?.close();
  });

  it('health and readiness answer without a session', async () => {
    await api().get('/health').expect(200, { status: 'ok' });
    await api().get('/ready').expect(200);
  });

  it('rejects anonymous calls with 401 and the standard error body', async () => {
    const res = await api().get('/api/v1/auth/me').expect(401);
    expect(res.body).toMatchObject({ statusCode: 401, error: 'Unauthorized' });
    expect(res.body.requestId).toBeTruthy();
  });

  it('answers a wrong password and an unknown email identically', async () => {
    const wrong = await api()
      .post('/api/v1/auth/login')
      .send({ email: 'admin@example.com', password: 'nope' })
      .expect(401);
    const unknown = await api()
      .post('/api/v1/auth/login')
      .send({ email: 'ghost@example.com', password: 'nope' })
      .expect(401);
    expect(wrong.body.message).toBe(unknown.body.message);
  });

  it('returns the profile with roles and permissions', async () => {
    const res = await api().get('/api/v1/auth/me').set('Cookie', admin).expect(200);
    expect(res.body.user.email).toBe('admin@example.com');
    expect(res.body.user.roles).toEqual(['school_admin']);
    expect(res.body.user.permissions).toContain('user.manage');
    expect(res.body.school.timezone).toBe('Asia/Colombo');
  });

  it('denies a receptionist user management (403)', async () => {
    const reception = await signIn(app, 'reception@example.com');
    await api().get('/api/v1/users').set('Cookie', reception).expect(403);
    await api().get('/api/v1/roles').set('Cookie', reception).expect(403);
    await api().get('/api/v1/audit-logs').set('Cookie', reception).expect(403);
  });

  it('keeps learners out of staff endpoints', async () => {
    const learner = await signIn(app, 'learner@example.com');
    await api().get('/api/v1/users').set('Cookie', learner).expect(403);
    await api().get('/api/v1/auth/me').set('Cookie', learner).expect(200);
  });

  it('refuses a cross-site state-changing request', async () => {
    await api()
      .post('/api/v1/auth/logout')
      .set('Cookie', admin)
      .set('Origin', 'https://evil.example')
      .set('Sec-Fetch-Site', 'cross-site')
      .expect(403);
  });

  it('prevents a School Admin from granting Super Admin', async () => {
    const list = await api().get('/api/v1/users?search=reception').set('Cookie', admin).expect(200);
    const id = list.body.items[0].id;
    await api()
      .put(`/api/v1/users/${id}/roles`)
      .set('Cookie', admin)
      .send({ roles: ['super_admin'] })
      .expect(403);
  });

  it('invite → accept → suspend (signed out everywhere) → reactivate → reset password', async () => {
    const email = `staff.${Date.now()}@example.com`;

    // Invite
    const invited = await api()
      .post('/api/v1/users')
      .set('Cookie', admin)
      .send({ email, firstName: 'Test', lastName: 'Staff', roles: ['instructor'] })
      .expect(201);
    expect(invited.body.status).toBe('INVITED');
    const id = invited.body.id;

    await api()
      .post('/api/v1/users')
      .set('Cookie', admin)
      .send({ email: email.toUpperCase(), firstName: 'X', lastName: 'Y', roles: ['instructor'] })
      .expect(409);

    // Accept (sets password, signs in)
    const token = mail.lastToken(email, 'accept-invitation');
    await api().get(`/api/v1/auth/invitation?token=${token}`).expect(200);
    const accepted = await api()
      .post('/api/v1/auth/accept-invitation')
      .send({ token, password: 'Welcome2026' })
      .expect(200);
    const staff = cookieFrom(accepted);
    await api().get('/api/v1/auth/me').set('Cookie', staff).expect(200);
    await api()
      .post('/api/v1/auth/accept-invitation')
      .send({ token, password: 'Welcome2026' })
      .expect(400);

    // Suspend: the open session dies, and sign-in is refused
    await api().post(`/api/v1/users/${id}/suspend`).set('Cookie', admin).expect(200);
    await api().get('/api/v1/auth/me').set('Cookie', staff).expect(401);
    await api()
      .post('/api/v1/auth/login')
      .send({ email, password: 'Welcome2026' })
      .expect(403);

    // Reactivate and reset the password
    await api().post(`/api/v1/users/${id}/activate`).set('Cookie', admin).expect(200);
    await api().post('/api/v1/auth/forgot-password').send({ email }).expect(202);
    await vi.waitFor(() => mail.lastToken(email, 'reset-password'), { timeout: 5000 });
    const resetToken = mail.lastToken(email, 'reset-password');
    await api()
      .post('/api/v1/auth/reset-password')
      .send({ token: resetToken, password: 'NewPass2026' })
      .expect(204);
    await api()
      .post('/api/v1/auth/reset-password')
      .send({ token: resetToken, password: 'NewPass2026' })
      .expect(400);
    await signIn(app, email, 'NewPass2026');

    // Everything above is in the audit log
    const audit = await api()
      .get(`/api/v1/audit-logs?entityType=user&entityId=${id}&pageSize=50`)
      .set('Cookie', admin)
      .expect(200);
    const actions = audit.body.items.map((i: { action: string }) => i.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        'user.invited',
        'user.invitation_accepted',
        'user.suspended',
        'user.activated',
        'auth.password_reset',
      ]),
    );
  }, 180_000); // ~20 round trips to a remote database

  it('cannot suspend your own account', async () => {
    const me = await api().get('/api/v1/auth/me').set('Cookie', admin).expect(200);
    await api().post(`/api/v1/users/${me.body.user.id}/suspend`).set('Cookie', admin).expect(403);
  });

  it('signs out', async () => {
    const cookie = await signIn(app, 'accounts@example.com');
    await api().post('/api/v1/auth/logout').set('Cookie', cookie).expect(204);
    await api().get('/api/v1/auth/me').set('Cookie', cookie).expect(401);
  });
});
