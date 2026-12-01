import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { addDays, weekdayOf, zonedToUtc } from '../src/scheduling/zoned-time';
import { createTestApp, hasTestDb, signIn } from './helpers';

const TZ = 'Asia/Colombo';

// Many round trips to the remote test database per test.
vi.setConfig({ testTimeout: 240_000 });

/** A random open day (Mon–Sat) 30–400 days ahead, so runs don't collide. */
function futureOpenDate(): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
  let date = addDays(today, 30 + Math.floor(Math.random() * 370));
  while (weekdayOf(date) === 0) date = addDays(date, 1);
  return date;
}
const at = (date: string, hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return zonedToUtc(date, h * 60 + m, TZ).toISOString();
};

describe.skipIf(!hasTestDb)('Phase 3: scheduling (e2e)', () => {
  let app: NestExpressApplication;
  let admin: string;
  let reception: string;
  let demoInstructor: string;
  let instructorId: string;
  let vehicleId: string;
  const run = Date.now().toString(36);
  const date = futureOpenDate();
  const api = () => request(app.getHttpServer());

  let nicSeq = Math.floor(Math.random() * 90_000);
  async function newLearner(classes = ['B']) {
    nicSeq++;
    const res = await api()
      .post('/api/v1/learners')
      .set('Cookie', reception)
      .send({
        fullName: `Booking Test Learner ${run} ${nicSeq}`,
        nameWithInitials: `B.T. Learner ${nicSeq}`,
        vehicleClasses: classes,
        personalAddress: 'No 1, Test Road, Bibile',
        mobile: '0770000000',
        nic: `1995100${String(nicSeq).padStart(5, '0')}`,
        dateOfBirth: '1995-04-10',
        district: 'Monaragala',
      })
      .expect(201);
    return res.body.id as string;
  }

  const book = (learnerId: string, startAt: string, extra: Record<string, unknown> = {}) =>
    api()
      .post('/api/v1/bookings')
      .set('Cookie', reception)
      .send({ learnerId, vehicleClass: 'B', startAt, instructorId, vehicleId, ...extra });

  beforeAll(async () => {
    ({ app } = await createTestApp());
    admin = await signIn(app, 'admin@example.com');
    reception = await signIn(app, 'reception@example.com');
    demoInstructor = await signIn(app, 'instructor@example.com');

    // A fresh instructor and vehicle for this run.
    const user = await api()
      .post('/api/v1/users')
      .set('Cookie', admin)
      .send({ email: `instructor.${run}@example.com`, firstName: 'Run', lastName: run, roles: ['instructor'] })
      .expect(201);
    const instructor = await api()
      .post('/api/v1/instructors')
      .set('Cookie', admin)
      .send({ userId: user.body.id, vehicleClasses: ['B', 'B1'] })
      .expect(201);
    instructorId = instructor.body.id;
    expect(instructor.body.workingHours).toHaveLength(6); // Mon–Sat from the school's hours
    const vehicle = await api()
      .post('/api/v1/vehicles')
      .set('Cookie', admin)
      .send({ registrationNo: `cab-${run}`, make: 'Suzuki', model: 'Alto', vehicleClass: 'B', transmission: 'MANUAL' })
      .expect(201);
    expect(vehicle.body.registrationNo).toBe(`CAB-${run}`.toUpperCase());
    vehicleId = vehicle.body.id;
  }, 120_000);

  afterAll(async () => {
    await app?.close();
  });

  it('shows free 30-minute slots within opening hours', async () => {
    const res = await api()
      .get('/api/v1/bookings/availability')
      .query({ date, vehicleClass: 'B' })
      .set('Cookie', reception)
      .expect(200);
    expect(res.body.durationMinutes).toBe(30);
    expect(res.body.slots[0].time).toBe('08:00');
    expect(res.body.slots.at(-1).time).toBe('16:30');
    const nine = res.body.slots.find((s: { time: string }) => s.time === '09:00');
    expect(nine.instructorIds).toContain(instructorId);
    expect(nine.vehicleIds).toContain(vehicleId);
  });

  it('books a lesson, marks the learner in training, and blocks double-booking', async () => {
    const learner = await newLearner();
    const res = await book(learner, at(date, '09:00')).expect(201);
    expect(res.body.status).toBe('CONFIRMED');
    expect(res.body.durationMinutes).toBe(30);
    const l = await api().get(`/api/v1/learners/${learner}`).set('Cookie', reception).expect(200);
    expect(l.body.status).toBe('ACTIVE');

    const other = await newLearner();
    const clash = await book(other, at(date, '09:15'), { vehicleId: null }).expect(409);
    expect(clash.body.message).toMatch(/already has a lesson/);
    // Back-to-back is fine.
    await book(other, at(date, '09:30')).expect(201);
  });

  it('lets exactly one of two simultaneous requests win', async () => {
    const [a, b] = await Promise.all([newLearner(), newLearner()]);
    const results = await Promise.all([book(a, at(date, '11:00')), book(b, at(date, '11:00'))]);
    const codes = results.map((r) => r.status).sort((x, y) => x - y);
    expect(codes).toEqual([201, 409]);
  });

  it('enforces opening hours, classes, maintenance and leave', async () => {
    const learner = await newLearner(['B1']);
    await book(learner, at(date, '07:30')).expect(400); // before opening (class check comes after)
    const wrongClass = await book(learner, at(date, '13:00')).expect(400);
    expect(wrongClass.body.message).toMatch(/hasn’t applied for class B/);

    const learnerB = await newLearner();
    await book(learnerB, at(date, '16:45')).expect(400); // ends after 17:00

    const maintenance = await api()
      .patch(`/api/v1/vehicles/${vehicleId}`)
      .set('Cookie', admin)
      .send({ status: 'MAINTENANCE' })
      .expect(200);
    expect(maintenance.body.upcomingBookings.length).toBeGreaterThan(0);
    const blocked = await book(learnerB, at(date, '14:00')).expect(400);
    expect(blocked.body.message).toMatch(/maintenance/);
    await api().patch(`/api/v1/vehicles/${vehicleId}`).set('Cookie', admin).send({ status: 'AVAILABLE' }).expect(200);

    await api()
      .post(`/api/v1/instructors/${instructorId}/leave`)
      .set('Cookie', admin)
      .send({ startAt: at(date, '15:00'), endAt: at(date, '17:00'), reason: 'Medical' })
      .expect(201);
    const onLeave = await book(learnerB, at(date, '15:30')).expect(400);
    expect(onLeave.body.message).toMatch(/on leave/);
    const avail = await api()
      .get('/api/v1/bookings/availability')
      .query({ date, vehicleClass: 'B' })
      .set('Cookie', reception)
      .expect(200);
    const late = avail.body.slots.filter((s: { time: string; instructorIds: string[] }) =>
      s.time >= '15:00' && s.instructorIds.includes(instructorId),
    );
    expect(late).toEqual([]);
  });

  it('reschedules with a reason and cancels (freeing the slot)', async () => {
    const learner = await newLearner();
    const created = await book(learner, at(date, '12:00')).expect(201);
    await api().patch(`/api/v1/bookings/${created.body.id}`).set('Cookie', reception)
      .send({ startAt: at(date, '12:30') }).expect(400); // reason required
    const moved = await api()
      .patch(`/api/v1/bookings/${created.body.id}`)
      .set('Cookie', reception)
      .send({ startAt: at(date, '12:30'), reason: 'Learner asked for later' })
      .expect(200);
    expect(moved.body.startAt).toBe(at(date, '12:30'));
    expect(moved.body.rescheduleCount).toBe(1);

    await api().post(`/api/v1/bookings/${created.body.id}/cancel`).set('Cookie', reception)
      .send({ reason: 'Rain' }).expect(200);
    const again = await newLearner();
    await book(again, at(date, '12:30')).expect(201);

    const history = await api().get(`/api/v1/learners/${learner}/bookings`).set('Cookie', reception).expect(200);
    expect(history.body.bookings[0]).toMatchObject({ status: 'CANCELLED', cancelReason: 'Rain' });
  });

  it('records attendance and feedback; instructors only for their own lessons', async () => {
    const learner = await newLearner();
    const created = await book(learner, at(date, '10:00')).expect(201);
    const id = created.body.id;
    // Future lessons can't be marked yet.
    await api().post(`/api/v1/bookings/${id}/attendance`).set('Cookie', admin)
      .send({ attendance: 'PRESENT' }).expect(400);

    // Pretend the lesson happened earlier today.
    const prisma = app.get(PrismaService);
    const start = new Date(Date.now() - 2 * 3600_000);
    await prisma.booking.update({ where: { id }, data: { startAt: start, endAt: new Date(start.getTime() + 30 * 60_000) } });

    await api().post(`/api/v1/bookings/${id}/attendance`).set('Cookie', demoInstructor)
      .send({ attendance: 'PRESENT' }).expect(403); // not their lesson
    await api().post(`/api/v1/bookings/${id}/feedback`).set('Cookie', admin)
      .send({ ratings: { steering: 4 } }).expect(400); // attendance first

    const done = await api().post(`/api/v1/bookings/${id}/attendance`).set('Cookie', admin)
      .send({ attendance: 'LATE', actualMinutes: 20 }).expect(200);
    expect(done.body).toMatchObject({ status: 'COMPLETED', attendance: 'LATE', actualMinutes: 20 });

    const fb = await api().post(`/api/v1/bookings/${id}/feedback`).set('Cookie', admin)
      .send({ ratings: { steering: 4, parking: 2 }, notes: 'Practise reverse parking' }).expect(200);
    expect(fb.body.feedbackRatings).toEqual({ steering: 4, parking: 2 });

    const summary = await api().get(`/api/v1/learners/${learner}/bookings`).set('Cookie', reception).expect(200);
    expect(summary.body.summary).toMatchObject({ completedLessons: 1, completedMinutes: 20 });
  });

  it('lists bookings for a range and for "my" lessons', async () => {
    const from = zonedToUtc(date, 0, TZ).toISOString();
    const to = zonedToUtc(addDays(date, 1), 0, TZ).toISOString();
    const all = await api().get('/api/v1/bookings').query({ from, to, instructorId }).set('Cookie', reception).expect(200);
    expect(all.body.length).toBeGreaterThanOrEqual(4);
    const mine = await api().get('/api/v1/bookings').query({ from, to, instructorId: 'me' }).set('Cookie', demoInstructor).expect(200);
    expect(mine.body.every((b: { instructor: { id: string } }) => b.instructor.id !== instructorId)).toBe(true);
    // Learners can't use staff booking endpoints.
    const learner = await signIn(app, 'learner@example.com');
    await api().get('/api/v1/bookings').query({ from, to }).set('Cookie', learner).expect(403);
  });
});
