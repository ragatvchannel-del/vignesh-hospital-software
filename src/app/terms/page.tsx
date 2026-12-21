import type { Metadata } from "next";
import Link from "next/link";
import { ContactDetails, Part, PolicyPage } from "@/features/legal/parts";
import { hospitalDetails } from "@/features/legal/queries";

export const metadata: Metadata = { title: "Terms & Conditions", robots: { index: true } };

export default async function TermsPage() {
  const hospital = await hospitalDetails();
  const name = hospital.name;

  return (
    <PolicyPage
      hospital={hospital}
      title="Terms & Conditions"
      intro={<>These terms apply when you book or attend an online video consultation with {name}, or use any page of this website. By booking or paying, you agree to them.</>}
    >
      <Part title="1. About this service">
        <p>
          {name} offers online video consultations with its registered medical practitioners. A consultation is booked for a
          session (morning or evening) on a chosen day. You receive a token number and a private link to join the video call.
        </p>
        <p>
          Consultations follow the Telemedicine Practice Guidelines issued under the Indian Medical Council (Professional
          Conduct, Etiquette and Ethics) Regulations, as amended from time to time.
        </p>
      </Part>

      <Part title="2. Not for emergencies">
        <p className="rounded-md bg-danger-soft px-4 py-3 font-medium text-danger">
          Online consultation is not suitable for medical emergencies. In an emergency, such as chest pain, difficulty in
          breathing, severe bleeding, unconsciousness or a serious injury, call 108 or go to the nearest hospital at once.
        </p>
      </Part>

      <Part title="3. What an online consultation can and cannot do">
        <ul>
          <li>The doctor decides whether your condition can be handled over video. If a physical examination, test or in-person visit is needed, the doctor will tell you, and the consultation may end with that advice.</li>
          <li>The doctor may issue a digital prescription. Some medicines cannot be prescribed online under the guidelines, and the doctor decides what is appropriate.</li>
          <li>Medicines, laboratory tests, scans and procedures are not included in the consultation fee and are charged separately.</li>
        </ul>
      </Part>

      <Part title="4. Your responsibilities">
        <ul>
          <li>Give your correct name, age, gender and mobile number, and tell the doctor your full medical history, current medicines and allergies.</li>
          <li>For a child or a person who cannot consent, a parent or guardian must book and be present during the call.</li>
          <li>Join from a quiet, private place with a working camera, microphone and internet connection, at your session time.</li>
          <li>Keep your booking and video call links to yourself. Anyone with the link can see your booking details.</li>
          <li>Do not record the consultation without the doctor&apos;s permission.</li>
        </ul>
      </Part>

      <Part title="5. Booking and payment">
        <ul>
          <li>The consultation fee is shown on the booking page before you pay, in Indian Rupees.</li>
          <li>You can pay online through our payment partner, or by UPI to the hospital&apos;s UPI ID shown on the booking page. When you pay by UPI, you enter the 12-digit UPI reference (UTR) number and the hospital confirms the payment before the booking is confirmed.</li>
          <li>Your booking is confirmed only when the payment is received and a token number is shown on your booking page.</li>
          <li>Card and bank details are handled by the payment partner or your UPI app. The hospital never sees or stores them.</li>
          <li>Cancellations and refunds follow our <Link href="/refund-policy" className="link">Refund &amp; Cancellation Policy</Link>.</li>
        </ul>
      </Part>

      <Part title="6. Timing and missed calls">
        <p>
          Patients are seen in token order within the session, so the exact time may vary. If the doctor is delayed or
          unavailable, the hospital will contact you to reschedule or refund. If you do not join during your session, the
          consultation is treated as missed.
        </p>
      </Part>

      <Part title="7. Technical problems">
        <p>
          The video call runs over the internet and may be affected by your device or connection. If a call cannot be
          completed because of a problem on our side, the hospital will reschedule it or refund the fee.
        </p>
      </Part>

      <Part title="8. Your information">
        <p>
          We use your details only to provide your care, as explained in our <Link href="/privacy" className="link">Privacy Policy</Link>.
        </p>
      </Part>

      <Part title="9. Limits of responsibility">
        <p>
          The doctor gives advice based on the information you share and what can be seen over video. {name} is not
          responsible for harm caused by incorrect or incomplete information given by the patient, by not following the
          doctor&apos;s advice, or by events outside its reasonable control, such as internet or power failures. Nothing in
          these terms limits any right you have under Indian law.
        </p>
      </Part>

      <Part title="10. Changes and governing law">
        <p>
          We may update these terms. The version on this page on the day you book applies to that booking. These terms are
          governed by the laws of India, and disputes are subject to the courts having jurisdiction over the hospital&apos;s
          address.
        </p>
      </Part>

      <Part title="11. Contact">
        <ContactDetails hospital={hospital} />
      </Part>
    </PolicyPage>
  );
}
