import { MailSmtpError } from '@nestjs/mail';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { RemindersService } from '../src/notifications/reminders.service';
import { EmailWorker } from '../src/notifications/email-worker';
import { addDays, weekdayOf, zonedToUtc } from '../src/scheduling/zoned-time';
import { cookieFrom, createTestApp, hasTestDb, signIn, type FakeMail } from './helpers';

vi.setConfig({ testTimeout: 240_000 });

const TZ = 'Asia/Colombo';
const todayCol = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());

describe.skipIf(!hasTestDb)('Phase 6: notifications and reports (e2e)', () => {
  let app: NestExpressApplication;
  let mail: FakeMail;
  let prisma: PrismaService;
  let schoolId: string;
  let admin: string;
  let reception: string;
  let accounts: string;
  let instructor: string;
  let instructorId: string;
  let learnerId: string;
  let learnerUserId: string;
  let learnerEmail: string;
  let learner: string;
  const run = Date.now().toString(36);
  const api = () => request(app.getHttpServer());
  const bell = (cookie: string) => api().get('/api/v1/notifications').set('Cookie', cookie).expect(200);

  beforeAll(async () => {
    ({ app, mail } = await createTestApp());
    prisma = app.get(PrismaService);
    admin = await signIn(app, 'admin@example.com');
    reception = await signIn(app, 'reception@example.com');
    accounts = await signIn(app, 'accounts@example.com');
    instructor = await signIn(app, 'instructor@example.com');
    instructorId = (await api().get('/api/v1/instructors/me').set('Cookie', instructor).expect(200)).body.id;

    learnerEmail = `notify.${run}@example.com`;
    const nic = `1998100${String(Math.floor(Math.random() * 100_000)).padStart(5, '0')}`;
    const created = await api()
      .post('/api/v1/learners')
      .set('Cookie', reception)
      .send({
        fullName: `Notify Test Learner ${run}`,
        nameWithInitials: `N.T. Learner ${run}`,
        vehicleClasses: ['B'],
        personalAddress: 'No 4, Test Road, Bibile',
        mobile: '0770000003',
        nic,
        dateOfBirth: '1998-04-09',
        district: 'Monaragala',
        email: learnerEmail,
        createPortalAccount: true,
      })
      .expect(201);
    learnerId = created.body.id;
    const token = mail.lastToken(learnerEmail, 'accept-invitation');
    learner = cookieFrom(await api().post('/api/v1/auth/accept-invitation').send({ token, password: 'Learner123' }).expect(200));
    const row = await prisma.learner.findUniqueOrThrow({ where: { id: learnerId }, select: { userId: true, schoolId: true } });
    learnerUserId = row.userId!;
    schoolId = row.schoolId;
  }, 180_000);

  afterAll(async () => {
    await app?.close();
  });

  it('notifies the learner and the instructor about booking changes, with emails queued', async () => {
    // A random open day far ahead, so runs don't collide on the demo instructor.
    let date = addDays(todayCol(), 60 + Math.floor(Math.random() * 300));
    while (weekdayOf(date) === 0) date = addDays(date, 1);
    const minute = 8 * 60 + 30 * Math.floor(Math.random() * 16);
    const booked = await api()
      .post('/api/v1/bookings')
      .set('Cookie', reception)
      .send({ learnerId, vehicleClass: 'B', instructorId, startAt: zonedToUtc(date, minute, TZ).toISOString() })
      .expect(201);

    const mine = await bell(learner);
    expect(mine.body.items[0]).toMatchObject({ type: 'booking.booked', title: 'Driving lesson booked', link: '/portal/schedule' });
    expect(mine.body.unread).toBeGreaterThanOrEqual(1);
    const theirs = await bell(instructor);
    expect(theirs.body.items.some((n: { body: string }) => n.body.includes(`N.T. Learner ${run}`))).toBe(true);
    const queued = await prisma.emailDelivery.findFirst({ where: { to: learnerEmail, subject: { startsWith: 'Driving lesson booked' } } });
    expect(queued?.status).toBe('PENDING');
    expect(queued?.text).toContain('http://localhost:3000/portal/schedule');

    await api().post(`/api/v1/bookings/${booked.body.id}/cancel`).set('Cookie', reception).send({ reason: 'Instructor unwell' }).expect(200);
    const after = await bell(learner);
    expect(after.body.items[0]).toMatchObject({ type: 'booking.cancelled' });
    expect(after.body.items[0].body).toContain('Instructor unwell');
  });

  it('marks notifications read, only for their owner', async () => {
    const mine = await bell(learner);
    const first = mine.body.items[0];
    await api().post(`/api/v1/notifications/${first.id}/read`).set('Cookie', instructor).expect(404);
    const read = await api().post(`/api/v1/notifications/${first.id}/read`).set('Cookie', learner).expect(200);
    expect(read.body.unread).toBe(mine.body.unread - 1);
    await api().post('/api/v1/notifications/read-all').set('Cookie', learner).expect(200);
    expect((await api().get('/api/v1/notifications/unread-count').set('Cookie', learner).expect(200)).body.unread).toBe(0);
  });

  it('sends lesson, exam and expiry reminders once', async () => {
    const reminders = app.get(RemindersService);
    // A lesson in 3 hours (made directly: it may fall outside opening hours).
    const startAt = new Date(Date.now() + 3 * 3_600_000 + Math.floor(Math.random() * 3_600_000));
    const vehicleClass = await prisma.vehicleClass.findUniqueOrThrow({ where: { code: 'B' } });
    const booking = await prisma.booking.create({
      data: {
        schoolId,
        learnerId,
        instructorId,
        vehicleClassId: vehicleClass.id,
        startAt,
        endAt: new Date(startAt.getTime() + 30 * 60_000),
        status: 'CONFIRMED',
      },
    });
    await api()
      .post(`/api/v1/learners/${learnerId}/exams`)
      .set('Cookie', admin)
      .send({ type: 'WRITTEN', examDate: addDays(todayCol(), 2), venue: 'DMT Monaragala' })
      .expect(201);
    const vehicle = await api()
      .post('/api/v1/vehicles')
      .set('Cookie', admin)
      .send({
        registrationNo: `ntf-${run}`,
        make: 'Toyota',
        model: 'Vitz',
        vehicleClass: 'B',
        transmission: 'MANUAL',
        insuranceExpiry: addDays(todayCol(), 10),
      })
      .expect(201);

    try {
      const first = await reminders.runAll(new Date(), schoolId);
      expect(first.lessons).toBeGreaterThanOrEqual(1);
      expect(first.exams).toBeGreaterThanOrEqual(1);
      expect(first.expiries).toBeGreaterThanOrEqual(1);

      const types = (await bell(learner)).body.items.map((n: { type: string }) => n.type);
      expect(types).toEqual(expect.arrayContaining(['reminder.lesson', 'reminder.exam']));
      const staff = await bell(admin);
      const alert = staff.body.items.find((n: { link: string }) => n.link === `/dashboard/vehicles/${vehicle.body.id}`);
      expect(alert).toMatchObject({ type: 'alert.vehicle_expiry' });

      // Running again sends nothing new for these.
      const again = await reminders.runAll(new Date(), schoolId);
      const count = await prisma.notification.count({ where: { userId: learnerUserId, type: { startsWith: 'reminder.' } } });
      expect(count).toBe(2);
      expect(again.lessons).toBe(0);
    } finally {
      await prisma.booking.delete({ where: { id: booking.id } });
      await prisma.vehicle.update({ where: { id: vehicle.body.id }, data: { status: 'RETIRED' } });
    }
  });

  it('retries a failing email, gives up after the last attempt, and an admin can resend it', async () => {
    const worker = app.get(EmailWorker);
    const to = `bounce.${run}@example.com`;
    const email = await prisma.emailDelivery.create({ data: { schoolId, to, subject: 'Test', text: 'Hello' } });
    const send = vi.spyOn(mail, 'send').mockImplementation(async (m) => {
      if (m.to === to) throw new Error('SMTP down');
      mail.sent.push(m);
    });
    const drain = async () => {
      for (let i = 0; i < 10; i++) {
        const r = await worker.processDue();
        if (r.sent + r.failed + r.retrying === 0) break;
      }
    };
    try {
      await drain();
      let row = await prisma.emailDelivery.findUniqueOrThrow({ where: { id: email.id } });
      expect(row).toMatchObject({ status: 'PENDING', attempts: 1, lastError: 'SMTP down' });
      expect(row.nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + 30_000); // backing off

      await prisma.emailDelivery.update({ where: { id: email.id }, data: { attempts: 4, nextAttemptAt: new Date() } });
      await drain();
      row = await prisma.emailDelivery.findUniqueOrThrow({ where: { id: email.id } });
      expect(row).toMatchObject({ status: 'FAILED', attempts: 5 });

      const log = await api().get('/api/v1/email-log').query({ status: 'FAILED' }).set('Cookie', admin).expect(200);
      expect(log.body.emails.some((e: { id: string }) => e.id === email.id)).toBe(true);
      await api().get('/api/v1/email-log').set('Cookie', reception).expect(403);
      await api().post(`/api/v1/email-log/${email.id}/retry`).set('Cookie', admin).expect(200);

      send.mockRestore();
      await drain();
      row = await prisma.emailDelivery.findUniqueOrThrow({ where: { id: email.id } });
      expect(row.status).toBe('SENT');
      expect(mail.sent.some((m) => m.to === to)).toBe(true);
    } finally {
      send.mockRestore();
    }
  });

  it('gives up at once on a permanent SMTP rejection', async () => {
    const worker = app.get(EmailWorker);
    const to = `unknown.${run}@example.com`;
    const email = await prisma.emailDelivery.create({ data: { schoolId, to, subject: 'Test', text: 'Hello' } });
    const send = vi.spyOn(mail, 'send').mockImplementation(async (m) => {
      if (m.to === to) throw new MailSmtpError('RCPT TO', { code: 550, text: 'User unknown' });
      mail.sent.push(m);
    });
    try {
      await worker.processDue();
      const row = await prisma.emailDelivery.findUniqueOrThrow({ where: { id: email.id } });
      expect(row).toMatchObject({ status: 'FAILED', attempts: 1 });
    } finally {
      send.mockRestore();
    }
  });

  it('shows dashboard sections and reports by permission', async () => {
    const full = await api().get('/api/v1/dashboard').set('Cookie', admin).expect(200);
    expect(full.body.learners.total).toBeGreaterThan(0);
    expect(full.body.finance).toHaveProperty('outstandingCents');
    expect(full.body.lessons).toHaveProperty('list');

    const forInstructor = await api().get('/api/v1/dashboard').set('Cookie', instructor).expect(200);
    expect(forInstructor.body.finance).toBeNull();
    expect(forInstructor.body.lessons).not.toBeNull();

    const from = addDays(todayCol(), -30);
    const to = addDays(todayCol(), 400);
    const lessons = await api().get('/api/v1/reports/lessons').query({ from, to }).set('Cookie', admin).expect(200);
    expect(lessons.body.perDay).toHaveLength(431);
    expect(lessons.body.totals.cancelled).toBeGreaterThanOrEqual(1);

    const learners = await api().get('/api/v1/reports/learners').query({ from: addDays(todayCol(), -400), to: todayCol() }).set('Cookie', admin).expect(200);
    expect(learners.body.total).toBeGreaterThan(0);
    expect(learners.body.byClass.some((c: { code: string }) => c.code === 'B')).toBe(true);

    await api().get('/api/v1/reports/lessons').query({ from, to }).set('Cookie', reception).expect(403);
    await api().get('/api/v1/reports/finance').query({ from, to: todayCol() }).set('Cookie', accounts).expect(200);
    await api().get('/api/v1/reports/finance').query({ from: to, to: from }).set('Cookie', accounts).expect(400);
    for (const path of ['instructors', 'vehicles', 'exams']) {
      await api().get(`/api/v1/reports/${path}`).query({ from, to }).set('Cookie', admin).expect(200);
    }
    await api().get('/api/v1/reports/learning').set('Cookie', admin).expect(200);
    await api().get('/api/v1/reports/learning').set('Cookie', learner).expect(403);
  });
});
