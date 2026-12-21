import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";

export const metadata: Metadata = { title: "No access" };

export default function NoAccessPage() {
  return (
    <>
      <PageHeader title="You don't have access to this page">
        Ask an admin to change your role if you need it.
      </PageHeader>
      <Link href="/dashboard" className="button">Go to dashboard</Link>
    </>
  );
}
