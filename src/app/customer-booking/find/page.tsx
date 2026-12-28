import type { Metadata } from "next";
import Link from "next/link";
import { Mark } from "@/components/mark";
import { ThemeToggle } from "@/components/theme-toggle";
import { getSettings } from "@/features/billing/queries";
import { FindBookingForm } from "@/features/consultation/find-form";
import { PublicFooter } from "@/features/legal/parts";

export const metadata: Metadata = { title: "Find my booking", robots: { index: false, follow: false } };

export default async function FindBookingPage() {
  const settings = await getSettings();
  return (
    <div className="min-h-dvh bg-canvas px-4 pt-3 pb-8 sm:pb-12">
      <ThemeToggle className="mb-2 ml-auto" />
      <main className="mx-auto max-w-lg space-y-6">
        <div className="flex items-center gap-3">
          <Mark />
          <div>
            <p className="text-lg font-semibold">{settings.name}</p>
            <p className="text-sm text-muted">Online video consultation</p>
          </div>
        </div>
        <section className="card space-y-5 p-6">
          <div>
            <h1 className="text-xl font-semibold">Find my booking</h1>
            <p className="mt-1 text-sm text-muted">Lost your video call link? Enter your mobile number and booking reference to open it again.</p>
          </div>
          <FindBookingForm />
        </section>
        <p className="text-center text-sm text-muted">
          {settings.phone ? <>No reference? Call <a href={`tel:${settings.phone}`} className="link">{settings.phone}</a>. </> : null}
          <Link href="/customer-booking" className="link">Book a new consultation</Link>
        </p>
        <PublicFooter className="pt-2" />
      </main>
    </div>
  );
}
