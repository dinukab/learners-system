"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useForm, useWatch, type Control } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { AlertTriangle, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { BiLabel } from "@/components/bi-label";
import { FormError } from "@/components/form-field";
import { useVehicleClasses } from "@/hooks/use-vehicle-classes";
import { api, ApiError, qs } from "@/lib/api";
import {
  DISTRICTS,
  ageOn,
  nicBirthDate,
  normalizeNic,
  type DuplicateMatch,
  type LabelKey,
  type Learner,
} from "@/lib/learners";
import { cn } from "@/lib/utils";

const PHONE = /^\+?[0-9 ()-]{7,20}$/;
const optionalPhone = z
  .string()
  .trim()
  .refine((v) => v === "" || PHONE.test(v), "Enter a valid phone number");

const schema = z
  .object({
    registeredOn: z.string(),
    paperRegNo: z.string().trim().max(30),
    fullName: z.string().trim().min(3, "Enter the full name").max(200),
    nameWithInitials: z.string().trim().min(2, "Enter the name with initials").max(120),
    vehicleClasses: z.array(z.string()).min(1, "Choose at least one vehicle class"),
    personalAddress: z.string().trim().min(5, "Enter the address").max(300),
    officeAddress: z.string().trim().max(300),
    telephone: optionalPhone,
    mobile: optionalPhone,
    email: z
      .string()
      .trim()
      .refine((v) => v === "" || z.email().safeParse(v).success, "Enter a valid email address"),
    createPortalAccount: z.boolean(),
    nic: z
      .string()
      .trim()
      .refine((v) => v === "" || nicBirthDate(v) !== null, "Enter a valid NIC (e.g. 200012345678 or 001234567V)"),
    birthCertificateNo: z.string().trim().max(30),
    drivingLicenceNo: z.string().trim().max(30),
    dateOfBirth: z.string().min(1, "Enter the date of birth"),
    heightCm: z
      .string()
      .trim()
      .refine((v) => v === "" || (/^\d{2,3}$/.test(v) && +v >= 50 && +v <= 250), "Height in cm, e.g. 165"),
    nationality: z.string().trim().max(50),
    district: z.string().min(1, "Choose a district"),
    dsOffice: z.string().trim().max(100),
    olQualification: z.string().trim().max(200),
    alQualification: z.string().trim().max(200),
    occupation: z.string().trim().max(100),
    notes: z.string().trim().max(2000),
  })
  .superRefine((v, ctx) => {
    if (!v.mobile && !v.telephone) {
      ctx.addIssue({ code: "custom", path: ["mobile"], message: "Enter a mobile or telephone number" });
    }
    if (v.createPortalAccount && !v.email) {
      ctx.addIssue({ code: "custom", path: ["email"], message: "An email is needed for a portal account" });
    }
  });

export type LearnerFormValues = z.infer<typeof schema>;

const SENSITIVE = ["nic", "birthCertificateNo", "drivingLicenceNo"] as const;

const TEXT_FIELDS = [
  "paperRegNo",
  "fullName",
  "nameWithInitials",
  "personalAddress",
  "officeAddress",
  "telephone",
  "mobile",
  "email",
  "nic",
  "birthCertificateNo",
  "drivingLicenceNo",
  "nationality",
  "dsOffice",
  "olQualification",
  "alQualification",
  "occupation",
  "notes",
] as const;

function todayIso() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo" }).format(new Date());
}

function defaults(learner?: Learner): LearnerFormValues {
  const hidden = learner?.sensitiveHidden;
  return {
    registeredOn: learner?.registeredOn ?? todayIso(),
    paperRegNo: learner?.paperRegNo ?? "",
    fullName: learner?.fullName ?? "",
    nameWithInitials: learner?.nameWithInitials ?? "",
    vehicleClasses: learner?.vehicleClasses.map((c) => c.code) ?? [],
    personalAddress: learner?.personalAddress ?? "",
    officeAddress: learner?.officeAddress ?? "",
    telephone: learner?.telephone ?? "",
    mobile: learner?.mobile ?? "",
    email: learner?.email ?? "",
    createPortalAccount: false,
    // Masked values are never put back into inputs: blank means "keep".
    nic: hidden ? "" : (learner?.nic ?? ""),
    birthCertificateNo: hidden ? "" : (learner?.birthCertificateNo ?? ""),
    drivingLicenceNo: hidden ? "" : (learner?.drivingLicenceNo ?? ""),
    dateOfBirth: learner?.dateOfBirth ?? "",
    heightCm: learner?.heightCm != null ? String(learner.heightCm) : "",
    nationality: learner?.nationality ?? "",
    district: learner?.district ?? "",
    dsOffice: learner?.dsOffice ?? "",
    olQualification: learner?.olQualification ?? "",
    alQualification: learner?.alQualification ?? "",
    occupation: learner?.occupation ?? "",
    notes: learner?.notes ?? "",
  };
}

/** Registration form laid out like the school's paper form, numbered 1–14. */
export function LearnerForm({
  learner,
  onSaved,
  cancelHref,
}: {
  learner?: Learner;
  onSaved: (learner: Learner) => void;
  cancelHref: string;
}) {
  const editing = !!learner;
  const hidden = !!learner?.sensitiveHidden;
  const queryClient = useQueryClient();
  const classes = useVehicleClasses();
  const errorRef = useRef<HTMLDivElement>(null);
  const [dobFromNic, setDobFromNic] = useState(false);

  const form = useForm<LearnerFormValues>({
    resolver: zodResolver(schema),
    defaultValues: defaults(learner),
    mode: "onTouched",
  });
  const { register, formState, setValue, control } = form;
  const errors = formState.errors;
  // Read during render so react-hook-form tracks it (its formState is a subscription proxy).
  const dirtyFields = formState.dirtyFields;

  const nic = useWatch({ control, name: "nic" });
  const dateOfBirth = useWatch({ control, name: "dateOfBirth" });
  const email = useWatch({ control, name: "email" });
  const selectedClasses = useWatch({ control, name: "vehicleClasses" });
  const createPortalAccount = useWatch({ control, name: "createPortalAccount" });
  const nicDob = nic ? nicBirthDate(nic) : null;
  const age = dateOfBirth ? ageOn(dateOfBirth) : null;

  // Fill the date of birth from the NIC while it is empty or was filled from the NIC.
  const fillDobFromNic = (value: string) => {
    const dob = nicBirthDate(value);
    if (!dob) return;
    const current = form.getValues("dateOfBirth");
    if (!current || dobFromNic) {
      if (current !== dob) setValue("dateOfBirth", dob, { shouldDirty: true, shouldValidate: true });
      setDobFromNic(true);
    }
  };

  const duplicates = useDuplicateCheck(control, learner?.id);

  const save = useMutation({
    mutationFn: (values: LearnerFormValues) => {
      if (!editing) {
        return api<Learner>("/learners", { method: "POST", body: toCreateBody(values) });
      }
      return api<Learner>(`/learners/${learner.id}`, {
        method: "PATCH",
        body: toUpdateBody(values, dirtyFields, hidden),
      });
    },
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ["learners"] });
      queryClient.setQueryData(["learner", saved.id], saved);
      onSaved(saved);
    },
    onError: () => errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }),
  });

  const field = (name: LabelKey & keyof LearnerFormValues) => ({
    id: name,
    "aria-invalid": !!errors[name],
    "aria-describedby": errors[name] ? `${name}-error` : undefined,
  });

  const nicMismatch =
    nicDob && dateOfBirth && nicDob !== dateOfBirth
      ? `The NIC gives ${nicDob.replaceAll("-", "/")} as the date of birth.`
      : null;

  return (
    <form
      onSubmit={form.handleSubmit((values) => {
        if (editing && Object.keys(dirtyFields).length === 0) {
          onSaved(learner);
          return;
        }
        save.mutate(values);
      })}
      noValidate
      className="grid gap-6"
    >
      <div ref={errorRef}>
        <FormError
          messages={
            save.error instanceof ApiError
              ? save.error.messages
              : save.error
                ? ["Could not reach the server. Try again."]
                : null
          }
        />
      </div>

      <Section title="Registration" description={editing ? `Registration No ${learner.registrationNo}` : "A registration number like 2026/0001 is given when you save."}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Row label={<BiLabel field="registeredOn" required />} htmlFor="registeredOn" error={errors.registeredOn?.message}>
            <Input type="date" max={todayIso()} {...register("registeredOn")} {...field("registeredOn")} />
          </Row>
          <Row
            label={<BiLabel field="paperRegNo" />}
            htmlFor="paperRegNo"
            error={errors.paperRegNo?.message}
            hint="Only for learners copied from the old paper book."
          >
            <Input {...register("paperRegNo")} {...field("paperRegNo")} />
          </Row>
        </div>
      </Section>

      <Section title="Personal details">
        <div className="grid gap-4">
          <Row n={1} label={<BiLabel field="fullName" required />} htmlFor="fullName" error={errors.fullName?.message}>
            <Input autoComplete="off" {...register("fullName")} {...field("fullName")} />
          </Row>
          <Row
            n={2}
            label={<BiLabel field="nameWithInitials" required />}
            htmlFor="nameWithInitials"
            error={errors.nameWithInitials?.message}
            hint="e.g. N.M. Kasun Karunarathna"
          >
            <Input autoComplete="off" {...register("nameWithInitials")} {...field("nameWithInitials")} />
          </Row>
          <div className="grid gap-4 sm:grid-cols-2">
            <Row
              n={5}
              label={<BiLabel field="nic" />}
              htmlFor="nic"
              error={errors.nic?.message}
              hint={
                hidden
                  ? `Saved: ${learner?.nic ?? "none"}. Leave blank to keep it.`
                  : "NIC or birth certificate number is required."
              }
            >
              <Input
                autoComplete="off"
                inputMode="text"
                placeholder={hidden && learner?.nic ? learner.nic : undefined}
                {...register("nic", {
                  setValueAs: (v: string) => normalizeNic(v ?? ""),
                  onChange: (e) => fillDobFromNic(e.target.value),
                })}
                {...field("nic")}
              />
            </Row>
            <Row
              n={9}
              label={<BiLabel field="birthCertificateNo" />}
              htmlFor="birthCertificateNo"
              error={errors.birthCertificateNo?.message}
              hint={hidden ? `Saved: ${learner?.birthCertificateNo ?? "none"}. Leave blank to keep it.` : undefined}
            >
              <Input
                autoComplete="off"
                placeholder={hidden && learner?.birthCertificateNo ? learner.birthCertificateNo : undefined}
                {...register("birthCertificateNo")}
                {...field("birthCertificateNo")}
              />
            </Row>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Row
              n={6}
              label={<BiLabel field="dateOfBirth" required />}
              htmlFor="dateOfBirth"
              error={errors.dateOfBirth?.message}
              hint={
                nicMismatch ? undefined : dobFromNic && nicDob === dateOfBirth ? (
                  <span className="inline-flex items-center gap-1">
                    <Wand2 className="size-3" aria-hidden /> Filled from the NIC{age != null ? ` · age ${age}` : ""}
                  </span>
                ) : age != null ? (
                  `Age ${age}`
                ) : undefined
              }
            >
              <Input
                type="date"
                max={todayIso()}
                {...register("dateOfBirth", { onChange: () => setDobFromNic(false) })}
                {...field("dateOfBirth")}
              />
            </Row>
            <Row n={7} label={<BiLabel field="heightCm" />} htmlFor="heightCm" error={errors.heightCm?.message}>
              <Input inputMode="numeric" {...register("heightCm")} {...field("heightCm")} />
            </Row>
            <Row n={8} label={<BiLabel field="nationality" />} htmlFor="nationality" error={errors.nationality?.message}>
              <Input list="nationality-options" {...register("nationality")} {...field("nationality")} />
              <datalist id="nationality-options">
                <option value="Sri Lankan" />
                <option value="Sinhala" />
                <option value="Tamil" />
                <option value="Muslim" />
                <option value="Burgher" />
              </datalist>
            </Row>
          </div>
          {nicMismatch ? (
            <p className="flex items-center gap-2 text-sm text-amber-700 dark:text-amber-300" role="status">
              <AlertTriangle className="size-4 shrink-0" aria-hidden /> {nicMismatch} Check both.
            </p>
          ) : null}
          <Row n={14} label={<BiLabel field="occupation" />} htmlFor="occupation" error={errors.occupation?.message}>
            <Input {...register("occupation")} {...field("occupation")} />
          </Row>
        </div>
      </Section>

      <Section title="Licence">
        <fieldset className="grid gap-2" aria-describedby={errors.vehicleClasses ? "vehicleClasses-error" : undefined}>
          <legend className="mb-2 text-sm font-medium">
            <Num n={3} /> <BiLabel field="vehicleClasses" required />
          </legend>
          {classes.isPending ? (
            <p className="text-sm text-muted-foreground">Loading classes…</p>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {classes.data?.map((c) => {
                const checked = selectedClasses.includes(c.code);
                return (
                  <label
                    key={c.code}
                    className={cn(
                      "flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm transition-colors hover:bg-muted/50",
                      checked && "border-primary bg-primary/5",
                    )}
                    title={c.description ?? undefined}
                  >
                    <Checkbox
                      className="mt-0.5"
                      checked={checked}
                      onCheckedChange={(next) => {
                        const set = new Set(selectedClasses);
                        if (next) set.add(c.code);
                        else set.delete(c.code);
                        const order = classes.data.map((x) => x.code);
                        setValue(
                          "vehicleClasses",
                          order.filter((code) => set.has(code)),
                          { shouldDirty: true, shouldValidate: formState.isSubmitted },
                        );
                      }}
                    />
                    <span>
                      <span className="font-semibold">{c.code}</span>
                      <span className="block text-xs text-muted-foreground">{c.name}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          )}
          <ErrorText id="vehicleClasses-error" message={errors.vehicleClasses?.message} />
        </fieldset>
        <div className="mt-4 max-w-sm">
          <Row
            n={10}
            label={<BiLabel field="drivingLicenceNo" />}
            htmlFor="drivingLicenceNo"
            error={errors.drivingLicenceNo?.message}
            hint={
              hidden
                ? `Saved: ${learner?.drivingLicenceNo ?? "none"}. Leave blank to keep it.`
                : "Only if they already hold a licence."
            }
          >
            <Input
              placeholder={hidden && learner?.drivingLicenceNo ? learner.drivingLicenceNo : undefined}
              {...register("drivingLicenceNo")}
              {...field("drivingLicenceNo")}
            />
          </Row>
        </div>
      </Section>

      <Section title="Address & contact">
        <div className="grid gap-4">
          <Row n={4} label={<BiLabel field="personalAddress" required />} htmlFor="personalAddress" error={errors.personalAddress?.message}>
            <Textarea rows={2} {...register("personalAddress")} {...field("personalAddress")} />
          </Row>
          <Row label={<BiLabel field="officeAddress" />} htmlFor="officeAddress" error={errors.officeAddress?.message}>
            <Textarea rows={2} {...register("officeAddress")} {...field("officeAddress")} />
          </Row>
          <div className="grid gap-4 sm:grid-cols-2">
            <Row
              label={<BiLabel field="mobile" />}
              htmlFor="mobile"
              error={errors.mobile?.message}
              hint="Mobile or telephone is required."
            >
              <Input type="tel" inputMode="tel" {...register("mobile")} {...field("mobile")} />
            </Row>
            <Row label={<BiLabel field="telephone" />} htmlFor="telephone" error={errors.telephone?.message}>
              <Input type="tel" inputMode="tel" {...register("telephone")} {...field("telephone")} />
            </Row>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Row
              n={11}
              label={<BiLabel field="district" required />}
              htmlFor="district"
              error={errors.district?.message}
            >
              <select
                className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-sm dark:bg-input/30"
                {...register("district")}
                {...field("district")}
              >
                <option value="">Choose…</option>
                {DISTRICTS.map(([en, si]) => (
                  <option key={en} value={en}>
                    {en} — {si}
                  </option>
                ))}
              </select>
            </Row>
            <Row n={12} label={<BiLabel field="dsOffice" />} htmlFor="dsOffice" error={errors.dsOffice?.message}>
              <Input {...register("dsOffice")} {...field("dsOffice")} />
            </Row>
          </div>
          <Row
            label={<BiLabel field="email" />}
            htmlFor="email"
            error={errors.email?.message}
            hint={
              learner?.portalAccount
                ? "This is their portal sign-in and can’t be changed here."
                : "Optional. Needed only for the learner portal."
            }
          >
            <Input
              type="email"
              autoComplete="off"
              disabled={!!learner?.portalAccount}
              {...register("email")}
              {...field("email")}
            />
          </Row>
          {!editing ? (
            <label className={cn("flex items-start gap-2 text-sm", !email && "opacity-60")}>
              <Checkbox
                className="mt-0.5"
                disabled={!email}
                checked={createPortalAccount && !!email}
                onCheckedChange={(next) => setValue("createPortalAccount", !!next, { shouldDirty: true })}
              />
              <span>
                Email a learner portal invitation
                <span className="block text-muted-foreground">
                  They set their own password and can then see their profile, lessons and payments.
                </span>
              </span>
            </label>
          ) : null}
        </div>
      </Section>

      <Section title="Education">
        <p className="mb-3 text-sm font-medium">
          <Num n={13} /> <BiLabel field="education" />
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Row label={<BiLabel field="olQualification" />} htmlFor="olQualification" error={errors.olQualification?.message}>
            <Input placeholder="e.g. Passed 2025" {...register("olQualification")} {...field("olQualification")} />
          </Row>
          <Row label={<BiLabel field="alQualification" />} htmlFor="alQualification" error={errors.alQualification?.message}>
            <Input {...register("alQualification")} {...field("alQualification")} />
          </Row>
        </div>
      </Section>

      <Section title="Office use">
        <Row label={<BiLabel field="notes" />} htmlFor="notes" error={errors.notes?.message}>
          <Textarea rows={2} {...register("notes")} {...field("notes")} />
        </Row>
      </Section>

      <DuplicateWarning matches={duplicates} />

      <div className="sticky bottom-0 -mx-4 flex justify-end gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-b-xl">
        <Button variant="outline" render={<Link href={cancelHref} />}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? "Saving…" : editing ? "Save changes" : "Register learner"}
        </Button>
      </div>
    </form>
  );
}

// ── pieces ─────────────────────────────────────────────────────────────────

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function Num({ n }: { n: number }) {
  return <span className="mr-1 text-xs text-muted-foreground tabular-nums">{String(n).padStart(2, "0")}.</span>;
}

function Row({
  n,
  label,
  htmlFor,
  error,
  hint,
  children,
}: {
  n?: number;
  label: ReactNode;
  htmlFor: string;
  error?: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="grid content-start gap-1.5">
      <label htmlFor={htmlFor} className="text-sm leading-snug font-medium">
        {n ? <Num n={n} /> : null}
        {label}
      </label>
      {children}
      {error ? (
        <ErrorText id={`${htmlFor}-error`} message={error} />
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

function ErrorText({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="text-sm text-destructive">
      {message}
    </p>
  );
}

function DuplicateWarning({ matches }: { matches: DuplicateMatch[] }) {
  if (matches.length === 0) return null;
  return (
    <div
      role="status"
      className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-800 dark:bg-amber-950/40"
    >
      <p className="mb-2 flex items-center gap-2 font-medium text-amber-900 dark:text-amber-200">
        <AlertTriangle className="size-4" aria-hidden />
        This learner may already be registered
      </p>
      <ul className="grid gap-1.5">
        {matches.map((m) => (
          <li key={m.id}>
            <Link
              href={`/dashboard/learners/${m.id}`}
              target="_blank"
              className="font-medium underline underline-offset-4"
            >
              {m.registrationNo} · {m.fullName}
            </Link>{" "}
            <span className="text-muted-foreground">— {m.reasons.join(", ")}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-muted-foreground">Check before saving. You can still register them if it’s a different person.</p>
    </div>
  );
}

/** Looks for existing learners with the same NIC, phone, birth certificate or name + birthday. */
function useDuplicateCheck(control: Control<LearnerFormValues>, excludeId?: string) {
  const values = useWatch({ control });
  const params = useMemo(
    () => ({
      nic: values.nic && nicBirthDate(values.nic) ? values.nic : undefined,
      birthCertificateNo: values.birthCertificateNo || undefined,
      mobile: values.mobile && PHONE.test(values.mobile) ? values.mobile : undefined,
      telephone: values.telephone && PHONE.test(values.telephone) ? values.telephone : undefined,
      email: values.email || undefined,
      fullName: values.fullName || undefined,
      dateOfBirth: values.dateOfBirth || undefined,
      excludeId,
    }),
    [
      values.nic,
      values.birthCertificateNo,
      values.mobile,
      values.telephone,
      values.email,
      values.fullName,
      values.dateOfBirth,
      excludeId,
    ],
  );
  const [debounced, setDebounced] = useState(params);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(params), 500);
    return () => clearTimeout(t);
  }, [params]);

  const hasKey = !!(debounced.nic || debounced.birthCertificateNo || debounced.mobile || debounced.telephone || debounced.email || debounced.dateOfBirth);
  const query = useQuery({
    queryKey: ["learner-duplicates", debounced],
    queryFn: ({ signal }) => api<DuplicateMatch[]>(`/learners/duplicates${qs(debounced)}`, { signal }),
    enabled: hasKey && !excludeId,
    staleTime: 30_000,
  });
  return hasKey && !excludeId ? (query.data ?? []) : [];
}

// ── request bodies ─────────────────────────────────────────────────────────

function toCreateBody(v: LearnerFormValues) {
  const body: Record<string, unknown> = {
    registeredOn: v.registeredOn || undefined,
    vehicleClasses: v.vehicleClasses,
    dateOfBirth: v.dateOfBirth,
    district: v.district,
    heightCm: v.heightCm ? Number(v.heightCm) : undefined,
    createPortalAccount: v.createPortalAccount && !!v.email,
  };
  for (const key of TEXT_FIELDS) body[key] = v[key] || undefined;
  return body;
}

function toUpdateBody(
  v: LearnerFormValues,
  dirty: Partial<Record<keyof LearnerFormValues, unknown>>,
  sensitiveHidden: boolean,
) {
  const body: Record<string, unknown> = {};
  for (const key of Object.keys(dirty) as (keyof LearnerFormValues)[]) {
    if (key === "createPortalAccount") continue;
    if (key === "heightCm") {
      body.heightCm = v.heightCm ? Number(v.heightCm) : null;
    } else if (key === "vehicleClasses") {
      body.vehicleClasses = v.vehicleClasses;
    } else if ((SENSITIVE as readonly string[]).includes(key) && sensitiveHidden && !v[key]) {
      // Blank hidden field: keep the saved value.
      continue;
    } else {
      const value = v[key];
      body[key] = value === "" ? null : value;
    }
  }
  return body;
}
