"use client";

import { SchoolLogo } from "@/components/school-logo";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowLeft, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PermissionGate } from "@/components/permission-gate";
import { FormError } from "@/components/form-field";
import { useMe } from "@/hooks/use-me";
import { useVehicleClasses } from "@/hooks/use-vehicle-classes";
import { ApiError } from "@/lib/api";
import { LABELS, formatFormDate, type LabelKey } from "@/lib/learners";
import { useLearner } from "../../use-learner";

export default function PrintLearnerPage() {
  return (
    <PermissionGate permission="learner.read">
      <PrintLearner />
    </PermissionGate>
  );
}

/** The registration form, filled in, for the learner to check and sign. */
function PrintLearner() {
  const { id } = useParams<{ id: string }>();
  const learner = useLearner(id);
  const { data: me } = useMe();
  const classes = useVehicleClasses();

  if (learner.isError) {
    return <FormError messages={learner.error instanceof ApiError ? learner.error.messages : ["Could not load the learner."]} />;
  }
  if (!learner.data) return <Skeleton className="mx-auto h-[60rem] max-w-[210mm]" />;
  const l = learner.data;
  const chosen = new Set(l.vehicleClasses.map((c) => c.code));

  return (
    <>
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-2">
        <Link href={`/dashboard/learners/${l.id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden /> Back
        </Link>
        <Button onClick={() => window.print()}>
          <Printer /> Print
        </Button>
      </div>
      {l.sensitiveHidden ? (
        <p className="no-print mx-auto mb-4 max-w-[210mm] text-sm text-amber-700 dark:text-amber-300">
          ID numbers are partly hidden for your role, so they print hidden too.
        </p>
      ) : null}

      <article className="mx-auto max-w-[210mm] bg-white p-8 text-[13px] leading-relaxed text-black shadow-sm ring-1 ring-black/10 print:p-0 print:shadow-none print:ring-0">
        <header className="mb-4 flex items-start justify-between gap-4 border-b-2 border-black pb-3">
          <SchoolLogo size={72} />
          <div className="flex-1">
            <h1 className="text-xl font-bold">{me?.school.name ?? "Driving School"}</h1>
            <p className="font-si">ලියාපදිංචි කිරීමේ පෝරමය</p>
            <p>Learner Registration Form</p>
          </div>
          <div className="text-right">
            <p className="font-si text-xs">{LABELS.registrationNo[0]}</p>
            <p className="text-xs">{LABELS.registrationNo[1]}</p>
            <p className="mt-1 rounded border-2 border-black px-3 py-1 font-mono text-base font-bold">{l.registrationNo}</p>
            {l.paperRegNo ? <p className="mt-1 text-xs">Paper no: {l.paperRegNo}</p> : null}
          </div>
        </header>

        <ol className="grid gap-2.5">
          <Line n={1} field="fullName">{l.fullName}</Line>
          <Line n={2} field="nameWithInitials">{l.nameWithInitials}</Line>
          <Line n={3} field="vehicleClasses">
            <span className="flex flex-wrap gap-x-3 gap-y-1">
              {(classes.data ?? l.vehicleClasses).map((c) => (
                <span key={c.code} className="inline-flex items-center gap-1">
                  <span className="inline-grid size-3.5 place-items-center border border-black text-[10px] leading-none">
                    {chosen.has(c.code) ? "✓" : ""}
                  </span>
                  {c.code}
                </span>
              ))}
            </span>
          </Line>
          <li className="rounded border border-black p-2">
            <div className="grid gap-2">
              <Line n={4} field="personalAddress" bare>{l.personalAddress}</Line>
              <Line field="officeAddress" bare>{l.officeAddress}</Line>
              <div className="grid grid-cols-2 gap-4">
                <Line field="telephone" bare>{l.telephone}</Line>
                <Line field="mobile" bare>{l.mobile}</Line>
              </div>
              {l.email ? <Line field="email" bare>{l.email}</Line> : null}
            </div>
          </li>
          <Line n={5} field="nic">{l.nic}</Line>
          <Line n={6} field="dateOfBirth">{formatFormDate(l.dateOfBirth)}</Line>
          <Line n={7} field="heightCm">{l.heightCm ? `${l.heightCm} cm` : null}</Line>
          <Line n={8} field="nationality">{l.nationality}</Line>
          <Line n={9} field="birthCertificateNo">{l.birthCertificateNo}</Line>
          <Line n={10} field="drivingLicenceNo">{l.drivingLicenceNo}</Line>
          <Line n={11} field="district">{l.district}</Line>
          <Line n={12} field="dsOffice">{l.dsOffice}</Line>
          <li className="rounded border border-black p-2">
            <Label n={13} field="education" />
            <div className="mt-1 grid grid-cols-2 gap-4">
              <Line field="olQualification" bare>{l.olQualification}</Line>
              <Line field="alQualification" bare>{l.alQualification}</Line>
            </div>
          </li>
          <Line n={14} field="occupation">{l.occupation}</Line>
        </ol>

        <footer className="mt-16 flex items-end justify-between gap-8">
          <div className="text-center">
            <p className="min-w-40 border-b border-dotted border-black pb-1 font-mono">{formatFormDate(l.registeredOn)}</p>
            <p className="mt-1 text-xs">
              <span className="font-si">{LABELS.registeredOn[0]}</span> / {LABELS.registeredOn[1]}
            </p>
          </div>
          <div className="text-center">
            <p className="min-w-48 border-b border-dotted border-black pb-1">&nbsp;</p>
            <p className="mt-1 text-xs">
              <span className="font-si">{LABELS.signature[0]}</span> / {LABELS.signature[1]}
            </p>
          </div>
        </footer>
      </article>
    </>
  );
}

function Label({ n, field }: { n?: number; field: LabelKey }) {
  const [si, en] = LABELS[field];
  return (
    <span className="block leading-tight">
      {n ? <span className="mr-1 tabular-nums">{String(n).padStart(2, "0")}.</span> : null}
      <span className="font-si">{si}</span>
      <span className="block text-[11px]">{en}</span>
    </span>
  );
}

function Line({ n, field, bare, children }: { n?: number; field: LabelKey; bare?: boolean; children: ReactNode }) {
  const Tag = bare ? "div" : "li";
  return (
    <Tag className="grid grid-cols-[13rem_1fr] items-end gap-3">
      <Label n={n} field={field} />
      <span className="min-h-6 border-b border-dotted border-black pb-0.5 whitespace-pre-line">{children || " "}</span>
    </Tag>
  );
}
