"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormError } from "@/components/form-field";
import { api, ApiError } from "@/lib/api";
import { WEEKDAYS_SHORT, formatMinute, parseTime } from "@/lib/scheduling";
import type { School } from "@/lib/types";

/** Lesson length, opening hours and open days. */
export function SchedulingSettings({ school }: { school: School }) {
  const queryClient = useQueryClient();
  const [lessonMinutes, setLessonMinutes] = useState(school.lessonMinutes);
  const [open, setOpen] = useState(formatMinute(school.openMinute));
  const [close, setClose] = useState(formatMinute(school.closeMinute));
  const [days, setDays] = useState<number[]>(school.openDays);
  const save = useMutation({
    mutationFn: () =>
      api<School>("/school", {
        method: "PATCH",
        body: { lessonMinutes, openMinute: parseTime(open), closeMinute: parseTime(close), openDays: days },
      }),
    onSuccess: () => {
      toast.success("Lesson settings saved");
      queryClient.invalidateQueries({ queryKey: ["school"] });
      queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
      queryClient.invalidateQueries({ queryKey: ["availability"] });
    },
  });
  const invalid = !open || !close || parseTime(close) <= parseTime(open) || days.length === 0;
  // Monday first, as on the calendar.
  const order = [1, 2, 3, 4, 5, 6, 0];

  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle>Lessons & opening hours</CardTitle>
        <CardDescription>
          Lessons can only be booked on open days within these hours. Each instructor’s own working hours apply too.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <FormError messages={save.error instanceof ApiError ? save.error.messages : null} />
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="grid gap-1.5">
            <Label htmlFor="lesson-minutes">Lesson length</Label>
            <select
              id="lesson-minutes"
              className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm dark:bg-input/30"
              value={lessonMinutes}
              onChange={(e) => setLessonMinutes(Number(e.target.value))}
            >
              {[15, 30, 45, 60, 90, 120].map((m) => (
                <option key={m} value={m}>
                  {m} minutes
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="open-time">Opens</Label>
            <Input id="open-time" type="time" step={900} value={open} onChange={(e) => setOpen(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="close-time">Closes</Label>
            <Input id="close-time" type="time" step={900} value={close} onChange={(e) => setClose(e.target.value)} />
          </div>
        </div>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Open days</legend>
          <div className="flex flex-wrap gap-2">
            {order.map((d) => (
              <label key={d} className="flex items-center gap-1.5 rounded-md border px-2 py-1 text-sm">
                <Checkbox
                  checked={days.includes(d)}
                  onCheckedChange={(v) => setDays((cur) => (v ? [...cur, d] : cur.filter((x) => x !== d)))}
                />
                {WEEKDAYS_SHORT[d]}
              </label>
            ))}
          </div>
        </fieldset>
        {parseTime(close) <= parseTime(open) ? (
          <p className="text-sm text-destructive">Closing time must be after opening time.</p>
        ) : null}
        <Button className="justify-self-start" disabled={invalid || save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? "Saving…" : "Save lesson settings"}
        </Button>
      </CardContent>
    </Card>
  );
}
