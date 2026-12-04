"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, PlayCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/page-header";
import { PermissionGate } from "@/components/permission-gate";
import { FormError, FormField } from "@/components/form-field";
import { CourseStatusBadge } from "@/components/course-status-badge";
import { CourseAudienceFields } from "@/components/course-audience-fields";
import { useCan } from "@/hooks/use-me";
import { api, ApiError } from "@/lib/api";
import { formatLength, type Course, type CourseAudience, type CourseSummary } from "@/lib/learning";

export default function CoursesPage() {
  return (
    <PermissionGate permission="course.read">
      <CourseList />
    </PermissionGate>
  );
}

function CourseList() {
  const can = useCan();
  const [adding, setAdding] = useState(false);
  const courses = useQuery({
    queryKey: ["courses"],
    queryFn: ({ signal }) => api<CourseSummary[]>("/courses", { signal }),
  });
  return (
    <>
      <PageHeader
        title="Online courses"
        description="Theory videos learners watch in their portal. Videos are unlisted YouTube videos."
        actions={
          can("course.manage") ? (
            <Button onClick={() => setAdding(true)}>
              <Plus /> New course
            </Button>
          ) : null
        }
      />
      {courses.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : courses.isError ? (
        <FormError messages={["Could not load courses."]} />
      ) : courses.data.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          No courses yet. Create a course, add your YouTube videos as lessons, then publish it.
        </p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {courses.data.map((c) => (
            <li key={c.id}>
              <Link
                href={`/dashboard/courses/${c.id}`}
                className="block h-full rounded-xl border p-4 transition-colors hover:bg-muted/30 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-medium">{c.title}</h2>
                  <CourseStatusBadge status={c.status} />
                </div>
                {c.description ? <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{c.description}</p> : null}
                <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <PlayCircle className="size-3.5" aria-hidden />
                    {c.lessonCount} {c.lessonCount === 1 ? "video" : "videos"} · {formatLength(c.totalSeconds)}
                  </span>
                  <span>
                    {c.audience === "ALL" ? "All learners" : `Classes ${c.vehicleClasses.map((v) => v.code).join(", ")}`}
                  </span>
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {adding ? <NewCourseDialog onClose={() => setAdding(false)} /> : null}
    </>
  );
}

function NewCourseDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [audience, setAudience] = useState<CourseAudience>("ALL");
  const [classes, setClasses] = useState<string[]>([]);
  const create = useMutation({
    mutationFn: () =>
      api<Course>("/courses", {
        method: "POST",
        body: { title, description: description || null, audience, vehicleClasses: audience === "ALL" ? [] : classes },
      }),
    onSuccess: (c) => {
      toast.success("Course created. Now add its videos.");
      queryClient.invalidateQueries({ queryKey: ["courses"] });
      router.push(`/dashboard/courses/${c.id}`);
    },
  });
  const invalid = !title.trim() || (audience === "VEHICLE_CLASSES" && classes.length === 0);
  return (
    <Dialog open onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>New course</DialogTitle>
          <DialogDescription>Learners can’t see it until you publish it.</DialogDescription>
        </DialogHeader>
        <FormError messages={create.error instanceof ApiError ? create.error.messages : null} />
        <div className="grid gap-4">
          <FormField label="Title" name="title" value={title} maxLength={150} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Road signs and rules" />
          <div className="grid gap-1.5">
            <Label htmlFor="description">Description (optional)</Label>
            <Textarea id="description" value={description} maxLength={5000} onChange={(e) => setDescription(e.target.value)} rows={3} />
          </div>
          <CourseAudienceFields
            audience={audience}
            classes={classes}
            onChange={(a, c) => {
              setAudience(a);
              setClasses(c);
            }}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={invalid || create.isPending} onClick={() => create.mutate()}>
            {create.isPending ? "Creating…" : "Create course"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
