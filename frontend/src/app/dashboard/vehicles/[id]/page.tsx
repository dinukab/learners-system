"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { PermissionGate } from "@/components/permission-gate";
import { FormError } from "@/components/form-field";
import { VehicleStatusBadge } from "@/components/vehicle-status-badge";
import { DeleteRecordButton } from "@/components/delete-record-button";
import { useCan, useMe } from "@/hooks/use-me";
import { api, ApiError } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import {
  MAINTENANCE_TYPES,
  VEHICLE_STATUS_LABELS,
  formatMoney,
  todayIn,
  type MaintenanceRecord,
  type Vehicle,
  type VehicleStatus,
} from "@/lib/scheduling";
import { VehicleFields, toVehicleBody, useVehicleForm } from "../vehicle-form";

export default function VehiclePage() {
  return (
    <PermissionGate permission="vehicle.read">
      <VehicleDetail />
    </PermissionGate>
  );
}

type UpdateResult = { vehicle: Vehicle; upcomingBookings: { id: string; startAt: string; learner: { nameWithInitials: string } }[] };

function VehicleDetail() {
  const { id } = useParams<{ id: string }>();
  const can = useCan();
  const manage = can("vehicle.manage");
  const vehicle = useQuery({
    queryKey: ["vehicle", id],
    queryFn: ({ signal }) => api<Vehicle>(`/vehicles/${id}`, { signal }),
  });
  if (vehicle.isError) {
    return <FormError messages={vehicle.error instanceof ApiError ? vehicle.error.messages : ["Could not load."]} />;
  }
  if (!vehicle.data) return <Skeleton className="h-96 w-full" />;
  const v = vehicle.data;
  return (
    <>
      <Link href="/dashboard/vehicles" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Vehicles
      </Link>
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <h1 className="font-mono text-xl font-semibold tracking-tight">{v.registrationNo}</h1>
        <VehicleStatusBadge status={v.status} />
        <span className="text-sm text-muted-foreground">
          {v.make} {v.model} · class {v.vehicleClass.code}
        </span>
        {manage ? (
          <div className="ml-auto">
            <DeleteRecordButton
              path={`/vehicles/${v.id}`}
              title={`Delete ${v.registrationNo}?`}
              description="The vehicle is removed from the vehicle list and can't be booked. Past lessons still show it, and the registration number can be added again later. A vehicle with upcoming lessons can't be deleted: move or cancel those lessons first. This can't be undone."
              successMessage={`${v.registrationNo} deleted`}
              backTo="/dashboard/vehicles"
              invalidate={[["vehicles"], ["availability"]]}
            />
          </div>
        ) : null}
      </div>
      {v.warnings.length > 0 ? (
        <ul className="mb-4 grid gap-1 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          {v.warnings.map((w) => (
            <li key={w.kind}>
              {w.kind} {w.expired ? "expired on" : "expires on"} {w.date.replaceAll("-", "/")}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="grid content-start gap-6">
          {manage ? <StatusCard vehicle={v} /> : null}
          <DetailsCard key={v.updatedAt} vehicle={v} manage={manage} />
        </div>
        <MaintenanceCard vehicleId={v.id} manage={manage} />
      </div>
    </>
  );
}

function StatusCard({ vehicle }: { vehicle: Vehicle }) {
  const { data: me } = useMe();
  const queryClient = useQueryClient();
  const [affected, setAffected] = useState<UpdateResult["upcomingBookings"]>([]);
  const change = useMutation({
    mutationFn: (status: VehicleStatus) =>
      api<UpdateResult>(`/vehicles/${vehicle.id}`, { method: "PATCH", body: { status } }),
    onSuccess: (res) => {
      queryClient.setQueryData(["vehicle", vehicle.id], res.vehicle);
      queryClient.invalidateQueries({ queryKey: ["vehicles"] });
      queryClient.invalidateQueries({ queryKey: ["availability"] });
      setAffected(res.upcomingBookings);
      toast.success(`Status: ${VEHICLE_STATUS_LABELS[res.vehicle.status]}`);
    },
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Status</CardTitle>
        <CardDescription>Only available vehicles can be booked.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <FormError messages={change.error instanceof ApiError ? change.error.messages : null} />
        <div className="flex flex-wrap gap-2">
          {(Object.keys(VEHICLE_STATUS_LABELS) as VehicleStatus[]).map((s) => (
            <Button
              key={s}
              size="sm"
              variant={vehicle.status === s ? "default" : "outline"}
              disabled={change.isPending || vehicle.status === s}
              onClick={() => change.mutate(s)}
            >
              {VEHICLE_STATUS_LABELS[s]}
            </Button>
          ))}
        </div>
        {affected.length > 0 ? (
          <div className="rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <p className="font-medium">These upcoming lessons use this vehicle. Reschedule them with another vehicle:</p>
            <ul className="mt-1 list-inside list-disc">
              {affected.map((b) => (
                <li key={b.id}>
                  {formatDateTime(b.startAt, me?.school.timezone)} · {b.learner.nameWithInitials}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function DetailsCard({ vehicle, manage }: { vehicle: Vehicle; manage: boolean }) {
  const queryClient = useQueryClient();
  const [values, setValues] = useVehicleForm(vehicle);
  const save = useMutation({
    mutationFn: () => api<UpdateResult>(`/vehicles/${vehicle.id}`, { method: "PATCH", body: toVehicleBody(values) }),
    onSuccess: (res) => {
      queryClient.setQueryData(["vehicle", vehicle.id], res.vehicle);
      queryClient.invalidateQueries({ queryKey: ["vehicles"] });
      toast.success("Vehicle saved");
    },
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Details</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <FormError messages={save.error instanceof ApiError ? save.error.messages : null} />
        <VehicleFields values={values} onChange={setValues} disabled={!manage} />
        {manage ? (
          <Button className="justify-self-start" disabled={save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? "Saving…" : "Save details"}
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}

function MaintenanceCard({ vehicleId, manage }: { vehicleId: string; manage: boolean }) {
  const { data: me } = useMe();
  const queryClient = useQueryClient();
  const records = useQuery({
    queryKey: ["vehicle-maintenance", vehicleId],
    queryFn: ({ signal }) => api<MaintenanceRecord[]>(`/vehicles/${vehicleId}/maintenance`, { signal }),
  });
  const empty = { type: "SERVICE", performedOn: todayIn(me?.school.timezone ?? "Asia/Colombo"), cost: "", odometerKm: "", notes: "", nextDueOn: "" };
  const [form, setForm] = useState(empty);
  const add = useMutation({
    mutationFn: () =>
      api<MaintenanceRecord[]>(`/vehicles/${vehicleId}/maintenance`, {
        method: "POST",
        body: {
          type: form.type,
          performedOn: form.performedOn,
          costCents: form.cost ? Math.round(Number(form.cost) * 100) : null,
          odometerKm: form.odometerKm ? Number(form.odometerKm) : null,
          notes: form.notes || null,
          nextDueOn: form.nextDueOn || null,
        },
      }),
    onSuccess: (rows) => {
      queryClient.setQueryData(["vehicle-maintenance", vehicleId], rows);
      setForm(empty);
      toast.success("Maintenance recorded");
    },
  });
  const label = (type: string) => MAINTENANCE_TYPES.find(([k]) => k === type)?.[1] ?? type;
  return (
    <Card className="content-start">
      <CardHeader>
        <CardTitle className="text-base">Maintenance log</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4 text-sm">
        {manage ? (
          <div className="grid gap-2 rounded-lg border p-3">
            <FormError messages={add.error instanceof ApiError ? add.error.messages : null} />
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="m-type">Type</Label>
                <select id="m-type" className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm dark:bg-input/30" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                  {MAINTENANCE_TYPES.map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="m-date">Date</Label>
                <Input id="m-date" type="date" value={form.performedOn} onChange={(e) => setForm({ ...form, performedOn: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="m-cost">Cost (Rs)</Label>
                <Input id="m-cost" inputMode="decimal" value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value.replace(/[^\d.]/g, "") })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="m-odo">Odometer (km)</Label>
                <Input id="m-odo" inputMode="numeric" value={form.odometerKm} onChange={(e) => setForm({ ...form, odometerKm: e.target.value.replace(/\D/g, "") })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="m-next">Next due</Label>
                <Input id="m-next" type="date" value={form.nextDueOn} onChange={(e) => setForm({ ...form, nextDueOn: e.target.value })} />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="m-notes">Notes</Label>
              <Textarea id="m-notes" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
            <Button className="justify-self-start" variant="outline" disabled={add.isPending || !form.performedOn} onClick={() => add.mutate()}>
              {add.isPending ? "Saving…" : "Add record"}
            </Button>
          </div>
        ) : null}
        {records.isPending ? (
          <Skeleton className="h-20 w-full" />
        ) : records.data?.length ? (
          <ul className="grid gap-2">
            {records.data.map((r) => (
              <li key={r.id} className="rounded-md border p-2">
                <p className="font-medium">
                  {label(r.type)} · {r.performedOn.replaceAll("-", "/")}
                </p>
                <p className="text-muted-foreground">
                  {[r.costCents != null ? formatMoney(r.costCents) : null, r.odometerKm != null ? `${r.odometerKm.toLocaleString()} km` : null, r.nextDueOn ? `next due ${r.nextDueOn.replaceAll("-", "/")}` : null]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {r.notes ? <p className="mt-0.5">{r.notes}</p> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">No records yet.</p>
        )}
      </CardContent>
    </Card>
  );
}
