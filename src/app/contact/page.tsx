import type { Metadata } from "next";
import Link from "next/link";
import { ContactDetails, Part, PolicyPage } from "@/features/legal/parts";
import { hospitalDetails } from "@/features/legal/queries";

export const metadata: Metadata = { title: "Contact us", robots: { index: true } };

export default async function ContactPage() {
  const hospital = await hospitalDetails();

  return (
    <PolicyPage
      hospital={hospital}
      title="Contact us"
      dated={false}
      intro={<>For bookings, payments, refunds or questions about your consultation, contact {hospital.name}. Please keep your booking reference (starting with &ldquo;OB-&rdquo;) ready.</>}
    >
      <Part title="Hospital">
        <ContactDetails hospital={hospital} />
      </Part>

      <Part title="Ask us a question">
        <p><Link href="/enquire" className="link">Send an enquiry</Link> and our staff will call you back.</p>
      </Part>

      <Part title="Online consultations">
        <ul>
          <li><Link href="/customer-booking" className="link">Book an online video consultation</Link></li>
          <li>Your booking page, video call link and prescription are sent to you when you book. Keep these links private.</li>
          <li>To cancel or change a booking, see our <Link href="/refund-policy" className="link">Refund &amp; Cancellation Policy</Link>.</li>
        </ul>
      </Part>

      <Part title="In an emergency">
        <p className="rounded-lg bg-danger-soft px-4 py-3 font-medium text-danger">
          Do not use online consultation for an emergency. Call 108 or go to the nearest hospital at once.
        </p>
      </Part>
    </PolicyPage>
  );
}
