"use client";

import Link from "next/link";
import { CalendarDays, CreditCard, GraduationCap, MonitorPlay } from "lucide-react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/page-header";
import { MyLearnerCard } from "@/components/my-learner-card";
import { useMe } from "@/hooks/use-me";

const LINKS = [
  { href: "/portal/courses", icon: MonitorPlay, title: "My Courses", text: "Theory lesson videos and your progress." },
  { href: "/portal/schedule", icon: CalendarDays, title: "My Schedule", text: "Your driving lessons, attendance and instructor feedback." },
  { href: "/portal/payments", icon: CreditCard, title: "My Payments", text: "Fees, receipts and your balance." },
  { href: "/portal/exams", icon: GraduationCap, title: "My Exams", text: "Written exam, trial and mock test dates and results." },
];

export default function PortalHome() {
  const { data: me } = useMe();
  if (!me) return null;
  return (
    <>
      <PageHeader title={`Hello, ${me.user.firstName}`} description={`Welcome to ${me.school.name}.`} />
      <div className="mb-6">
        <MyLearnerCard />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {LINKS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="rounded-xl focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <Card className="h-full transition-colors hover:bg-muted/30">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <item.icon className="size-4 text-primary" aria-hidden />
                  {item.title}
                </CardTitle>
                <CardDescription>{item.text}</CardDescription>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>
    </>
  );
}
