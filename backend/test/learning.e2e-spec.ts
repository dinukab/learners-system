import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { cookieFrom, createTestApp, hasTestDb, signIn, type FakeMail } from './helpers';

vi.setConfig({ testTimeout: 240_000 });

describe.skipIf(!hasTestDb)('Phase 4: online learning (e2e)', () => {
  let app: NestExpressApplication;
  let mail: FakeMail;
  let prisma: PrismaService;
  let content: string;
  let reception: string;
  let learnerB: string;
  let learnerBId: string;
  let learnerA1: string;
  let courseId: string;
  let lessonIds: string[];
  const run = Date.now().toString(36);
  const api = () => request(app.getHttpServer());

  let nicSeq = Math.floor(Math.random() * 90_000);
  async function portalLearner(classes: string[]) {
    nicSeq++;
    const email = `study.${run}.${nicSeq}@example.com`;
    const res = await api()
      .post('/api/v1/learners')
      .set('Cookie', reception)
      .send({
        fullName: `Study Test Learner ${run} ${nicSeq}`,
        nameWithInitials: `S.T. Learner ${nicSeq}`,
        vehicleClasses: classes,
        personalAddress: 'No 2, Test Road, Bibile',
        mobile: '0770000001',
        nic: `1996100${String(nicSeq).padStart(5, '0')}`,
        dateOfBirth: '1996-04-09',
        district: 'Monaragala',
        email,
        createPortalAccount: true,
      })
      .expect(201);
    const token = mail.lastToken(email, 'accept-invitation');
    const accepted = await api().post('/api/v1/auth/accept-invitation').send({ token, password: 'Learner123' }).expect(200);
    return { id: res.body.id as string, cookie: cookieFrom(accepted) };
  }

  const heartbeat = (lessonId: string, body: object, cookie = learnerB) =>
    api().post(`/api/v1/me/lessons/${lessonId}/progress`).set('Cookie', cookie).send(body);

  /** Pretends the last report was `seconds` ago. */
  const rewind = (lessonId: string, seconds: number) =>
    prisma.lessonProgress.update({
      where: { learnerId_lessonId: { learnerId: learnerBId, lessonId } },
      data: { lastHeartbeatAt: new Date(Date.now() - seconds * 1000) },
    });

  beforeAll(async () => {
    ({ app, mail } = await createTestApp());
    prisma = app.get(PrismaService);
    content = await signIn(app, 'content@example.com');
    reception = await signIn(app, 'reception@example.com');
    ({ id: learnerBId, cookie: learnerB } = await portalLearner(['B']));
    ({ cookie: learnerA1 } = await portalLearner(['A1']));
  }, 180_000);

  afterAll(async () => {
    await app?.close();
  });

  it('builds a course: only course managers edit, YouTube links are checked, publish needs a lesson', async () => {
    await api().post('/api/v1/courses').set('Cookie', reception).send({ title: 'Nope' }).expect(403);
    await api().post('/api/v1/courses').set('Cookie', content).send({ title: 'X', audience: 'VEHICLE_CLASSES' }).expect(400);

    const created = await api()
      .post('/api/v1/courses')
      .set('Cookie', content)
      .send({ title: `Road rules ${run}`, audience: 'VEHICLE_CLASSES', vehicleClasses: ['b'] })
      .expect(201);
    courseId = created.body.id;
    expect(created.body.status).toBe('DRAFT');
    expect(created.body.vehicleClasses).toEqual([{ code: 'B', name: expect.any(String) }]);

    await api().post(`/api/v1/courses/${courseId}/status`).set('Cookie', content).send({ status: 'PUBLISHED' }).expect(400);
    await api()
      .post(`/api/v1/courses/${courseId}/lessons`)
      .set('Cookie', content)
      .send({ title: 'Bad', youtubeUrl: 'https://vimeo.com/1', durationSeconds: 60 })
      .expect(400);

    await api()
      .post(`/api/v1/courses/${courseId}/lessons`)
      .set('Cookie', content)
      .send({ title: 'Signs', youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ?si=x', durationSeconds: 120 })
      .expect(201);
    const two = await api()
      .post(`/api/v1/courses/${courseId}/lessons`)
      .set('Cookie', content)
      .send({ title: 'Junctions', youtubeUrl: 'https://www.youtube.com/watch?v=aaaaaaaaaaa', durationSeconds: 300 })
      .expect(201);
    expect(two.body.lessons.map((l: { youtubeVideoId: string }) => l.youtubeVideoId)).toEqual(['dQw4w9WgXcQ', 'aaaaaaaaaaa']);
    lessonIds = two.body.lessons.map((l: { id: string }) => l.id);

    const reordered = await api()
      .put(`/api/v1/courses/${courseId}/lesson-order`)
      .set('Cookie', content)
      .send({ lessonIds: [...lessonIds].reverse() })
      .expect(200);
    expect(reordered.body.lessons.map((l: { title: string }) => l.title)).toEqual(['Junctions', 'Signs']);
    await api().put(`/api/v1/courses/${courseId}/lesson-order`).set('Cookie', content).send({ lessonIds: [lessonIds[0]] }).expect(400);
  });

  it('shows a course only to assigned learners once published', async () => {
    await api().get(`/api/v1/me/courses/${courseId}`).set('Cookie', learnerB).expect(404); // still a draft
    await api().post(`/api/v1/courses/${courseId}/status`).set('Cookie', content).send({ status: 'PUBLISHED' }).expect(200);

    const mine = await api().get('/api/v1/me/courses').set('Cookie', learnerB).expect(200);
    const listed = mine.body.find((c: { id: string }) => c.id === courseId);
    expect(listed).toMatchObject({ completedLessons: 0, countedLessons: 2, percent: 0 });

    const other = await api().get('/api/v1/me/courses').set('Cookie', learnerA1).expect(200);
    expect(other.body.some((c: { id: string }) => c.id === courseId)).toBe(false);
    await api().get(`/api/v1/me/courses/${courseId}`).set('Cookie', learnerA1).expect(403);
    await heartbeat(lessonIds[0], { positionSeconds: 1, ranges: [] }, learnerA1).expect(403);
    // Learners can't use staff routes.
    await api().get(`/api/v1/courses/${courseId}`).set('Cookie', learnerB).expect(403);
  });

  it('tracks watched seconds; opening or skipping ahead does not complete a lesson', async () => {
    const signs = lessonIds[0]; // 120 s
    const opened = await heartbeat(signs, { positionSeconds: 0, ranges: [] }).expect(200);
    expect(opened.body).toMatchObject({ watchedSeconds: 0, completedAt: null });

    // Claiming the whole video straight after opening it is refused.
    const skipped = await heartbeat(signs, { positionSeconds: 119, ranges: [[0, 120]] }).expect(200);
    expect(skipped.body).toMatchObject({ accepted: false, watchedSeconds: 0, completedAt: null, positionSeconds: 119 });

    // 40 s later: 40 s played, plus the same part again (counted once).
    await rewind(signs, 40);
    const part = await heartbeat(signs, { positionSeconds: 40, ranges: [[0, 40], [10, 30]] }).expect(200);
    expect(part.body).toMatchObject({ accepted: true, watchedSeconds: 40, completedAt: null });

    // 70 s later: the rest except the last 10 s → 110/120 ≥ 90 %.
    await rewind(signs, 70);
    const done = await heartbeat(signs, { positionSeconds: 110, ranges: [[40, 110]] }).expect(200);
    expect(done.body).toMatchObject({ accepted: true, watchedSeconds: 110, justCompleted: true });
    expect(done.body.completedAt).toBeTruthy();

    const course = await api().get(`/api/v1/me/courses/${courseId}`).set('Cookie', learnerB).expect(200);
    expect(course.body).toMatchObject({ completedLessons: 1, countedLessons: 2, percent: 50, completed: false });
    const lesson = course.body.lessons.find((l: { id: string }) => l.id === signs);
    expect(lesson.progress.positionSeconds).toBe(110); // resume point
    expect(course.body.nextLessonId).toBe(lessonIds[1]);
  });

  it('reports progress to staff, keeps started courses from deletion, and hides archived ones', async () => {
    const progress = await api().get(`/api/v1/courses/${courseId}/progress`).set('Cookie', content).expect(200);
    const row = progress.body.learners.find((l: { learnerId: string }) => l.learnerId === learnerBId);
    expect(row).toMatchObject({ completedLessons: 1, percent: 50, started: true });
    await api().get(`/api/v1/courses/${courseId}/progress`).set('Cookie', reception).expect(403);

    const perLearner = await api().get(`/api/v1/learners/${learnerBId}/learning`).set('Cookie', content).expect(200);
    expect(perLearner.body.courses.find((c: { id: string }) => c.id === courseId).completedLessons).toBe(1);

    await api().delete(`/api/v1/courses/${courseId}`).set('Cookie', content).expect(409);
    await api().post(`/api/v1/courses/${courseId}/status`).set('Cookie', content).send({ status: 'ARCHIVED' }).expect(200);
    await api().get(`/api/v1/me/courses/${courseId}`).set('Cookie', learnerB).expect(404);

    const audit = await prisma.auditLog.findMany({ where: { entityId: { in: [courseId, learnerBId] } }, select: { action: true } });
    expect(audit.map((a) => a.action)).toEqual(
      expect.arrayContaining(['course.created', 'course.lesson_added', 'course.published', 'course.archived', 'learner.lesson_completed']),
    );

    // A draft nobody has opened can be deleted.
    const draft = await api().post('/api/v1/courses').set('Cookie', content).send({ title: `Draft ${run}` }).expect(201);
    await api().delete(`/api/v1/courses/${draft.body.id}`).set('Cookie', content).expect(204);
  });
});
