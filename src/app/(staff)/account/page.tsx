import type { Metadata } from "next";
import { CenteredPage } from "@/components/centered-page";
import { PageHeader } from "@/components/page-header";
import { PasswordForm } from "@/features/auth/password-form";
import { requireSignedIn } from "@/lib/session";

export const metadata: Metadata = { title: "My account" };

export default async function AccountPage() {
  const user = await requireSignedIn();
  return (
    <CenteredPage width="small">
      <PageHeader title={user.mustChangePassword ? "Choose your own password" : "My account"}>
        {user.mustChangePassword
          ? "Your current password is temporary. Change it to continue."
          : `You are signed in as "${user.username}".`}
      </PageHeader>
      <PasswordForm />
    </CenteredPage>
  );
}
