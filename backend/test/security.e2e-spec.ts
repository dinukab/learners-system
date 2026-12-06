import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createTestApp, hasTestDb, signIn } from './helpers';

vi.setConfig({ testTimeout: 240_000 });

describe.skipIf(!hasTestDb)('Security hardening (e2e)', () => {
  let app: NestExpressApplication;
  let admin: string;
  const run = Date.now().toString(36);
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app } = await createTestApp());
    admin = await signIn(app, 'admin@example.com');
  }, 120_000);

  afterAll(async () => {
    await app?.close();
  });

  async function userId(email: string) {
    const list = await api().get('/api/v1/users').query({ search: email }).set('Cookie', admin).expect(200);
    const found = list.body.items.find((u: { email: string }) => u.email === email);
    expect(found).toBeTruthy();
    return found.id as string;
  }

  it('a staff manager cannot take over or change accounts and roles above them', async () => {
    const role = await api().post('/api/v1/roles').set('Cookie', admin)
      .send({ key: `staff_mgr_${run}`, name: `Staff manager ${run}`, permissions: ['user.read', 'user.manage', 'role.read', 'role.manage'] })
      .expect(201);
    const mgrEmail = `sec.mgr.${run}@example.com`;
    await api().post('/api/v1/users').set('Cookie', admin)
      .send({ email: mgrEmail, firstName: 'Sec', lastName: 'Manager', roles: [role.body.key], password: 'Start12345' })
      .expect(201);
    const peer = await api().post('/api/v1/users').set('Cookie', admin)
      .send({ email: `sec.peer.${run}@example.com`, firstName: 'Sec', lastName: 'Peer', roles: [role.body.key], password: 'Start12345' })
      .expect(201);
    const mgr = await signIn(app, mgrEmail, 'Start12345');

    // The School Admin holds permissions the manager lacks: no password reset, suspend or delete.
    const adminId = await userId('admin@example.com');
    const res = await api().post(`/api/v1/users/${adminId}/password`).set('Cookie', mgr)
      .send({ password: 'Hijack12345' }).expect(403);
    expect(res.body.message).toMatch(/more permissions/);
    await api().delete(`/api/v1/users/${adminId}`).set('Cookie', mgr).expect(403);

    // Nor edit a role that is above them.
    const roles = (await api().get('/api/v1/roles').set('Cookie', mgr).expect(200)).body as { id: string; key: string }[];
    const schoolAdmin = roles.find((r) => r.key === 'school_admin');
    expect(schoolAdmin).toBeTruthy();
    await api().patch(`/api/v1/roles/${schoolAdmin!.id}`).set('Cookie', mgr)
      .send({ permissions: ['user.read'] }).expect(403);

    // An account at their own level is still theirs to manage.
    await api().post(`/api/v1/users/${peer.body.id}/password`).set('Cookie', mgr)
      .send({ password: 'Fresh12345' }).expect(200);

    // The admin's own password still works.
    await signIn(app, 'admin@example.com');
  });

  it('locks an email after 5 wrong passwords, the same for unknown emails', async () => {
    const email = `sec.lock.${run}@example.com`;
    await api().post('/api/v1/users').set('Cookie', admin)
      .send({ email, firstName: 'Sec', lastName: 'Lock', roles: ['receptionist'], password: 'Right12345' })
      .expect(201);
    const unknown = `nobody.${run}@example.com`;

    for (const target of [email, unknown]) {
      for (let i = 0; i < 5; i++) {
        await api().post('/api/v1/auth/login').send({ email: target, password: 'Wrong12345' }).expect(401);
      }
      const locked = await api().post('/api/v1/auth/login').send({ email: target, password: 'Wrong12345' }).expect(429);
      expect(locked.body.code).toBe('LOGIN_LOCKED');
    }
    // Even the right password waits out the lock.
    await api().post('/api/v1/auth/login').send({ email, password: 'Right12345' }).expect(429);
  });
});
