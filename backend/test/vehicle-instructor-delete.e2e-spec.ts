import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { addDays, weekdayOf, zonedToUtc } from '../src/scheduling/zoned-time';
import { createTestApp, hasTestDb, signIn } from './helpers';

const TZ = 'Asia/Colombo';
vi.setConfig({ testTimeout: 240_000 });

function futureOpenDate(): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
  let date = addDays(today, 30 + Math.floor(Math.random() * 370));
  while (weekdayOf(date) === 0) date = addDays(date, 1);
  return date;
}

describe.skipIf(!hasTestDb)('Delete vehicles and instructors (e2e)', () => {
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

  it('refuses while lessons are upcoming, then hides both, keeps history and allows reuse', async () => {
    const user = await api().post('/api/v1/users').set('Cookie', admin)
      .send({ email: `del.instr.${run}@example.com`, firstName: 'Del', lastName: run, roles: ['instructor'], password: 'Start12345' })
      .expect(201);
    const instructor = await api().post('/api/v1/instructors').set('Cookie', admin)
      .send({ userId: user.body.id, vehicleClasses: ['B'] }).expect(201);
    const reg = `del-${run}`;
    const vehicle = await api().post('/api/v1/vehicles').set('Cookie', admin)
      .send({ registrationNo: reg, make: 'Suzuki', model: 'Alto', vehicleClass: 'B', transmission: 'MANUAL' }).expect(201);

    const nic = `1996200${String(Math.floor(Math.random() * 99_999)).padStart(5, '0')}`;
    const learner = await api().post('/api/v1/learners').set('Cookie', admin)
      .send({
        fullName: `Delete Test Learner ${run}`, nameWithInitials: 'D.T. Learner', vehicleClasses: ['B'],
        personalAddress: 'No 1, Test Road', mobile: '0770000000', nic, dateOfBirth: '1996-04-10', district: 'Monaragala',
      })
      .expect(201);
    const date = futureOpenDate();
    const booking = await api().post('/api/v1/bookings').set('Cookie', admin)
      .send({
        learnerId: learner.body.id, vehicleClass: 'B', startAt: zonedToUtc(date, 10 * 60, TZ).toISOString(),
        instructorId: instructor.body.id, vehicleId: vehicle.body.id,
      })
      .expect(201);

    // Upcoming lesson blocks both deletes.
    const v409 = await api().delete(`/api/v1/vehicles/${vehicle.body.id}`).set('Cookie', admin).expect(409);
    expect(v409.body.message).toMatch(/upcoming lesson/);
    await api().delete(`/api/v1/instructors/${instructor.body.id}`).set('Cookie', admin).expect(409);

    await api().post(`/api/v1/bookings/${booking.body.id}/cancel`).set('Cookie', admin).send({ reason: 'Test' }).expect(200);
    await api().delete(`/api/v1/vehicles/${vehicle.body.id}`).set('Cookie', admin).expect(204);
    await api().delete(`/api/v1/instructors/${instructor.body.id}`).set('Cookie', admin).expect(204);

    // Gone from lists and detail pages.
    await api().get(`/api/v1/vehicles/${vehicle.body.id}`).set('Cookie', admin).expect(404);
    await api().get(`/api/v1/instructors/${instructor.body.id}`).set('Cookie', admin).expect(404);
    const vehicles = await api().get('/api/v1/vehicles?all=true').set('Cookie', admin).expect(200);
    expect(vehicles.body.some((v: { id: string }) => v.id === vehicle.body.id)).toBe(false);
    const instructors = await api().get('/api/v1/instructors?all=true').set('Cookie', admin).expect(200);
    expect(instructors.body.some((i: { id: string }) => i.id === instructor.body.id)).toBe(false);

    // The past booking still shows who and what it was.
    const kept = await api().get(`/api/v1/bookings/${booking.body.id}`).set('Cookie', admin).expect(200);
    expect(kept.body.vehicle.registrationNo).toBe(reg.toUpperCase());

    // The staff account stays; it can be made an instructor again (same profile comes back).
    await api().get(`/api/v1/users/${user.body.id}`).set('Cookie', admin).expect(200);
    const candidates = await api().get('/api/v1/instructors/candidates').set('Cookie', admin).expect(200);
    expect(candidates.body.some((c: { id: string }) => c.id === user.body.id)).toBe(true);
    const again = await api().post('/api/v1/instructors').set('Cookie', admin)
      .send({ userId: user.body.id, vehicleClasses: ['B'] }).expect(201);
    expect(again.body.id).toBe(instructor.body.id);
    expect(again.body.isActive).toBe(true);

    // The registration number can be used for a new vehicle.
    await api().post('/api/v1/vehicles').set('Cookie', admin)
      .send({ registrationNo: reg, make: 'Toyota', model: 'Vitz', vehicleClass: 'B', transmission: 'MANUAL' }).expect(201);
  });

  it('requires the manage permission', async () => {
    const reception = await signIn(app, 'reception@example.com');
    const list = await api().get('/api/v1/vehicles').set('Cookie', admin).expect(200);
    if (list.body[0]) await api().delete(`/api/v1/vehicles/${list.body[0].id}`).set('Cookie', reception).expect(403);
  });
});
