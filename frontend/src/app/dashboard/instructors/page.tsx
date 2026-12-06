"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { UserPlus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/page-header";
import { PermissionGate } from "@/components/permission-gate";
import { FormError } from "@/components/form-field";
import { ClassPicker } from "@/components/class-picker";
import { useCan } from "@/hooks/use-me";
import { useInstructors } from "@/hooks/use-scheduling";
import { api, ApiError } from "@/lib/api";
import { WEEKDAYS_SHORT, formatMinute, fullName, type Instructor } from "@/lib/scheduling";

export default function InstructorsPage() {
  return (
    <PermissionGate permission="instructor.read">
      <InstructorList />
    </PermissionGate>
  );
}

function InstructorList() {
  const can = useCan();
  const instructors = useInstructors(true, true);
  const [adding, setAdding] = useState(false);
  return (
    <>
      <PageHeader
        title="Instructors"
        description="Who teaches, which classes, and when they work."
        actions={
          can("instructor.manage") ? (
            <Button onClick={() => setAdding(true)}>
              <UserPlus /> Add instructor
            </Button>
          ) : null
        }
      />
      {instructors.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : instructors.isError ? (
        <FormError messages={["Could not load instructors."]} />
      ) : instructors.data.length === 0 ? (
        <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          <p>No instructors yet.</p>
          <p className="mt-1">
            If the owner teaches, add their own account as an instructor. One person can be both School Admin and instructor.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {instructors.data.map((i) => (
            <InstructorCard key={i.id} instructor={i} />
          ))}
        </div>
      )}
      {adding ? <AddInstructorDialog onClose={() => setAdding(false)} /> : null}
    </>
  );
}

function InstructorCard({ instructor: i }: { instructor: Instructor }) {
  const days = [...new Set(i.workingHours.map((h) => h.weekday))];
  const first = i.workingHours[0];
  return (
    <Link href={`/dashboard/instructors/${i.id}`} className="block rounded-xl focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
      <Card className="h-full transition-colors hover:bg-muted/30">
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            {fullName(i)}
            {!i.isActive ? <Badge variant="secondary">Inactive</Badge> : null}
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-1 text-sm text-muted-foreground">
          <p>Classes: {i.vehicleClasses.map((c) => c.code).join(", ") || "—"}</p>
          <p>
            {days.length ? days.map((d) => WEEKDAYS_SHORT[d]).join(", ") : "No working hours"}
            {first ? ` · ${formatMinute(first.startMinute)}–${formatMinute(first.endMinute)}` : ""}
          </p>
          {i.leave.length > 0 ? <p className="text-amber-700 dark:text-amber-300">Leave booked</p> : null}
        </CardContent>
      </Card>
    </Link>
  );
}

function AddInstructorDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const candidates = useQuery({
    queryKey: ["instructor-candidates"],
    queryFn: ({ signal }) =>
      api<{ id: string; firstName: string; lastName: string; email: string }[]>("/instructors/candidates", { signal }),
  });
  const [userId, setUserId] = useState("");
  const [classes, setClasses] = useState<string[]>([]);
  const create = useMutation({
    mutationFn: () => api<Instructor>("/instructors", { method: "POST", body: { userId, vehicleClasses: classes } }),
    onSuccess: (i) => {
      toast.success(`${fullName(i)} is now an instructor`);
      queryClient.invalidateQueries({ queryKey: ["instructors"] });
      queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
      router.push(`/dashboard/instructors/${i.id}`);
    },
  });
  return (
    <Dialog open onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add an instructor</DialogTitle>
          <DialogDescription>
            Choose a staff account. Working hours start as the school’s opening hours; you can change them next.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <FormError messages={create.error instanceof ApiError ? create.error.messages : null} />
          <div className="grid gap-1.5">
            <Label htmlFor="instructor-user">Staff member</Label>
            <select
              id="instructor-user"
              className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm dark:bg-input/30"
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
            >
              <option value="">Choose…</option>
              {candidates.data?.map((u) => (
                <option key={u.id} value={u.id}>
                  {fullName(u)} ({u.email})
                </option>
              ))}
            </select>
            {candidates.data?.length === 0 ? (
              <p className="text-xs text-muted-foreground">Everyone on the staff list is already an instructor. Add a staff member first (Staff &amp; users).</p>
            ) : null}
          </div>
          <ClassPicker label="Classes they teach" value={classes} onChange={setClasses} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!userId || classes.length === 0 || create.isPending} onClick={() => create.mutate()}>
            {create.isPending ? "Adding…" : "Add instructor"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
