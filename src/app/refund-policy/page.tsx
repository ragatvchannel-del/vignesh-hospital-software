import type { Metadata } from "next";
import { ContactDetails, Part, PolicyPage } from "@/features/legal/parts";
import { CANCEL_HOURS_BEFORE, REFUND_BANK_DAYS, REFUND_START_DAYS } from "@/features/legal/policy";
import { hospitalDetails } from "@/features/legal/queries";

export const metadata: Metadata = { title: "Refund & Cancellation Policy", robots: { index: true } };

export default async function RefundPage() {
  const hospital = await hospitalDetails();
  const name = hospital.name;
  const hours = `${CANCEL_HOURS_BEFORE} hour${CANCEL_HOURS_BEFORE === 1 ? "" : "s"}`;

  return (
    <PolicyPage
      hospital={hospital}
      title="Refund & Cancellation Policy"
      intro={<>This policy covers fees paid to {name} for online video consultations booked on this website.</>}
    >
      <Part title="1. Cancelling your booking">
        <p>
          To cancel, call or message the hospital with your booking reference (it starts with &ldquo;OB-&rdquo; and is shown on
          your booking page).
        </p>
        <ul>
          <li><strong>At least {hours} before your session starts:</strong> full refund of the consultation fee.</li>
          <li><strong>Less than {hours} before the session, or after it starts:</strong> no refund. The hospital may, at its choice, move you to another session instead.</li>
          <li><strong>Not joining the call (no-show):</strong> no refund.</li>
        </ul>
      </Part>

      <Part title="2. When we refund in full">
        <p>You get the full fee back, whatever the time, if:</p>
        <ul>
          <li>the hospital cancels your booking, or the doctor is unavailable and you do not want another time,</li>
          <li>you paid, but no place was left in the session and you do not want another time,</li>
          <li>the consultation could not take place because of a technical problem on the hospital&apos;s side,</li>
          <li>you were charged more than once for the same booking (the extra payment is refunded), or</li>
          <li>money was taken from your account but the booking was not confirmed.</li>
        </ul>
      </Part>

      <Part title="3. When we do not refund">
        <ul>
          <li>After the consultation has taken place, including when the doctor advises an in-person visit, tests or another specialist.</li>
          <li>If the call could not go ahead because of a problem with the patient&apos;s own device, internet or surroundings.</li>
          <li>If the information given at booking was false.</li>
        </ul>
      </Part>

      <Part title="4. How refunds are paid">
        <ul>
          <li>Refunds go back to the same account or UPI ID the payment came from. We do not refund in cash for online payments.</li>
          <li>The hospital starts an approved refund within {REFUND_START_DAYS} working days. Your bank or UPI app usually shows it within a further {REFUND_BANK_DAYS}.</li>
          <li>If you have not received a refund after this time, contact us with your booking reference and the payment or UTR number.</li>
        </ul>
      </Part>

      <Part title="5. Rescheduling">
        <p>
          If you cannot make your session, contact us at least {hours} before it starts and we will try to move you to another
          session at no extra cost, depending on availability.
        </p>
      </Part>

      <Part title="6. Contact">
        <ContactDetails hospital={hospital} />
      </Part>
    </PolicyPage>
  );
}
