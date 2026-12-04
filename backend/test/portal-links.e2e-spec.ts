import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { cookieFrom, createTestApp, hasTestDb, signIn } from './helpers';

vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(!hasTestDb)('WhatsApp portal links (e2e)', () => {
  let app: NestExpressApplication;
  let admin: string;
  let instructor: string;
  const api = () => request(app.getHttpServer());
  const run = Date.now().toString(36);
  const nic = () => `2000100${String(Math.floor(Math.random() * 100_000)).padStart(5, '0')}`;

  const register = async () => {
    const res = await api()
      .post('/api/v1/learners')
      .set('Cookie', admin)
      .send({
        fullName: `Nimal Perera ${run} ${Math.random().toString(36).slice(2, 6)}`,
        nameWithInitials: 'N. Perera',
        vehicleClasses: ['B'],
        personalAddress: 'No 3, Temple Road, Kandy',
        mobile: '071 234 5678',
        nic: nic(),
        dateOfBirth: '2000-04-09',
        district: 'Kandy',
        nationality: 'Sri Lankan',
      })
      .expect(201);
    expect(res.body.email).toBeNull();
    return res.body.id as string;
  };
  const tokenOf = (url: string) => url.split('/p/')[1];

  beforeAll(async () => {
    ({ app } = await createTestApp());
    admin = await signIn(app, 'admin@example.com');
    instructor = await signIn(app, 'instructor@example.com');
  });

  afterAll(async () => {
    await app?.close();
  });

  it('gives a learner with no email a link that signs them into the portal', async () => {
    const id = await register();
    const none = await api().get(`/api/v1/learners/${id}/portal-link`).set('Cookie', admin).expect(200);
    expect(none.body.link).toBeNull();

    const made = await api().post(`/api/v1/learners/${id}/portal-link`).set('Cookie', admin).expect(200);
    expect(made.body.url).toMatch(/\/p\/[A-Za-z0-9_-]{43}$/);
    // Sharing again reuses the same link.
    const again = await api().post(`/api/v1/learners/${id}/portal-link`).set('Cookie', admin).expect(200);
    expect(again.body.url).toBe(made.body.url);

    const res = await api().post('/api/v1/auth/portal-link').send({ token: tokenOf(made.body.url) }).expect(200);
    expect(res.body.user.email).toBeNull();
    expect(res.body.user.permissions).toContain('portal.access');
    const learner = cookieFrom(res);
    const me = await api().get('/api/v1/learners/me').set('Cookie', learner).expect(200);
    expect(me.body.id).toBe(id);
    // A learner can't reach staff routes.
    await api().get('/api/v1/learners').set('Cookie', learner).expect(403);

    const after = await api().get(`/api/v1/learners/${id}/portal-link`).set('Cookie', admin).expect(200);
    expect(after.body.link.useCount).toBe(1);
  });

  it('a new link stops the old one and signs out anyone using it', async () => {
    const id = await register();
    const first = await api().post(`/api/v1/learners/${id}/portal-link`).set('Cookie', admin).expect(200);
    const signedIn = cookieFrom(
      await api().post('/api/v1/auth/portal-link').send({ token: tokenOf(first.body.url) }).expect(200),
    );

    const second = await api().post(`/api/v1/learners/${id}/portal-link/reset`).set('Cookie', admin).expect(200);
    expect(second.body.url).not.toBe(first.body.url);
    await api().post('/api/v1/auth/portal-link').send({ token: tokenOf(first.body.url) }).expect(401);
    await api().get('/api/v1/learners/me').set('Cookie', signedIn).expect(401);
    await api().post('/api/v1/auth/portal-link').send({ token: tokenOf(second.body.url) }).expect(200);
  });

  it('refuses a withdrawn learner, a made-up token, and staff without learner.update', async () => {
    const id = await register();
    const link = await api().post(`/api/v1/learners/${id}/portal-link`).set('Cookie', admin).expect(200);
    await api().get(`/api/v1/learners/${id}/portal-link`).set('Cookie', instructor).expect(403);

    await api().post(`/api/v1/learners/${id}/status`).set('Cookie', admin).send({ status: 'WITHDRAWN', reason: 'Moved away' }).expect(200);
    await api().post('/api/v1/auth/portal-link').send({ token: tokenOf(link.body.url) }).expect(401);
    await api().post(`/api/v1/learners/${id}/portal-link`).set('Cookie', admin).expect(400);

    await api().post('/api/v1/auth/portal-link').send({ token: 'x'.repeat(43) }).expect(401);
    await api().post('/api/v1/auth/portal-link').send({ token: 'short' }).expect(400);
  });
});
