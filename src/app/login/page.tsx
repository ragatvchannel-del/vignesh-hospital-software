import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { Mark } from "@/components/mark";
import { ThemeToggle } from "@/components/theme-toggle";
import { LoginForm } from "@/features/auth/login-form";
import { getUser } from "@/lib/session";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage() {
  if (await getUser()) redirect("/dashboard");
  return (
    <main className="grid min-h-dvh grid-rows-[auto_1fr] bg-surface lg:grid-cols-2 lg:p-4 lg:grid-rows-1">
      <div className="relative overflow-hidden bg-pine px-6 py-8 text-white lg:flex lg:flex-col lg:justify-end lg:rounded-2xl lg:p-12">
        {/* The emblem from the logo, large and faint. */}
        <Image
          src="/logo-mark-shape.webp" alt="" width={544} height={544} unoptimized priority
          className="absolute -top-20 -right-24 hidden w-[34rem] opacity-15 lg:block"
        />
        <div className="relative flex items-center gap-3 lg:block">
          <Mark className="size-10 lg:mb-6 lg:size-14" />
          <h1 className="text-2xl font-semibold tracking-tight lg:text-4xl">Vignesh Hospital</h1>
        </div>
      </div>
      <div className="relative flex items-start justify-center px-6 py-10 lg:items-center">
        <ThemeToggle className="absolute top-3 right-3" />
        <div className="w-full max-w-sm">
          <h2 className="text-2xl font-semibold tracking-tight">Staff sign in</h2>
          <p className="mt-1 mb-6 text-sm text-muted">Use the username your admin gave you.</p>
          <LoginForm />
          <p className="mt-6 text-sm text-muted">Forgot your password? Ask an admin to reset it.</p>
        </div>
      </div>
    </main>
  );
}
