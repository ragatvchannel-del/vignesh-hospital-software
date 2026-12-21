import type { CrmActivityKind, EnquiryInterest, EnquirySource, EnquiryStatus, FollowUpPurpose } from "@/generated/prisma/enums";

export const SOURCE_LABELS: Record<EnquirySource, string> = {
  WALK_IN: "Walk-in",
  PHONE: "Phone call",
  WHATSAPP: "WhatsApp",
  WEBSITE: "Website",
  REFERRAL: "Referral",
  CAMP: "Health camp",
  SOCIAL: "Social media",
  OTHER: "Other",
};
export const SOURCES = Object.keys(SOURCE_LABELS) as EnquirySource[];

export const INTEREST_LABELS: Record<EnquiryInterest, string> = {
  CONSULTATION: "Doctor consultation",
  HEALTH_CHECKUP: "Health check-up",
  LAB: "Lab tests",
  PROCEDURE: "Surgery or procedure",
  ADMISSION: "Admission",
  PHARMACY: "Pharmacy",
  OTHER: "Other",
};
export const INTERESTS = Object.keys(INTEREST_LABELS) as EnquiryInterest[];

/** The pipeline, in order. Converted and lost are the two ends. */
export const STATUS_LABELS: Record<EnquiryStatus, string> = {
  NEW: "New",
  CONTACTED: "Contacted",
  INTERESTED: "Interested",
  CONVERTED: "Converted",
  LOST: "Not interested",
};
export const STATUSES = Object.keys(STATUS_LABELS) as EnquiryStatus[];
export const OPEN_STATUSES: EnquiryStatus[] = ["NEW", "CONTACTED", "INTERESTED"];

export const STATUS_STYLES: Record<EnquiryStatus, string> = {
  NEW: "bg-info-soft text-info",
  CONTACTED: "bg-neutral-soft text-ink",
  INTERESTED: "bg-wait-soft text-wait",
  CONVERTED: "bg-brand-soft text-brand-dark",
  LOST: "bg-neutral-soft text-muted",
};

export const PURPOSE_LABELS: Record<FollowUpPurpose, string> = {
  ENQUIRY: "Enquiry follow-up",
  REVIEW_VISIT: "Review visit",
  LAB_REPORT: "Lab report",
  BILL_DUE: "Bill payment",
  GENERAL: "General",
};
export const PURPOSES = Object.keys(PURPOSE_LABELS) as FollowUpPurpose[];

export const ACTIVITY_LABELS: Record<CrmActivityKind, string> = {
  NOTE: "Note",
  CALL: "Call",
  WHATSAPP: "WhatsApp",
  SMS: "SMS",
  STATUS: "Status",
};

export const enquiryNumber = (number: number) => `EQ-${String(number).padStart(4, "0")}`;

/** "+91 98765 43210", "098765 43210" and the like become ten digits; null if not a mobile number. */
export function tenDigits(value: string) {
  const digits = value.replace(/[\s()-]/g, "").replace(/^(\+91|91(?=\d{10}$)|0)/, "");
  return /^\d{10}$/.test(digits) ? digits : null;
}

/* Messages */

export type TemplateKey = "APPOINTMENT_REMINDER" | "FOLLOW_UP" | "BILL_DUE" | "ENQUIRY_THANKS";

export const TEMPLATES: Record<TemplateKey, { label: string; help: string; fields: string[]; body: string }> = {
  APPOINTMENT_REMINDER: {
    label: "Appointment reminder",
    help: "Sent the day before an appointment.",
    fields: ["name", "doctor", "date", "session", "token", "hospital", "phone"],
    body: "Dear {name}, this is a reminder of your appointment with {doctor} on {date} ({session}), token {token}, at {hospital}. To change it, call {phone}.",
  },
  FOLLOW_UP: {
    label: "Follow-up",
    help: "For review visits, lab reports and other follow-ups.",
    fields: ["name", "purpose", "hospital", "phone"],
    body: "Dear {name}, {hospital} here regarding your {purpose}. Please call us on {phone} or reply to this message. Thank you.",
  },
  BILL_DUE: {
    label: "Bill payment",
    help: "For bills with money still due.",
    fields: ["name", "amount", "bill", "hospital", "phone"],
    body: "Dear {name}, {amount} is due on bill {bill} at {hospital}. You can pay at the counter or call {phone}. Thank you.",
  },
  ENQUIRY_THANKS: {
    label: "Enquiry reply",
    help: "After someone asks about the hospital.",
    fields: ["name", "interest", "hospital", "phone"],
    body: "Dear {name}, thank you for contacting {hospital} about {interest}. We will be happy to help. Call {phone} to book a visit.",
  },
};
export const TEMPLATE_KEYS = Object.keys(TEMPLATES) as TemplateKey[];

/** Puts the values into a template; unknown fields are left as they are. */
export const fillTemplate = (body: string, values: Record<string, string>) =>
  body.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);

export const whatsappLink = (phone: string, text: string) => `https://wa.me/91${phone}?text=${encodeURIComponent(text)}`;
export const smsLink = (phone: string, text: string) => `sms:+91${phone}?body=${encodeURIComponent(text)}`;
export const callLink = (phone: string) => `tel:+91${phone}`;
