"use client";

import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/page-header";
import { PermissionGate } from "@/components/permission-gate";
import { FormError, FormField } from "@/components/form-field";
import { api, ApiError } from "@/lib/api";
import type { School } from "@/lib/types";
import { SchedulingSettings } from "./scheduling-settings";
import { NotificationSettings } from "./notification-settings";
import { EmailLog } from "./email-log";
import { AppearanceSettings } from "./appearance-settings";

const schema = z.object({
  name: z.string().trim().min(2, "At least 2 characters").max(120),
  email: z.union([z.literal(""), z.email("Enter a valid email address")]),
  phone: z.string().trim().max(30),
  address: z.string().trim().max(300),
  timezone: z.string().min(1),
});
type Values = z.infer<typeof schema>;

export default function SettingsPage() {
  return (
    <PermissionGate permission="settings.manage">
      <SchoolSettings />
    </PermissionGate>
  );
}

function SchoolSettings() {
  const queryClient = useQueryClient();
  const school = useQuery({
    queryKey: ["school"],
    queryFn: ({ signal }) => api<School>("/school", { signal }),
  });
  const timezones = useMemo(() => Intl.supportedValuesOf("timeZone"), []);

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    values: school.data
      ? {
          name: school.data.name,
          email: school.data.email ?? "",
          phone: school.data.phone ?? "",
          address: school.data.address ?? "",
          timezone: school.data.timezone,
        }
      : undefined,
  });

  const save = useMutation({
    mutationFn: (v: Values) =>
      api<School>("/school", {
        method: "PATCH",
        body: {
          name: v.name,
          email: v.email || null,
          phone: v.phone || null,
          address: v.address || null,
          timezone: v.timezone,
        },
      }),
    onSuccess: () => {
      toast.success("School settings saved");
      queryClient.invalidateQueries({ queryKey: ["school"] });
      queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
    },
  });

  if (school.isPending) return <Skeleton className="h-72 w-full max-w-xl" />;
  if (school.isError)
    return <FormError messages={["Could not load school settings."]} />;

  const errors = form.formState.errors;
  return (
    <>
      <PageHeader
        title="School settings"
        description={`School code ${school.data.code} · currency ${school.data.currency}`}
      />
      <Tabs defaultValue="details">
        <div className="-mx-1 mb-4 overflow-x-auto px-1">
          <TabsList>
            <TabsTrigger value="details">Details</TabsTrigger>
            <TabsTrigger value="lessons">Lessons & hours</TabsTrigger>
            <TabsTrigger value="reminders">Reminders</TabsTrigger>
            <TabsTrigger value="email">Email log</TabsTrigger>
            <TabsTrigger value="appearance">Appearance</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="details">
          <Card className="max-w-xl">
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={form.handleSubmit((v) => save.mutate(v))}
                className="grid gap-4"
                noValidate
              >
                <FormError
                  messages={
                    save.error instanceof ApiError ? save.error.messages : null
                  }
                />
                <FormField
                  label="School name"
                  error={errors.name?.message}
                  {...form.register("name")}
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    label="Email"
                    type="email"
                    error={errors.email?.message}
                    {...form.register("email")}
                  />
                  <FormField
                    label="Phone"
                    type="tel"
                    error={errors.phone?.message}
                    {...form.register("phone")}
                  />
                </div>
                <FormField
                  label="Address"
                  error={errors.address?.message}
                  {...form.register("address")}
                />
                <div className="grid gap-1.5">
                  <Label htmlFor="timezone">Time zone</Label>
                  <select
                    id="timezone"
                    className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                    {...form.register("timezone")}
                  >
                    {timezones.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </select>
                  <p className="text-sm text-muted-foreground">
                    Lesson times and dates are shown in this time zone.
                  </p>
                </div>
                <Button
                  type="submit"
                  className="justify-self-start"
                  disabled={save.isPending || !form.formState.isDirty}
                >
                  {save.isPending ? "Saving…" : "Save settings"}
                </Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="lessons">
          <SchedulingSettings key={school.dataUpdatedAt} school={school.data} />
        </TabsContent>
        <TabsContent value="reminders">
          <NotificationSettings
            key={`n-${school.dataUpdatedAt}`}
            school={school.data}
          />
        </TabsContent>
        <TabsContent value="email">
          <EmailLog />
        </TabsContent>
        <TabsContent value="appearance">
          <AppearanceSettings />
        </TabsContent>
      </Tabs>
    </>
  );
}
