"use client";

import { PageHeader } from "@/components/page-header";
import { ProfileCard } from "@/components/profile-card";
import { ChangePasswordForm } from "@/components/change-password-form";
import { useMe } from "@/hooks/use-me";

export default function AccountPage() {
  const { data: me } = useMe();
  if (!me) return null;
  return (
    <>
      <PageHeader title="My account" description="Your profile and sign-in settings." />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <ProfileCard me={me} />
        <ChangePasswordForm />
      </div>
    </>
  );
}
