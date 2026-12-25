import type { Metadata } from "next";
import { ContactDetails, Part, PolicyPage } from "@/features/legal/parts";
import { hospitalDetails } from "@/features/legal/queries";

export const metadata: Metadata = { title: "Privacy Policy", robots: { index: true } };

export default async function PrivacyPage() {
  const hospital = await hospitalDetails();
  const name = hospital.name;

  return (
    <PolicyPage
      hospital={hospital}
      title="Privacy Policy"
      intro={<>This policy explains what personal information {name} collects through this website and online consultations, why, and how it is protected. We follow the Digital Personal Data Protection Act, 2023 and the rules on keeping medical records confidential.</>}
    >
      <Part title="1. What we collect">
        <ul>
          <li><strong>Booking details:</strong> the patient&apos;s name, mobile number, gender, age and the reason for the consultation.</li>
          <li><strong>Enquiries:</strong> your name, mobile number and question, when you ask us something on this website or by phone.</li>
          <li><strong>Feedback and complaints:</strong> your rating of a visit and what you tell us about it.</li>
          <li><strong>Medical information:</strong> what you tell the doctor, the doctor&apos;s notes and any prescription written for you.</li>
          <li><strong>Payment details:</strong> the amount, the date, and the payment or UPI reference number. We do not collect or store card numbers, bank passwords or UPI PINs.</li>
          <li><strong>Technical details:</strong> basic information your browser sends, such as the time of a visit, used to keep the service secure and working.</li>
        </ul>
      </Part>

      <Part title="2. Why we use it">
        <ul>
          <li>To book, confirm and run your consultation, and to give you your token, video link and prescription.</li>
          <li>To keep your medical record, so the doctors treating you have your history.</li>
          <li>To make bills and receipts, check payments and handle refunds.</li>
          <li>To contact you about your booking, follow-up visits and reminders, by phone, SMS or WhatsApp.</li>
          <li>To answer your enquiries, ask how your visit went, and put right what went wrong.</li>
          <li>To tell you about our health camps and similar news, only if you agreed to it. You can stop these at any time.</li>
          <li>To meet legal duties, such as keeping medical and accounting records.</li>
        </ul>
        <p>We do not sell your information, and we do not share it with advertisers.</p>
      </Part>

      <Part title="3. Who can see it">
        <ul>
          <li><strong>Hospital staff:</strong> doctors and staff who need it for your care or billing, each with their own login.</li>
          <li><strong>Video call provider:</strong> calls run through Daily (daily.co). Each call uses a private room that only people with your link can join, and the room closes after your appointment day. The hospital does not record consultations.</li>
          <li><strong>Message provider:</strong> some reminders and feedback requests may be sent on WhatsApp through Wati (wati.io), which receives your name, mobile number and the text of the message, such as the doctor and date. WhatsApp handles these messages under its own privacy policy.</li>
          <li><strong>Payment partner:</strong> when you pay online, the payment is handled by Cashfree Payments, a payment aggregator regulated by the Reserve Bank of India, under its own privacy policy.</li>
          <li><strong>Authorities:</strong> only when the law requires it.</li>
        </ul>
      </Part>

      <Part title="4. How we protect it">
        <ul>
          <li>Records are kept in the hospital&apos;s own system, reached only by staff with a personal password.</li>
          <li>Booking, video call and prescription links contain a long secret code that cannot be guessed. Do not share them.</li>
          <li>Important actions in the system are logged, so we can see who did what and when.</li>
        </ul>
      </Part>

      <Part title="5. How long we keep it">
        <p>
          Medical records are kept for as long as the law requires and as long as they are useful for your care. Payment and
          billing records are kept for the period required by tax law. Booking requests that are never paid may be removed.
        </p>
      </Part>

      <Part title="6. Your rights">
        <p>You can ask us to:</p>
        <ul>
          <li>tell you what personal information we hold about you,</li>
          <li>correct information that is wrong or incomplete,</li>
          <li>delete information we no longer need, unless the law requires us to keep it,</li>
          <li>stop contacting you with reminders, feedback requests or news, and</li>
          <li>name another person to use these rights for you if you cannot.</li>
        </ul>
        <p>
          To use these rights or to complain, contact the hospital using the details below. If you are not satisfied with our
          answer, you may approach the Data Protection Board of India.
        </p>
      </Part>

      <Part title="7. Cookies">
        <p>
          The patient pages of this website do not use advertising or tracking cookies. The staff login uses one cookie to keep
          staff signed in. The payment partner&apos;s page may use its own cookies to process the payment securely.
        </p>
      </Part>

      <Part title="8. Children">
        <p>A parent or guardian books and gives consent for patients under 18 years of age.</p>
      </Part>

      <Part title="9. Changes">
        <p>We may update this policy. The date at the top shows when it last changed.</p>
      </Part>

      <Part title="10. Contact and grievances">
        <ContactDetails hospital={hospital} />
      </Part>
    </PolicyPage>
  );
}
