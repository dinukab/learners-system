"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { FormError } from "@/components/form-field";
import { api, ApiError } from "@/lib/api";
import type { School } from "@/lib/types";

const selectClass = "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm dark:bg-input/30";

/** Which reminders go out, and how early. */
export function NotificationSettings({ school }: { school: School }) {
  const queryClient = useQueryClient();
  const [lessonReminderHours, setLesson] = useState(school.lessonReminderHours);
  const [examReminderDays, setExam] = useState(school.examReminderDays);
  const [expiryAlertDays, setExpiry] = useState(school.expiryAlertDays);
  const [balanceReminders, setBalance] = useState(school.balanceReminders);
  const save = useMutation({
    mutationFn: () =>
      api<School>("/school", { method: "PATCH", body: { lessonReminderHours, examReminderDays, expiryAlertDays, balanceReminders } }),
    onSuccess: () => {
      toast.success("Reminder settings saved");
      queryClient.invalidateQueries({ queryKey: ["school"] });
    },
  });

  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle>Reminders & alerts</CardTitle>
        <CardDescription>
          Sent in the app (the bell) and by email. Learners only get them if they have a portal account. Lesson changes, payments and
          exam dates are always notified.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <FormError messages={save.error instanceof ApiError ? save.error.messages : null} />
        <div className="grid gap-1.5">
          <Label htmlFor="lesson-reminder">Remind learners of a driving lesson</Label>
          <select id="lesson-reminder" className={selectClass} value={lessonReminderHours} onChange={(e) => setLesson(Number(e.target.value))}>
            <option value={0}>Off</option>
            {[2, 6, 12, 24, 48].map((h) => (
              <option key={h} value={h}>
                {h} hours before
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="exam-reminder">Remind learners of an exam</Label>
          <select id="exam-reminder" className={selectClass} value={examReminderDays} onChange={(e) => setExam(Number(e.target.value))}>
            <option value={0}>Off</option>
            {[1, 2, 3, 5, 7].map((d) => (
              <option key={d} value={d}>
                {d} {d === 1 ? "day" : "days"} before
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="expiry-alert">Alert staff about vehicle documents, maintenance and instructor licences</Label>
          <select id="expiry-alert" className={selectClass} value={expiryAlertDays} onChange={(e) => setExpiry(Number(e.target.value))}>
            <option value={0}>Off</option>
            {[7, 14, 30, 60].map((d) => (
              <option key={d} value={d}>
                {d} days before they run out
              </option>
            ))}
          </select>
        </div>
        <label className="flex items-start gap-2 text-sm">
          <Checkbox checked={balanceReminders} onCheckedChange={(v) => setBalance(!!v)} className="mt-0.5" />
          <span>
            Weekly payment reminders
            <span className="block text-muted-foreground">To learners who still owe money after a fee’s due date.</span>
          </span>
        </label>
        <div>
          <Button disabled={save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? "Saving…" : "Save reminders"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
