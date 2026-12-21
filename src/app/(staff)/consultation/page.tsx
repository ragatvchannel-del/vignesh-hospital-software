import type { Metadata } from "next";
import { PlannedModule } from "@/components/planned-module";

export const metadata: Metadata = { title: "Online consultation" };

export default function Page() {
  return <PlannedModule module="consultation" />;
}
