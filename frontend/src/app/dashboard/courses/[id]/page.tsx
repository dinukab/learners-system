"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDown, ArrowLeft, ArrowUp, Pencil, Play, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormError, FormField } from "@/components/form-field";
import { PermissionGate } from "@/components/permission-gate";
import { CourseStatusBadge } from "@/components/course-status-badge";
import { CourseAudienceFields } from "@/components/course-audience-fields";
import { YouTubePlayer } from "@/components/youtube-player";
import { ProgressBar } from "@/components/progress-bar";
import { useCan, useMe } from "@/hooks/use-me";
import { api, ApiError } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import {
  formatDuration,
  formatLength,
  parseDuration,
  parseYouTubeId,
  youtubeThumbnail,
  youtubeWatchUrl,
  type Course,
  type CourseAudience,
  type CourseLesson,
  type CourseProgress,
  type CourseStatus,
} from "@/lib/learning";

export default function CoursePage() {
  return (
    <PermissionGate permission="course.read">
      <CourseBuilder />
    </PermissionGate>
  );
}

function useCourseMutation(id: string) {
  const queryClient = useQueryClient();
  return (course: Course) => {
    queryClient.setQueryData(["course", id], course);
    queryClient.invalidateQueries({ queryKey: ["courses"] });
  };
}

function CourseBuilder() {
  const { id } = useParams<{ id: string }>();
  const can = useCan();
  const router = useRouter();
  const queryClient = useQueryClient();
  const onSaved = useCourseMutation(id);
  const [editing, setEditing] = useState(false);
  const [lessonDialog, setLessonDialog] = useState<CourseLesson | "new" | null>(null);
  const [preview, setPreview] = useState<CourseLesson | null>(null);
  const [removing, setRemoving] = useState<CourseLesson | null>(null);
  const [confirm, setConfirm] = useState<CourseStatus | "delete" | null>(null);

  const course = useQuery({
    queryKey: ["course", id],
    queryFn: ({ signal }) => api<Course>(`/courses/${id}`, { signal }),
  });

  const setStatus = useMutation({
    mutationFn: (status: CourseStatus) => api<Course>(`/courses/${id}/status`, { method: "POST", body: { status } }),
    onSuccess: (c) => {
      onSaved(c);
      setConfirm(null);
      toast.success(c.status === "PUBLISHED" ? "Published. Learners can watch it now." : c.status === "ARCHIVED" ? "Archived" : "Moved back to draft");
    },
    onError: (e) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: () => api(`/courses/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Course deleted");
      queryClient.invalidateQueries({ queryKey: ["courses"] });
      router.push("/dashboard/courses");
    },
    onError: (e) => {
      setConfirm(null);
      toast.error(e.message);
    },
  });
  const reorder = useMutation({
    mutationFn: (lessonIds: string[]) => api<Course>(`/courses/${id}/lesson-order`, { method: "PUT", body: { lessonIds } }),
    onSuccess: onSaved,
    onError: (e) => toast.error(e.message),
  });
  const removeLesson = useMutation({
    mutationFn: (lessonId: string) => api<Course>(`/course-lessons/${lessonId}`, { method: "DELETE" }),
    onSuccess: (c) => {
      onSaved(c);
      setRemoving(null);
      toast.success("Video removed");
    },
    onError: (e) => {
      setRemoving(null);
      toast.error(e.message);
    },
  });

  if (course.isPending) return <Skeleton className="h-64 w-full" />;
  if (course.isError) return <FormError messages={[course.error.message]} />;
  const c = course.data;
  const manage = can("course.manage");
  const publish = can("course.publish");

  const move = (index: number, delta: number) => {
    const ids = c.lessons.map((l) => l.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(index + delta, 0, moved);
    reorder.mutate(ids);
  };

  return (
    <>
      <Link href="/dashboard/courses" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Courses
      </Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold tracking-tight">
            {c.title} <CourseStatusBadge status={c.status} />
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {c.lessonCount} {c.lessonCount === 1 ? "video" : "videos"} · {formatLength(c.totalSeconds)} ·{" "}
            {c.audience === "ALL" ? "All learners" : `Classes ${c.vehicleClasses.map((v) => v.code).join(", ")}`}
            {c.publishedAt ? ` · published ${formatDateTime(c.publishedAt)}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {publish && c.status !== "PUBLISHED" ? (
            <Button disabled={c.lessons.length === 0 || setStatus.isPending} onClick={() => setConfirm("PUBLISHED")}>
              {c.status === "ARCHIVED" ? "Publish again" : "Publish"}
            </Button>
          ) : null}
          {publish && c.status === "PUBLISHED" ? (
            <>
              <Button variant="outline" onClick={() => setConfirm("DRAFT")}>
                Unpublish
              </Button>
              <Button variant="outline" onClick={() => setConfirm("ARCHIVED")}>
                Archive
              </Button>
            </>
          ) : null}
          {manage && c.status !== "PUBLISHED" ? (
            <Button variant="ghost" className="text-destructive" onClick={() => setConfirm("delete")}>
              <Trash2 /> Delete
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <Card className="content-start">
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
            <div>
              <CardTitle className="text-base">Videos</CardTitle>
              <CardDescription>Learners watch them in this order. A video counts as finished at 90 % watched.</CardDescription>
            </div>
            {manage ? (
              <Button size="sm" onClick={() => setLessonDialog("new")}>
                <Plus /> Add video
              </Button>
            ) : null}
          </CardHeader>
          <CardContent>
            {c.lessons.length === 0 ? (
              <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                No videos yet. Upload each video to YouTube as <strong>Unlisted</strong>, then add its link here.
              </p>
            ) : (
              <ol className="grid gap-2">
                {c.lessons.map((l, index) => (
                  <li key={l.id} className="flex items-center gap-3 rounded-lg border p-2">
                    <button
                      type="button"
                      onClick={() => setPreview(l)}
                      className="group relative w-28 shrink-0 overflow-hidden rounded-md bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none sm:w-36"
                      aria-label={`Preview ${l.title}`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element -- remote YouTube thumbnail */}
                      <img src={youtubeThumbnail(l.youtubeVideoId)} alt="" className="aspect-video w-full object-cover" loading="lazy" />
                      <span className="absolute inset-0 grid place-items-center bg-black/20 opacity-80 group-hover:opacity-100">
                        <Play className="size-6 fill-white text-white" aria-hidden />
                      </span>
                      <span className="absolute right-1 bottom-1 rounded bg-black/75 px-1 text-xs text-white">
                        {formatDuration(l.durationSeconds)}
                      </span>
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">
                        <span className="text-muted-foreground">{index + 1}.</span> {l.title}
                      </p>
                      {l.description ? <p className="line-clamp-2 text-sm text-muted-foreground">{l.description}</p> : null}
                      {!l.isRequired ? <p className="text-xs text-muted-foreground">Optional</p> : null}
                    </div>
                    {manage ? (
                      <div className="flex shrink-0 flex-col gap-1 sm:flex-row">
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label="Move up"
                          disabled={index === 0 || reorder.isPending}
                          onClick={() => move(index, -1)}
                        >
                          <ArrowUp />
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label="Move down"
                          disabled={index === c.lessons.length - 1 || reorder.isPending}
                          onClick={() => move(index, 1)}
                        >
                          <ArrowDown />
                        </Button>
                        <Button size="icon-sm" variant="ghost" aria-label={`Edit ${l.title}`} onClick={() => setLessonDialog(l)}>
                          <Pencil />
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          className="text-destructive"
                          aria-label={`Remove ${l.title}`}
                          onClick={() => setRemoving(l)}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>

        <Card className="content-start">
          <CardHeader className="flex flex-row items-start justify-between gap-2">
            <CardTitle className="text-base">Course details</CardTitle>
            {manage && !editing ? (
              <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                <Pencil /> Edit
              </Button>
            ) : null}
          </CardHeader>
          <CardContent>
            {editing ? (
              <CourseDetailsForm course={c} onDone={() => setEditing(false)} />
            ) : (
              <dl className="grid gap-3 text-sm">
                <div>
                  <dt className="text-muted-foreground">Description</dt>
                  <dd className="whitespace-pre-wrap">{c.description || "—"}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Who can watch</dt>
                  <dd>
                    {c.audience === "ALL"
                      ? "All learners"
                      : c.vehicleClasses.map((v) => `${v.code} (${v.name})`).join(", ")}
                  </dd>
                </div>
              </dl>
            )}
          </CardContent>
        </Card>
      </div>

      {can("learning.progress.read") ? <ProgressCard courseId={id} /> : null}

      {lessonDialog ? (
        <LessonDialog courseId={id} lesson={lessonDialog === "new" ? null : lessonDialog} onClose={() => setLessonDialog(null)} />
      ) : null}
      {preview ? (
        <Dialog open onOpenChange={(o) => (o ? null : setPreview(null))}>
          <DialogContent className="sm:max-w-3xl">
            <DialogHeader>
              <DialogTitle>{preview.title}</DialogTitle>
              <DialogDescription>Preview. Watching here isn’t counted as anyone’s progress.</DialogDescription>
            </DialogHeader>
            <YouTubePlayer key={preview.id} videoId={preview.youtubeVideoId} title={preview.title} />
          </DialogContent>
        </Dialog>
      ) : null}
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => (o ? null : setRemoving(null))}
        title="Remove this video?"
        description={`“${removing?.title}” and learners’ progress on it will be removed from the course. The video stays on YouTube.`}
        confirmLabel="Remove"
        destructive
        pending={removeLesson.isPending}
        onConfirm={() => removing && removeLesson.mutate(removing.id)}
      />
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => (o ? null : setConfirm(null))}
        title={
          confirm === "PUBLISHED"
            ? "Publish this course?"
            : confirm === "ARCHIVED"
              ? "Archive this course?"
              : confirm === "DRAFT"
                ? "Unpublish this course?"
                : "Delete this course?"
        }
        description={
          confirm === "PUBLISHED"
            ? "Learners it is meant for will see it in their portal straight away."
            : confirm === "delete"
              ? "This can’t be undone. Courses learners have started can only be archived."
              : "Learners will no longer see it. Their progress is kept and comes back if you publish it again."
        }
        confirmLabel={confirm === "PUBLISHED" ? "Publish" : confirm === "ARCHIVED" ? "Archive" : confirm === "DRAFT" ? "Unpublish" : "Delete"}
        destructive={confirm === "delete"}
        pending={setStatus.isPending || remove.isPending}
        onConfirm={() => (confirm === "delete" ? remove.mutate() : confirm && setStatus.mutate(confirm))}
      />
    </>
  );
}

function CourseDetailsForm({ course, onDone }: { course: Course; onDone: () => void }) {
  const onSaved = useCourseMutation(course.id);
  const [title, setTitle] = useState(course.title);
  const [description, setDescription] = useState(course.description ?? "");
  const [audience, setAudience] = useState<CourseAudience>(course.audience);
  const [classes, setClasses] = useState(course.vehicleClasses.map((v) => v.code));
  const save = useMutation({
    mutationFn: () =>
      api<Course>(`/courses/${course.id}`, {
        method: "PATCH",
        body: { title, description: description || null, audience, vehicleClasses: audience === "ALL" ? [] : classes },
      }),
    onSuccess: (c) => {
      onSaved(c);
      toast.success("Course saved");
      onDone();
    },
  });
  return (
    <div className="grid gap-4">
      <FormError messages={save.error instanceof ApiError ? save.error.messages : null} />
      <FormField label="Title" name="course-title" value={title} maxLength={150} onChange={(e) => setTitle(e.target.value)} />
      <div className="grid gap-1.5">
        <Label htmlFor="course-description">Description</Label>
        <Textarea id="course-description" rows={4} maxLength={5000} value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <CourseAudienceFields
        audience={audience}
        classes={classes}
        onChange={(a, c) => {
          setAudience(a);
          setClasses(c);
        }}
      />
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button
          disabled={!title.trim() || (audience === "VEHICLE_CLASSES" && classes.length === 0) || save.isPending}
          onClick={() => save.mutate()}
        >
          {save.isPending ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}

function LessonDialog({ courseId, lesson, onClose }: { courseId: string; lesson: CourseLesson | null; onClose: () => void }) {
  const onSaved = useCourseMutation(courseId);
  const [url, setUrl] = useState(lesson ? youtubeWatchUrl(lesson.youtubeVideoId) : "");
  const [title, setTitle] = useState(lesson?.title ?? "");
  const [description, setDescription] = useState(lesson?.description ?? "");
  const [duration, setDuration] = useState(lesson ? formatDuration(lesson.durationSeconds) : "");
  const [isRequired, setIsRequired] = useState(lesson?.isRequired ?? true);
  const videoId = parseYouTubeId(url);
  const seconds = parseDuration(duration);

  const save = useMutation({
    mutationFn: () => {
      const body = { title, description: description || null, youtubeUrl: url, durationSeconds: seconds, isRequired };
      return lesson
        ? api<Course>(`/course-lessons/${lesson.id}`, { method: "PATCH", body })
        : api<Course>(`/courses/${courseId}/lessons`, { method: "POST", body });
    },
    onSuccess: (c) => {
      onSaved(c);
      toast.success(lesson ? "Video saved" : "Video added");
      onClose();
    },
  });

  return (
    <Dialog open onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{lesson ? "Edit video" : "Add a video"}</DialogTitle>
          <DialogDescription>
            On YouTube, set the video’s visibility to <strong>Unlisted</strong> (not Private), then copy its link.
          </DialogDescription>
        </DialogHeader>
        <FormError messages={save.error instanceof ApiError ? save.error.messages : null} />
        <div className="grid gap-4">
          <FormField
            label="YouTube link"
            name="youtube-url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://youtu.be/…"
            error={url.trim() && !videoId ? "That is not a YouTube video link" : undefined}
          />
          {videoId ? (
            <YouTubePlayer
              key={videoId}
              videoId={videoId}
              title="Video preview"
              onReady={(d) => {
                if (d > 0) setDuration(formatDuration(d));
              }}
            />
          ) : null}
          <FormField label="Title" name="lesson-title" value={title} maxLength={150} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Lesson 1: Road signs" />
          <FormField
            label="Length (minutes:seconds)"
            name="duration"
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
            placeholder="12:30"
            hint="Filled in from the video once it loads."
            error={duration.trim() && !seconds ? "Write it like 12:30" : undefined}
            className="max-w-40"
          />
          <div className="grid gap-1.5">
            <Label htmlFor="lesson-description">What learners will learn (optional)</Label>
            <Textarea id="lesson-description" rows={3} maxLength={5000} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <label className="flex items-start gap-2 text-sm">
            <Checkbox checked={isRequired} onCheckedChange={(v) => setIsRequired(!!v)} className="mt-0.5" />
            <span>
              Required to finish the course
              <span className="block text-muted-foreground">Optional videos don’t count towards course completion.</span>
            </span>
          </label>
          {lesson && videoId && (videoId !== lesson.youtubeVideoId || seconds !== lesson.durationSeconds) ? (
            <p className="rounded-md bg-amber-100 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
              Changing the video resets learners’ watched time on it. Learners who already finished it stay finished.
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!videoId || !title.trim() || !seconds || save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? "Saving…" : lesson ? "Save" : "Add video"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ProgressCard({ courseId }: { courseId: string }) {
  const { data: me } = useMe();
  const progress = useQuery({
    queryKey: ["course-progress", courseId],
    queryFn: ({ signal }) => api<CourseProgress>(`/courses/${courseId}/progress`, { signal }),
  });
  const rows = progress.data?.learners ?? [];
  const finished = rows.filter((r) => r.completed).length;
  const started = rows.filter((r) => r.started).length;
  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle className="text-base">Learner progress</CardTitle>
        <CardDescription>
          {progress.data
            ? `${rows.length} learners can watch this course · ${started} started · ${finished} finished`
            : "Learners this course is meant for."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {progress.isPending ? (
          <Skeleton className="h-24 w-full" />
        ) : progress.isError ? (
          <FormError messages={[progress.error.message]} />
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No learners match this course yet.</p>
        ) : (
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Learner</TableHead>
                  <TableHead>Progress</TableHead>
                  <TableHead className="hidden sm:table-cell">Last watched</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.learnerId}>
                    <TableCell>
                      <Link href={`/dashboard/learners/${r.learnerId}`} className="font-medium underline-offset-4 hover:underline">
                        {r.nameWithInitials}
                      </Link>
                      <span className="block font-mono text-xs text-muted-foreground">{r.registrationNo}</span>
                      {!r.hasPortalAccount ? <span className="block text-xs text-amber-700 dark:text-amber-300">No portal account</span> : null}
                    </TableCell>
                    <TableCell>
                      <ProgressBar percent={r.percent} />
                      <span className="text-xs text-muted-foreground">
                        {r.completedLessons}/{r.countedLessons} videos{r.completed ? " · finished" : ""}
                      </span>
                    </TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground sm:table-cell">
                      {r.lastActivityAt ? formatDateTime(r.lastActivityAt, me?.school.timezone) : "Not started"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
