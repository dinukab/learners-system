import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { cookieFrom, createTestApp, hasTestDb, signIn, type FakeMail } from './helpers';

// Several round trips to the remote test database per test.
vi.setConfig({ testTimeout: 120_000 });

/** A valid, unique-per-run new-format NIC (born 9 Apr 2000). */
function randomNic() {
  return `2000100${String(Math.floor(Math.random() * 100_000)).padStart(5, '0')}`;
}

describe.skipIf(!hasTestDb)('Phase 2: learner registration (e2e)', () => {
  let app: NestExpressApplication;
  let mail: FakeMail;
  let admin: string;
  let reception: string;
  const api = () => request(app.getHttpServer());
  const run = Date.now().toString(36);

  const form = (overrides: Record<string, unknown> = {}) => ({
    fullName: `Kasun Tharuka Karunarathna ${run}`,
    nameWithInitials: 'K.T. Karunarathna',
    vehicleClasses: ['A', 'B1'],
    personalAddress: 'No 14, Main Street, Bibile',
    mobile: '077 499 0788',
    nic: randomNic(),
    dateOfBirth: '2000-04-09',
    district: 'Monaragala',
    nationality: 'Sri Lankan',
    olQualification: 'Passed',
    ...overrides,
  });

  beforeAll(async () => {
    ({ app, mail } = await createTestApp());
    admin = await signIn(app, 'admin@example.com');
    reception = await signIn(app, 'reception@example.com');
  });

  afterAll(async () => {
    await app?.close();
  });

  it('lists the vehicle classes', async () => {
    const res = await api().get('/api/v1/vehicle-classes').set('Cookie', reception).expect(200);
    expect(res.body.map((c: { code: string }) => c.code)).toEqual(
      expect.arrayContaining(['A1', 'A', 'B1', 'B', 'C1', 'D', 'G1', 'J']),
    );
  });

  it('registers a learner with a yearly registration number; masks NIC for reception', async () => {
    const body = form({ registeredOn: '2026-03-14', paperRegNo: '3799' });
    const res = await api().post('/api/v1/learners').set('Cookie', reception).send(body).expect(201);
    expect(res.body.registrationNo).toMatch(/^2026\/\d{4}$/);
    expect(res.body.status).toBe('REGISTERED');
    expect(res.body.mobile).toBe('0774990788');
    expect(res.body.vehicleClasses.map((c: { code: string }) => c.code)).toEqual(['A', 'B1']);
    expect(res.body.sensitiveHidden).toBe(true);
    expect(res.body.nic).toMatch(/^•+\d{4}$/);
    expect(res.body.portalAccount).toBeNull();

    const full = await api().get(`/api/v1/learners/${res.body.id}`).set('Cookie', admin).expect(200);
    expect(full.body.nic).toBe(body.nic);

    const next = await api().post('/api/v1/learners').set('Cookie', reception)
      .send(form({ registeredOn: '2026-03-15' })).expect(201);
    const seq = (no: string) => Number(no.split('/')[1]);
    expect(seq(next.body.registrationNo)).toBe(seq(res.body.registrationNo) + 1);
  });

  it('enforces the required fields from the form', async () => {
    const basic = await api()
      .post('/api/v1/learners')
      .set('Cookie', reception)
      .send(form({ vehicleClasses: [], district: 'Atlantis', fullName: '' }))
      .expect(400);
    const basicText = basic.body.details.join(' | ');
    expect(basicText).toMatch(/vehicle class/);
    expect(basicText).toMatch(/district/i);
    expect(basicText).toMatch(/full name/);

    // Cross-field rules (checked once the fields themselves are valid).
    const cross = await api()
      .post('/api/v1/learners')
      .set('Cookie', reception)
      .send(form({ mobile: '', nic: '' }))
      .expect(400);
    const crossText = cross.body.details.join(' | ');
    expect(crossText).toMatch(/mobile or telephone/);
    expect(crossText).toMatch(/NIC or birth certificate/);
  });

  it('accepts a birth certificate number instead of a NIC; rejects a bad NIC', async () => {
    await api().post('/api/v1/learners').set('Cookie', reception)
      .send(form({ nic: '', birthCertificateNo: `BC-${run}` })).expect(201);
    await api().post('/api/v1/learners').set('Cookie', reception)
      .send(form({ nic: '12345' })).expect(400);
  });

  it('blocks a second learner with the same NIC and flags likely duplicates', async () => {
    const nic = randomNic();
    const first = await api().post('/api/v1/learners').set('Cookie', reception).send(form({ nic })).expect(201);
    const conflict = await api().post('/api/v1/learners').set('Cookie', reception).send(form({ nic })).expect(409);
    expect(conflict.body.message).toContain(first.body.registrationNo);

    const dup = await api()
      .get('/api/v1/learners/duplicates')
      .query({ mobile: '0774990788', fullName: `Karunarathna Kasun ${run}`, dateOfBirth: '2000-04-09' })
      .set('Cookie', reception)
      .expect(200);
    const match = dup.body.find((m: { id: string }) => m.id === first.body.id);
    expect(match.reasons).toEqual(
      expect.arrayContaining(['Same phone number', 'Same date of birth and similar name']),
    );
  });

  it('creates a portal account when an email is given, and the learner sees their own record', async () => {
    const email = `learner.${run}@example.com`;
    const res = await api().post('/api/v1/learners').set('Cookie', reception)
      .send(form({ email, createPortalAccount: true })).expect(201);
    expect(res.body.portalAccount.status).toBe('INVITED');

    const token = mail.lastToken(email, 'accept-invitation');
    const accepted = await api().post('/api/v1/auth/accept-invitation')
      .send({ token, password: 'Learner123' }).expect(200);
    const learner = cookieFrom(accepted);

    const mine = await api().get('/api/v1/learners/me').set('Cookie', learner).expect(200);
    expect(mine.body.id).toBe(res.body.id);
    expect(mine.body.nic).not.toContain('•');
    // IDOR: a learner can't read or list other records.
    await api().get(`/api/v1/learners/${res.body.id}`).set('Cookie', learner).expect(403);
    await api().get('/api/v1/learners').set('Cookie', learner).expect(403);
  }, 180_000);

  it('updates, audits and withdraws (withdraw needs learner.deactivate)', async () => {
    const created = await api().post('/api/v1/learners').set('Cookie', reception).send(form()).expect(201);
    const id = created.body.id;
    const updated = await api().patch(`/api/v1/learners/${id}`).set('Cookie', reception)
      .send({ occupation: 'Teacher', vehicleClasses: ['B'], telephone: '055 222 3344' }).expect(200);
    expect(updated.body.occupation).toBe('Teacher');
    expect(updated.body.vehicleClasses).toEqual([{ code: 'B', name: expect.any(String) }]);

    await api().post(`/api/v1/learners/${id}/status`).set('Cookie', reception)
      .send({ status: 'WITHDRAWN' }).expect(403);
    const withdrawn = await api().post(`/api/v1/learners/${id}/status`).set('Cookie', admin)
      .send({ status: 'WITHDRAWN', reason: 'Moved away' }).expect(200);
    expect(withdrawn.body.status).toBe('WITHDRAWN');

    const timeline = await api().get(`/api/v1/learners/${id}/timeline`).set('Cookie', admin).expect(200);
    expect(timeline.body.map((e: { action: string }) => e.action)).toEqual([
      'learner.status_changed',
      'learner.updated',
      'learner.registered',
    ]);
  });

  it('searches by registration number, name and phone', async () => {
    const created = await api().post('/api/v1/learners').set('Cookie', reception)
      .send(form({ mobile: '0711234567' })).expect(201);
    for (const search of [created.body.registrationNo, run, '0711234567']) {
      const res = await api().get('/api/v1/learners').query({ search }).set('Cookie', reception).expect(200);
      expect(res.body.items.some((l: { id: string }) => l.id === created.body.id)).toBe(true);
    }
  });
  it('filters by registration date range', async () => {
    const created = await api().post('/api/v1/learners').set('Cookie', reception)
      .send(form({ registeredOn: '2026-02-10' })).expect(201);
    const found = async (q: Record<string, string>) => {
      const res = await api().get('/api/v1/learners').query({ search: run, pageSize: 100, ...q })
        .set('Cookie', reception).expect(200);
      return res.body.items.some((l: { id: string }) => l.id === created.body.id);
    };
    expect(await found({ registeredFrom: '2026-02-10', registeredTo: '2026-02-10' })).toBe(true);
    expect(await found({ registeredFrom: '2026-02-01' })).toBe(true);
    expect(await found({ registeredTo: '2026-02-09' })).toBe(false);
    expect(await found({ registeredFrom: '2026-02-11' })).toBe(false);
    await api().get('/api/v1/learners').query({ registeredFrom: '2026-03-01', registeredTo: '2026-02-01' })
      .set('Cookie', reception).expect(400);
  });
});
