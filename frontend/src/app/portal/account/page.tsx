"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/page-header";
import { ChangePasswordForm } from "@/components/change-password-form";
import { PortalSettingsCard } from "@/components/portal-controls";
import { InstallAppCard } from "@/components/install-app";
import { useMe } from "@/hooks/use-me";
import { formatDateTime, fullName } from "@/lib/format";
import { useT, type MessageKey } from "@/lib/i18n";

export default function PortalAccountPage() {
  const { data: me } = useMe();
  const t = useT();
  if (!me) return null;
  const rows: [MessageKey, string][] = [
    ["account.name", fullName(me.user)],
    ...(me.user.email ? [["account.email", me.user.email] as [MessageKey, string]] : []),
    ...(me.user.phone ? [["account.phone", me.user.phone] as [MessageKey, string]] : []),
    ["account.lastSignIn", formatDateTime(me.user.lastLoginAt, me.school.timezone)],
  ];
  return (
    <>
      <PageHeader title={t("nav.account")} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="grid gap-6">
          <InstallAppCard />
          <PortalSettingsCard />
        </div>
        <div className="grid gap-6">
          <Card>
            <CardHeader>
              <CardTitle>{t("account.profile")}</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="divide-y text-sm">
                {rows.map(([key, value]) => (
                  <div key={key} className="grid gap-0.5 py-2 sm:grid-cols-[9rem_1fr] sm:gap-4">
                    <dt className="text-xs text-muted-foreground sm:text-sm">{t(key)}</dt>
                    <dd className="min-w-0 break-words">{value}</dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>
          {/* Learners on a WhatsApp link have no email or password to change. */}
          {me.user.email ? <ChangePasswordForm /> : null}
        </div>
      </div>
    </>
  );
}
