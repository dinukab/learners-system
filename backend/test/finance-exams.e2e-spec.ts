import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { cookieFrom, createTestApp, hasTestDb, signIn, type FakeMail } from './helpers';

vi.setConfig({ testTimeout: 240_000 });

describe.skipIf(!hasTestDb)('Phase 5: finance and exams (e2e)', () => {
  let app: NestExpressApplication;
  let mail: FakeMail;
  let accounts: string;
  let reception: string;
  let instructor: string;
  let learnerId: string;
  let learnerCookie: string;
  let otherLearnerId: string;
  const run = Date.now().toString(36);
  const api = () => request(app.getHttpServer());

  let nicSeq = Math.floor(Math.random() * 90_000);
  async function newLearner(withPortal: boolean) {
    nicSeq++;
    const email = `fin.${run}.${nicSeq}@example.com`;
    const res = await api()
      .post('/api/v1/learners')
      .set('Cookie', reception)
      .send({
        fullName: `Finance Test Learner ${run} ${nicSeq}`,
        nameWithInitials: `F.T. Learner ${nicSeq}`,
        vehicleClasses: ['B'],
        personalAddress: 'No 3, Test Road, Bibile',
        mobile: '0770000002',
        nic: `1997100${String(nicSeq).padStart(5, '0')}`,
        dateOfBirth: '1997-04-09',
        district: 'Monaragala',
        ...(withPortal ? { email, createPortalAccount: true } : {}),
      })
      .expect(201);
    let cookie = '';
    if (withPortal) {
      const token = mail.lastToken(email, 'accept-invitation');
      const accepted = await api().post('/api/v1/auth/accept-invitation').send({ token, password: 'Learner123' }).expect(200);
      cookie = cookieFrom(accepted);
    }
    return { id: res.body.id as string, cookie };
  }

  const pay = (id: string, body: Record<string, unknown>, cookie = accounts) =>
    api()
      .post(`/api/v1/learners/${id}/payments`)
      .set('Cookie', cookie)
      .send({ method: 'CASH', idempotencyKey: randomUUID(), ...body });
  const account = (id = learnerId) => api().get(`/api/v1/learners/${id}/account`).set('Cookie', accounts).expect(200);

  beforeAll(async () => {
    ({ app, mail } = await createTestApp());
    accounts = await signIn(app, 'accounts@example.com');
    reception = await signIn(app, 'reception@example.com');
    instructor = await signIn(app, 'instructor@example.com');
    ({ id: learnerId, cookie: learnerCookie } = await newLearner(true));
    ({ id: otherLearnerId } = await newLearner(false));
  }, 180_000);

  afterAll(async () => {
    await app?.close();
  });

  it('records charges and payments, numbers receipts, and computes the balance', async () => {
    await api()
      .post(`/api/v1/learners/${learnerId}/charges`)
      .set('Cookie', accounts)
      .send({ description: 'Course fee (B)', amountCents: 45_000_00 })
      .expect(201);
    const paid = await pay(learnerId, { amountCents: 20_000_00 }).expect(201);
    expect(paid.body.receiptNo).toMatch(/^R\d{4}\/\d{5}$/);
    expect(paid.body.receivedBy).toEqual({ firstName: 'Anil', lastName: 'Ledger' });

    await pay(learnerId, { amountCents: 1_000_00, method: 'BANK_TRANSFER' }).expect(400); // reference needed
    const a = await account();
    expect(a.body.summary).toMatchObject({ chargedCents: 45_000_00, paidCents: 20_000_00, balanceCents: 25_000_00 });

    // Receptionists can look but not take money; instructors can't look.
    await pay(learnerId, { amountCents: 100 }, reception).expect(403);
    await api().get(`/api/v1/learners/${learnerId}/account`).set('Cookie', reception).expect(200);
    await api().get(`/api/v1/learners/${learnerId}/account`).set('Cookie', instructor).expect(403);
  });

  it('records a double-submitted form once and warns about a likely duplicate', async () => {
    const key = randomUUID();
    const [first, second] = await Promise.all([
      pay(learnerId, { amountCents: 3_000_00, idempotencyKey: key }),
      pay(learnerId, { amountCents: 3_000_00, idempotencyKey: key }),
    ]);
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body.id).toBe(first.body.id);

    const dup = await pay(learnerId, { amountCents: 3_000_00 }).expect(409);
    expect(dup.body.code).toBe('POSSIBLE_DUPLICATE');
    await pay(learnerId, { amountCents: 3_000_00, confirmDuplicate: true }).expect(201);
    expect((await account()).body.payments).toHaveLength(3);
  });

  it('gives every concurrent payment its own receipt number', async () => {
    const results = await Promise.all(
      [1, 2, 3, 4, 5].map((n) => pay(otherLearnerId, { amountCents: n * 100, confirmDuplicate: true })),
    );
    expect(results.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
    expect(new Set(results.map((r) => r.body.receiptNo)).size).toBe(5);
  });

  it('refunds and voids with adjustments, never editing the payment', async () => {
    const before = await account();
    const payment = before.body.payments.find((p: { amountCents: number }) => p.amountCents === 20_000_00);

    await api().post(`/api/v1/payments/${payment.id}/refunds`).set('Cookie', accounts)
      .send({ amountCents: 20_000_01, method: 'CASH', reason: 'Too much' }).expect(400);
    await api().post(`/api/v1/payments/${payment.id}/refunds`).set('Cookie', reception)
      .send({ amountCents: 100, method: 'CASH', reason: 'Nope' }).expect(403);
    const refunded = await api().post(`/api/v1/payments/${payment.id}/refunds`).set('Cookie', accounts)
      .send({ amountCents: 5_000_00, method: 'CASH', reason: 'Changed to a shorter course' }).expect(201);
    expect(refunded.body.payment).toMatchObject({ amountCents: 20_000_00, refundedCents: 5_000_00, netCents: 15_000_00 });

    await api().post(`/api/v1/payments/${payment.id}/void`).set('Cookie', accounts).send({ reason: 'Wrong learner' }).expect(409);

    const extra = before.body.payments.find((p: { amountCents: number; id: string }) => p.amountCents === 3_000_00);
    await api().post(`/api/v1/payments/${extra.id}/void`).set('Cookie', accounts).send({ reason: 'x' }).expect(400);
    const voided = await api().post(`/api/v1/payments/${extra.id}/void`).set('Cookie', accounts)
      .send({ reason: 'Entered twice by mistake' }).expect(200);
    expect(voided.body.payment).toMatchObject({ voided: true, amountCents: 3_000_00, netCents: 0 });
    await api().post(`/api/v1/payments/${extra.id}/void`).set('Cookie', accounts).send({ reason: 'Again' }).expect(409);

    // 45,000 − (20,000 + 3,000 + 3,000) + 5,000 refund + 3,000 void
    const after = await account();
    expect(after.body.summary).toMatchObject({ refundedCents: 5_000_00, voidedCents: 3_000_00, balanceCents: 27_000_00 });

    const balances = await api().get('/api/v1/finance/balances').set('Cookie', accounts).expect(200);
    expect(balances.body.learners.find((l: { learnerId: string }) => l.learnerId === learnerId).balanceCents).toBe(27_000_00);

    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date());
    const list = await api().get('/api/v1/payments').query({ from: today, to: today }).set('Cookie', accounts).expect(200);
    expect(list.body.totals.receivedCents).toBeGreaterThanOrEqual(26_000_00);
    expect(list.body.totals.netCents).toBe(list.body.totals.receivedCents - list.body.totals.refundedCents - list.body.totals.voidedCents);
  });

  it('shows learners only their own payments, and hides money from the learner history for instructors', async () => {
    const mine = await api().get('/api/v1/me/account').set('Cookie', learnerCookie).expect(200);
    expect(mine.body.learner.id).toBe(learnerId);
    expect(mine.body.summary.balanceCents).toBe(27_000_00);
    const receipt = await api().get(`/api/v1/me/payments/${mine.body.payments[0].id}`).set('Cookie', learnerCookie).expect(200);
    expect(receipt.body.school.name).toBeTruthy();

    const other = await account(otherLearnerId);
    await api().get(`/api/v1/me/payments/${other.body.payments[0].id}`).set('Cookie', learnerCookie).expect(404);
    await api().get(`/api/v1/payments/${other.body.payments[0].id}`).set('Cookie', learnerCookie).expect(403);
    await api().get(`/api/v1/learners/${otherLearnerId}/account`).set('Cookie', learnerCookie).expect(403);

    const forInstructor = await api().get(`/api/v1/learners/${learnerId}/timeline`).set('Cookie', instructor).expect(200);
    expect(forInstructor.body.some((e: { action: string }) => e.action.startsWith('finance.'))).toBe(false);
    const forAccounts = await api().get(`/api/v1/learners/${learnerId}/timeline`).set('Cookie', reception).expect(200);
    expect(forAccounts.body.map((e: { action: string }) => e.action)).toEqual(
      expect.arrayContaining(['finance.payment_recorded', 'finance.payment_refunded', 'finance.payment_voided']),
    );
  });

  it('tracks exam attempts and results, and shows readiness', async () => {
    const admin = await signIn(app, 'admin@example.com');
    const schedule = (body: Record<string, unknown>, cookie = admin) =>
      api().post(`/api/v1/learners/${learnerId}/exams`).set('Cookie', cookie).send(body);

    await schedule({ type: 'WRITTEN', examDate: '2026-11-02' }, instructor).expect(403);
    const first = await schedule({ type: 'WRITTEN', examDate: '2026-11-02', venue: 'DMT Monaragala' }).expect(201);
    expect(first.body).toMatchObject({ attemptNo: 1, result: 'SCHEDULED' });
    await schedule({ type: 'WRITTEN', examDate: '2026-11-20' }).expect(409); // already scheduled
    await api().post(`/api/v1/exams/${first.body.id}/result`).set('Cookie', admin).send({ result: 'FAILED', score: 30, scoreOutOf: 40 }).expect(200);

    const second = await schedule({ type: 'WRITTEN', examDate: '2026-11-20' }).expect(201);
    expect(second.body.attemptNo).toBe(2);
    await api().post(`/api/v1/exams/${second.body.id}/result`).set('Cookie', admin).send({ result: 'PASSED', score: 36, scoreOutOf: 40 }).expect(200);
    await schedule({ type: 'WRITTEN', examDate: '2026-11-25' }).expect(409); // already passed
    await api().delete(`/api/v1/exams/${second.body.id}`).set('Cookie', admin).expect(409); // has a result

    const future = await schedule({ type: 'MOCK', examDate: '2099-01-01' }).expect(201);
    await api().post(`/api/v1/exams/${future.body.id}/result`).set('Cookie', admin).send({ result: 'PASSED' }).expect(400);
    await api().delete(`/api/v1/exams/${future.body.id}`).set('Cookie', admin).expect(204);

    await schedule({ type: 'PRACTICAL', examDate: '2026-11-28' }).expect(400); // class needed
    await schedule({ type: 'PRACTICAL', vehicleClass: 'G', examDate: '2026-11-28' }).expect(400); // not their class
    const trial = await schedule({ type: 'PRACTICAL', vehicleClass: 'b', examDate: '2026-11-28', startTime: '09:30' }).expect(201);
    expect(trial.body).toMatchObject({ vehicleClass: { code: 'B' }, startTime: '09:30', attemptNo: 1 });
    const passed = await api().post(`/api/v1/exams/${trial.body.id}/result`).set('Cookie', admin).send({ result: 'PASSED' }).expect(200);
    expect(passed.body.suggestComplete).toBe(true);

    const view = await api().get(`/api/v1/learners/${learnerId}/exams`).set('Cookie', reception).expect(200);
    expect(view.body.exams).toHaveLength(3);
    const ready = Object.fromEntries(view.body.readiness.map((r: { key: string; done: boolean }) => [r.key, r.done]));
    expect(ready).toMatchObject({ written: true, practical: true, lessons: false });

    const mine = await api().get('/api/v1/me/exams').set('Cookie', learnerCookie).expect(200);
    expect(mine.body.exams).toHaveLength(3);
    const list = await api().get('/api/v1/exams').query({ from: '2026-11-01', to: '2026-11-30', type: 'WRITTEN' }).set('Cookie', reception).expect(200);
    expect(list.body.filter((e: { learner: { id: string } }) => e.learner.id === learnerId)).toHaveLength(2);
  });
});
