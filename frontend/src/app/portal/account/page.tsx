"use client";

import { PageHeader } from "@/components/page-header";
import { ProfileCard } from "@/components/profile-card";
import { ChangePasswordForm } from "@/components/change-password-form";
import { useMe } from "@/hooks/use-me";

export default function PortalAccountPage() {
  const { data: me } = useMe();
  if (!me) return null;
  return (
    <>
      <PageHeader title="My account" />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <ProfileCard me={me} />
        {/* Learners on a WhatsApp link have no email or password to change. */}
        {me.user.email ? <ChangePasswordForm /> : null}
      </div>
    </>
  );
}
