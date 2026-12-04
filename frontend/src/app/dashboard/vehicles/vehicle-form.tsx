"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useVehicleClasses } from "@/hooks/use-vehicle-classes";
import type { Vehicle } from "@/lib/scheduling";

export interface VehicleFormValues {
  registrationNo: string;
  make: string;
  model: string;
  year: string;
  vehicleClass: string;
  transmission: "MANUAL" | "AUTOMATIC";
  insuranceExpiry: string;
  revenueLicenceExpiry: string;
  emissionTestExpiry: string;
  notes: string;
}

export function vehicleDefaults(v?: Vehicle): VehicleFormValues {
  return {
    registrationNo: v?.registrationNo ?? "",
    make: v?.make ?? "",
    model: v?.model ?? "",
    year: v?.year ? String(v.year) : "",
    vehicleClass: v?.vehicleClass.code ?? "B",
    transmission: v?.transmission ?? "MANUAL",
    insuranceExpiry: v?.insuranceExpiry ?? "",
    revenueLicenceExpiry: v?.revenueLicenceExpiry ?? "",
    emissionTestExpiry: v?.emissionTestExpiry ?? "",
    notes: v?.notes ?? "",
  };
}

export function toVehicleBody(v: VehicleFormValues) {
  return {
    registrationNo: v.registrationNo,
    make: v.make,
    model: v.model,
    year: v.year ? Number(v.year) : null,
    vehicleClass: v.vehicleClass,
    transmission: v.transmission,
    insuranceExpiry: v.insuranceExpiry || null,
    revenueLicenceExpiry: v.revenueLicenceExpiry || null,
    emissionTestExpiry: v.emissionTestExpiry || null,
    notes: v.notes || null,
  };
}

const selectClass = "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm dark:bg-input/30 disabled:opacity-50";

export function useVehicleForm(v?: Vehicle) {
  return useState<VehicleFormValues>(() => vehicleDefaults(v));
}

export function VehicleFields({
  values,
  onChange,
  disabled,
}: {
  values: VehicleFormValues;
  onChange: (v: VehicleFormValues) => void;
  disabled?: boolean;
}) {
  const classes = useVehicleClasses();
  const set = <K extends keyof VehicleFormValues>(k: K, value: VehicleFormValues[K]) => onChange({ ...values, [k]: value });
  const field = (k: keyof VehicleFormValues, label: string, type = "text", extra: Record<string, unknown> = {}) => (
    <div className="grid gap-1.5">
      <Label htmlFor={`vehicle-${k}`}>{label}</Label>
      <Input
        id={`vehicle-${k}`}
        type={type}
        disabled={disabled}
        value={values[k]}
        onChange={(e) => set(k, e.target.value as never)}
        {...extra}
      />
    </div>
  );
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {field("registrationNo", "Registration no *", "text", { placeholder: "e.g. UVA CAB-1234", autoCapitalize: "characters" })}
        <div className="grid gap-1.5">
          <Label htmlFor="vehicle-class">Class *</Label>
          <select id="vehicle-class" className={selectClass} disabled={disabled} value={values.vehicleClass} onChange={(e) => set("vehicleClass", e.target.value)}>
            {classes.data?.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} — {c.name}
              </option>
            ))}
          </select>
        </div>
        {field("make", "Make *", "text", { placeholder: "e.g. Suzuki" })}
        {field("model", "Model *", "text", { placeholder: "e.g. Alto" })}
        {field("year", "Year", "text", { inputMode: "numeric", maxLength: 4 })}
        <div className="grid gap-1.5">
          <Label htmlFor="vehicle-transmission">Gearbox</Label>
          <select
            id="vehicle-transmission"
            className={selectClass}
            disabled={disabled}
            value={values.transmission}
            onChange={(e) => set("transmission", e.target.value as VehicleFormValues["transmission"])}
          >
            <option value="MANUAL">Manual</option>
            <option value="AUTOMATIC">Automatic</option>
          </select>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {field("insuranceExpiry", "Insurance expiry", "date")}
        {field("revenueLicenceExpiry", "Revenue licence expiry", "date")}
        {field("emissionTestExpiry", "Emission test expiry", "date")}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="vehicle-notes">Notes</Label>
        <Textarea id="vehicle-notes" rows={2} disabled={disabled} value={values.notes} onChange={(e) => set("notes", e.target.value)} />
      </div>
    </div>
  );
}
