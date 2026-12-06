import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createTestApp, hasTestDb, signIn } from './helpers';

vi.setConfig({ testTimeout: 240_000 });

describe.skipIf(!hasTestDb)('Delete learners (e2e)', () => {
  let app: NestExpressApplication;
  let admin: string;
  let reception: string;
  const run = Date.now().toString(36);
  const api = () => request(app.getHttpServer());
  const nic = `1997300${String(Math.floor(Math.random() * 99_999)).padStart(5, '0')}`;

  beforeAll(async () => {
    ({ app } = await createTestApp());
    admin = await signIn(app, 'admin@example.com');
    reception = await signIn(app, 'reception@example.com');
  }, 120_000);

  afterAll(async () => {
    await app?.close();
  });

  const register = () =>
    api().post('/api/v1/learners').set('Cookie', reception)
      .send({
        fullName: `Delete Me Learner ${run}`, nameWithInitials: 'D.M. Learner', vehicleClasses: ['B'],
        personalAddress: 'No 1, Test Road', mobile: '0770000000', nic, dateOfBirth: '1997-04-10', district: 'Monaragala',
      });

  it('refuses while money is owed, then hides the learner, ends portal access and frees the NIC', async () => {
    const learner = (await register().expect(201)).body;
    const link = (await api().post(`/api/v1/learners/${learner.id}/portal-link`).set('Cookie', admin).expect(200)).body;
    const token = new URL(link.url).pathname.split('/').pop();
    const portal = (await api().post('/api/v1/auth/portal-link').send({ token }).expect(200)).headers['set-cookie'];

    await api().post(`/api/v1/learners/${learner.id}/charges`).set('Cookie', admin)
      .send({ description: 'Course fee', amountCents: 10_000_00 }).expect(201);

    await api().delete(`/api/v1/learners/${learner.id}`).set('Cookie', reception).expect(403);
    const owed = await api().delete(`/api/v1/learners/${learner.id}`).set('Cookie', admin).expect(409);
    expect(owed.body.message).toMatch(/owes money/);

    const payment = await api().post(`/api/v1/learners/${learner.id}/payments`).set('Cookie', admin)
      .send({ method: 'CASH', idempotencyKey: randomUUID(), amountCents: 10_000_00 }).expect(201);

    await api().delete(`/api/v1/learners/${learner.id}`).set('Cookie', admin).expect(204);

    await api().get(`/api/v1/learners/${learner.id}`).set('Cookie', admin).expect(404);
    const list = await api().get('/api/v1/learners').query({ search: `Delete Me Learner ${run}` }).set('Cookie', admin).expect(200);
    expect(list.body.items).toHaveLength(0);
    await api().get('/api/v1/auth/me').set('Cookie', portal).expect(401);
    await api().post('/api/v1/auth/portal-link').send({ token }).expect(401);

    // The receipt is kept.
    const receipt = await api().get(`/api/v1/payments/${payment.body.id}`).set('Cookie', admin).expect(200);
    expect(receipt.body.learner.fullName).toBe(`Delete Me Learner ${run}`);

    // The same person can be registered again with the same NIC.
    await register().expect(201);
  });
});
