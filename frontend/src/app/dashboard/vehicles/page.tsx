"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/page-header";
import { PermissionGate } from "@/components/permission-gate";
import { FormError } from "@/components/form-field";
import { useCan } from "@/hooks/use-me";
import { useVehicles } from "@/hooks/use-scheduling";
import { api, ApiError } from "@/lib/api";
import type { Vehicle } from "@/lib/scheduling";
import { VehicleStatusBadge } from "@/components/vehicle-status-badge";
import { VehicleFields, toVehicleBody, useVehicleForm } from "./vehicle-form";

export default function VehiclesPage() {
  return (
    <PermissionGate permission="vehicle.read">
      <VehicleList />
    </PermissionGate>
  );
}

function VehicleList() {
  const can = useCan();
  const vehicles = useVehicles(true, true);
  const [adding, setAdding] = useState(false);
  return (
    <>
      <PageHeader
        title="Vehicles"
        description="School vehicles used for driving lessons."
        actions={
          can("vehicle.manage") ? (
            <Button onClick={() => setAdding(true)}>
              <Plus /> Add vehicle
            </Button>
          ) : null
        }
      />
      {vehicles.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : vehicles.isError ? (
        <FormError messages={["Could not load vehicles."]} />
      ) : vehicles.data.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          No vehicles yet. Lessons can still be booked without one (for example in the learner’s own vehicle).
        </p>
      ) : (
        <div className="rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Registration</TableHead>
                <TableHead>Vehicle</TableHead>
                <TableHead>Class</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">Documents</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {vehicles.data.map((v) => (
                <TableRow key={v.id}>
                  <TableCell>
                    <Link href={`/dashboard/vehicles/${v.id}`} className="font-mono font-medium underline-offset-4 hover:underline">
                      {v.registrationNo}
                    </Link>
                  </TableCell>
                  <TableCell>
                    {v.make} {v.model}
                    {v.year ? <span className="text-muted-foreground"> · {v.year}</span> : null}
                    <span className="block text-xs text-muted-foreground">{v.transmission === "MANUAL" ? "Manual" : "Automatic"}</span>
                  </TableCell>
                  <TableCell>{v.vehicleClass.code}</TableCell>
                  <TableCell>
                    <VehicleStatusBadge status={v.status} />
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    {v.warnings.length === 0 ? (
                      <span className="text-muted-foreground">OK</span>
                    ) : (
                      <ul className="grid gap-0.5 text-xs">
                        {v.warnings.map((w) => (
                          <li key={w.kind} className={w.expired ? "text-destructive" : "text-amber-700 dark:text-amber-300"}>
                            <AlertTriangle className="mr-1 inline size-3" aria-hidden />
                            {w.kind} {w.expired ? "expired" : "expires"} {w.date.replaceAll("-", "/")}
                          </li>
                        ))}
                      </ul>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {adding ? <AddVehicleDialog onClose={() => setAdding(false)} /> : null}
    </>
  );
}

function AddVehicleDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [values, setValues] = useVehicleForm();
  const create = useMutation({
    mutationFn: () => api<Vehicle>("/vehicles", { method: "POST", body: toVehicleBody(values) }),
    onSuccess: (v) => {
      toast.success(`${v.registrationNo} added`);
      queryClient.invalidateQueries({ queryKey: ["vehicles"] });
      router.push(`/dashboard/vehicles/${v.id}`);
    },
  });
  return (
    <Dialog open onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Add a vehicle</DialogTitle>
          <DialogDescription>Expiry dates show warnings 30 days ahead.</DialogDescription>
        </DialogHeader>
        <FormError messages={create.error instanceof ApiError ? create.error.messages : null} />
        <VehicleFields values={values} onChange={setValues} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!values.registrationNo.trim() || !values.make.trim() || !values.model.trim() || create.isPending}
            onClick={() => create.mutate()}
          >
            {create.isPending ? "Adding…" : "Add vehicle"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
