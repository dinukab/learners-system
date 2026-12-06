"use client";

import Image from "next/image";
import { useQuery } from "@tanstack/react-query";
import {
  Bell,
  Bookmark,
  CalendarDays,
  Car,
  Check,
  CreditCard,
  GraduationCap,
  Languages,
  LifeBuoy,
  MessageCircle,
  MonitorPlay,
  Phone,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InstallAppCard } from "@/components/install-app";
import { ProgressBar } from "@/components/progress-bar";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/api";
import type { LearnerExams } from "@/lib/exams";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { COMPLETION_PERCENT } from "@/lib/learning";
import { whatsappNumber, whatsappUrl } from "@/lib/portal-link";
import { cn } from "@/lib/utils";

/** The learner's overview: how far they've come, and how to use the portal. */
export default function PortalHome() {
  const { data: me } = useMe();
  if (!me) return null;
  return (
    <>
      <Hero firstName={me.user.firstName} school={me.school.name} />
      <InstallAppCard dismissible className="mb-6" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        {/* On phones the two columns dissolve into one list, ordered by importance. */}
        <div className="contents lg:grid lg:content-start lg:gap-6">
          <div className="order-2 min-w-0">
            <HowToUse />
          </div>
        </div>
        <div className="contents lg:grid lg:content-start lg:gap-6">
          <div className="order-1 min-w-0">
            <Journey />
          </div>
          <div className="order-3 min-w-0">
            <HelpCard phone={me.school.phone} />
          </div>
        </div>
      </div>
    </>
  );
}

// ─── Hero ────────────────────────────────────────────────────────────────────

function Hero({ firstName, school }: { firstName: string; school: string }) {
  const { t } = useI18n();

  return (
    <section className="relative isolate mb-6 overflow-hidden rounded-2xl bg-[linear-gradient(135deg,#02060e_0%,#032a63_50%,#0356c5_100%)] text-white shadow-lg ring-1 ring-black/5">
      {/* A road running under the car. */}
      <div
        aria-hidden
        className="pointer-events-none absolute -inset-y-16 right-[2%] w-40 rotate-[10deg] bg-white/[0.07] sm:right-[8%] sm:w-52"
      >
        <div className="absolute inset-y-0 left-1/2 border-l-2 border-dashed border-white/30" />
        <div className="absolute inset-y-0 left-2 border-l border-white/15" />
        <div className="absolute inset-y-0 right-2 border-l border-white/15" />
      </div>
      <div aria-hidden className="pointer-events-none absolute -top-24 -left-16 size-64 rounded-full bg-[#0356c5]/40 blur-3xl" />

      <Image
        src="/sonega-car.svg"
        alt={t("home.carAlt")}
        width={460}
        height={890}
        unoptimized
        priority
        className="pointer-events-none absolute -top-8 -right-6 h-[130%] w-auto rotate-[10deg] drop-shadow-[0_20px_25px_rgba(0,0,0,0.45)] duration-1000 animate-in fade-in slide-in-from-bottom-16 motion-reduce:animate-none sm:right-[4%] sm:h-[150%]"
      />

      <div className="relative z-10 flex min-h-48 flex-col justify-center p-5 sm:min-h-56 sm:p-8">
        <div className="max-w-[60%] sm:max-w-md">
          <p className="text-xs font-medium tracking-wide text-white/70 uppercase">{school}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{t("home.hello", { name: firstName })}</h1>
          <p className="mt-2 text-sm text-white/80 sm:text-base">{t("home.tagline")}</p>
        </div>
      </div>
    </section>
  );
}

// ─── Journey ─────────────────────────────────────────────────────────────────

type StepKey = "registered" | "courses" | "written" | "lessons" | "mock" | "practical" | "licence";
const STEPS: StepKey[] = ["registered", "courses", "written", "lessons", "mock", "practical", "licence"];

/** Registration to licence as a road with milestones, from the exam readiness checks. */
function Journey() {
  const { t } = useI18n();
  const data = useQuery({
    queryKey: ["my-exams"],
    queryFn: ({ signal }) => api<LearnerExams>("/me/exams", { signal }),
    retry: false,
  });
  if (!data.data) return null;
  const ready = Object.fromEntries(data.data.readiness.map((r) => [r.key, r.done])) as Record<string, boolean>;
  const done: Record<StepKey, boolean> = {
    registered: true,
    courses: !!ready.courses,
    written: !!ready.written,
    lessons: !!ready.lessons,
    mock: !!ready.mock,
    practical: !!ready.practical,
    licence: !!ready.practical,
  };
  const count = STEPS.filter((s) => done[s]).length;
  const current = STEPS.find((s) => !done[s]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Car className="size-4 text-primary" aria-hidden />
          {t("journey.title")}
        </CardTitle>
        <CardDescription>{t("journey.count", { done: count, total: STEPS.length })}</CardDescription>
        <ProgressBar percent={Math.round((count / STEPS.length) * 100)} label={t("journey.title")} className="mt-1 max-w-none" />
      </CardHeader>
      <CardContent>
        <ol>
          {STEPS.map((step, i) => {
            const isDone = done[step];
            const isCurrent = step === current;
            const last = i === STEPS.length - 1;
            return (
              <li key={step} className={cn("relative flex gap-3", !last && "pb-5")}>
                {!last ? (
                  <span
                    aria-hidden
                    className={cn(
                      "absolute top-9 bottom-1 left-4 -translate-x-1/2",
                      isDone ? "w-0.5 bg-emerald-500" : "border-l-2 border-dashed border-muted-foreground/30",
                    )}
                  />
                ) : null}
                <span
                  className={cn(
                    "relative z-10 grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold",
                    isDone && "bg-emerald-500 text-white",
                    isCurrent && "bg-primary text-primary-foreground ring-4 ring-primary/20",
                    !isDone && !isCurrent && "bg-muted text-muted-foreground",
                  )}
                >
                  {isDone ? (
                    <Check className="size-4" aria-label={t("ready.done")} />
                  ) : isCurrent ? (
                    <Car className="size-4" aria-hidden />
                  ) : (
                    i + 1
                  )}
                </span>
                <div className="min-w-0 pt-1">
                  <p className={cn("text-sm font-medium", !isDone && !isCurrent && "text-muted-foreground")}>
                    {t(`journey.${step}`)}
                    {isCurrent ? (
                      <span className="ml-2 inline-flex rounded-full bg-primary/10 px-2 py-0.5 align-middle text-[11px] font-semibold text-primary">
                        {t("journey.here")}
                      </span>
                    ) : null}
                  </p>
                  <p className="text-xs text-muted-foreground">{t(`journey.${step}.hint`)}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}

// ─── How to use ──────────────────────────────────────────────────────────────

const GUIDE: { icon: LucideIcon; title: MessageKey; text: MessageKey }[] = [
  { icon: MonitorPlay, title: "guide.courses.title", text: "guide.courses.text" },
  { icon: CalendarDays, title: "guide.lessons.title", text: "guide.lessons.text" },
  { icon: CreditCard, title: "guide.payments.title", text: "guide.payments.text" },
  { icon: GraduationCap, title: "guide.exams.title", text: "guide.exams.text" },
  { icon: Bell, title: "guide.bell.title", text: "guide.bell.text" },
  { icon: Languages, title: "guide.settings.title", text: "guide.settings.text" },
];

/** Six short cards; a swipeable row on phones, a grid on wider screens. */
function HowToUse() {
  const { t } = useI18n();
  return (
    <section aria-labelledby="guide-title">
      <div className="mb-3">
        <h2 id="guide-title" className="text-base font-semibold">
          {t("guide.title")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("guide.intro")}</p>
      </div>
      <ol className="-mx-3 flex snap-x snap-mandatory scroll-px-3 gap-3 overflow-x-auto px-3 pb-2 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0 xl:grid-cols-3 [&::-webkit-scrollbar]:hidden">
        {GUIDE.map((g, i) => (
          <li key={g.title} className="w-[80%] shrink-0 snap-start rounded-xl border bg-card p-4 shadow-xs sm:w-auto">
            <div className="mb-3 flex items-center justify-between">
              <span className="grid size-10 place-items-center rounded-full bg-[#C50337]/10 text-[#C50337] dark:bg-rose-100">
                <g.icon className="size-5" aria-hidden />
              </span>
              <span className="text-3xl font-bold text-muted-foreground/25 tabular-nums" aria-hidden>
                {i + 1}
              </span>
            </div>
            <h3 className="font-medium">{t(g.title)}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{t(g.text, { need: COMPLETION_PERCENT })}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

// ─── Help ────────────────────────────────────────────────────────────────────

function HelpCard({ phone }: { phone: string | null }) {
  const { t } = useI18n();
  const wa = whatsappNumber(phone);
  return (
    <Card>
      <CardContent className="grid gap-4">
        <div className="flex gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
            <LifeBuoy className="size-5" aria-hidden />
          </span>
          <div>
            <h2 className="font-semibold">{t("help.title")}</h2>
            <p className="text-sm text-muted-foreground">{t("help.text")}</p>
          </div>
        </div>
        {phone ? (
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" size="lg" render={<a href={`tel:${phone.replace(/\s+/g, "")}`} />}>
              <Phone /> {t("help.call")}
            </Button>
            {wa ? (
              <Button
                size="lg"
                className="bg-[#25d366] text-[#063d1b] hover:bg-[#1ebe5b] focus-visible:ring-[#25d366]/40"
                render={<a href={whatsappUrl(wa, "")} target="_blank" rel="noopener noreferrer" />}
              >
                <MessageCircle /> WhatsApp
              </Button>
            ) : null}
          </div>
        ) : null}
        <div className="rounded-lg bg-muted/60 p-3 text-sm">
          <p className="flex items-center gap-2 font-medium">
            <Bookmark className="size-4 text-primary" aria-hidden />
            {t("help.keep.title")}
          </p>
          <p className="mt-1 text-muted-foreground">{t("help.keep.text")}</p>
        </div>
      </CardContent>
    </Card>
  );
}
