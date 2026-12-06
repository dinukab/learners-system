import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createTestApp, hasTestDb, signIn } from './helpers';

vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(!hasTestDb)('Staff accounts made by an admin, delete staff and roles (e2e)', () => {
  let app: NestExpressApplication;
  let admin: string;
  let adminId: string;
  const api = () => request(app.getHttpServer());
  const run = Date.now().toString(36);

  const login = (email: string, password: string) =>
    api().post('/api/v1/auth/login').send({ email, password });

  beforeAll(async () => {
    ({ app } = await createTestApp());
    admin = await signIn(app, 'admin@example.com');
    adminId = (await api().get('/api/v1/auth/me').set('Cookie', admin).expect(200)).body.user.id;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('creates a staff member with a password the admin chose (no email), and can set a new one', async () => {
    const email = `desk.${run}@example.com`;
    const created = await api()
      .post('/api/v1/users')
      .set('Cookie', admin)
      .send({ email, firstName: 'Desk', lastName: 'Person', roles: ['receptionist'], password: 'Start12345' })
      .expect(201);
    expect(created.body.status).toBe('ACTIVE');
    await login(email, 'Start12345').expect(200);

    await api().post('/api/v1/users').set('Cookie', admin)
      .send({ email: `weak.${run}@example.com`, firstName: 'W', lastName: 'P', roles: ['receptionist'], password: 'short' })
      .expect(400);

    await api().post(`/api/v1/users/${created.body.id}/password`).set('Cookie', admin).send({ password: 'Changed999' }).expect(200);
    await login(email, 'Start12345').expect(401);
    await login(email, 'Changed999').expect(200);
    await api().post(`/api/v1/users/${adminId}/password`).set('Cookie', admin).send({ password: 'Changed999' }).expect(403);
  });

  it('deletes a staff member: gone from the list, cannot sign in, email reusable', async () => {
    const email = `gone.${run}@example.com`;
    const created = await api().post('/api/v1/users').set('Cookie', admin)
      .send({ email, firstName: 'Gone', lastName: 'Soon', roles: ['accountant'], password: 'Start12345' })
      .expect(201);
    const session = (await login(email, 'Start12345').expect(200)).headers['set-cookie'];

    await api().delete(`/api/v1/users/${created.body.id}`).set('Cookie', admin).expect(204);
    await login(email, 'Start12345').expect(401);
    await api().get('/api/v1/auth/me').set('Cookie', session).expect(401);
    await api().get(`/api/v1/users/${created.body.id}`).set('Cookie', admin).expect(404);
    const list = await api().get('/api/v1/users').query({ search: 'Gone' }).set('Cookie', admin).expect(200);
    expect(list.body.items.some((u: { id: string }) => u.id === created.body.id)).toBe(false);

    // The email can be used for a new account.
    await api().post('/api/v1/users').set('Cookie', admin)
      .send({ email, firstName: 'New', lastName: 'Owner', roles: ['accountant'], password: 'Start12345' })
      .expect(201);
    await api().delete(`/api/v1/users/${adminId}`).set('Cookie', admin).expect(403);
  });

  it('a custom role can be deleted only when nobody has it', async () => {
    const role = await api().post('/api/v1/roles').set('Cookie', admin)
      .send({ key: `cashier_${run}`, name: `Cashier ${run}`, permissions: ['payment.read'] })
      .expect(201);
    const user = await api().post('/api/v1/users').set('Cookie', admin)
      .send({ email: `cashier.${run}@example.com`, firstName: 'Cash', lastName: 'Ier', roles: [role.body.key], password: 'Start12345' })
      .expect(201);
    await api().delete(`/api/v1/roles/${role.body.id}`).set('Cookie', admin).expect(409);
    await api().delete(`/api/v1/users/${user.body.id}`).set('Cookie', admin).expect(204);
    await api().delete(`/api/v1/roles/${role.body.id}`).set('Cookie', admin).expect(204);

    const system = (await api().get('/api/v1/roles').set('Cookie', admin).expect(200)).body
      .find((r: { key: string }) => r.key === 'receptionist');
    await api().delete(`/api/v1/roles/${system.id}`).set('Cookie', admin).expect(400);
  });
});
