import type {
  AutoMessageStatus, ComplaintArea, ComplaintStatus, CrmActivityKind, EnquiryInterest, EnquirySource, EnquiryStatus, FollowUpPurpose, ReferrerKind,
} from "@/generated/prisma/enums";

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
  MISSED_VISIT: "Missed appointment",
  RECALL: "Invite back",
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

export type TemplateKey = "APPOINTMENT_REMINDER" | "FOLLOW_UP" | "BILL_DUE" | "ENQUIRY_THANKS" | "MISSED_VISIT" | "RECALL" | "FEEDBACK";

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
  MISSED_VISIT: {
    label: "Missed appointment",
    help: "For patients who did not come.",
    fields: ["name", "doctor", "date", "hospital", "phone"],
    body: "Dear {name}, we missed you at {hospital} on {date} for your appointment with {doctor}. Call {phone} to choose another day. We hope you are well.",
  },
  RECALL: {
    label: "Invite back",
    help: "For patients who have not visited for some months.",
    fields: ["name", "date", "hospital", "phone"],
    body: "Dear {name}, your last visit to {hospital} was on {date}. If you need a review or have any health concern, call {phone} to book. Tell us if you do not want these messages.",
  },
  FEEDBACK: {
    label: "Feedback request",
    help: "Sent after a visit, with the patient's private feedback link.",
    fields: ["name", "doctor", "link", "hospital", "phone"],
    body: "Dear {name}, thank you for visiting {hospital}. How was your visit with {doctor}? Please tell us here: {link} It takes one minute.",
  },
};
export const TEMPLATE_KEYS = Object.keys(TEMPLATES) as TemplateKey[];

/** Always added to campaign messages, so people know how to stop them. */
export const STOP_LINE = "Reply STOP if you do not want these messages.";

/* Complaints, feedback and referrals */

export const AREA_LABELS: Record<ComplaintArea, string> = {
  DOCTOR: "Doctor or treatment",
  STAFF: "Staff behaviour",
  WAITING: "Waiting time",
  BILLING: "Billing",
  CLEANLINESS: "Cleanliness",
  PHARMACY: "Pharmacy",
  LAB: "Lab",
  OTHER: "Other",
};
export const AREAS = Object.keys(AREA_LABELS) as ComplaintArea[];

export const COMPLAINT_LABELS: Record<ComplaintStatus, string> = { OPEN: "Open", IN_PROGRESS: "Being solved", RESOLVED: "Solved" };
export const COMPLAINT_STYLES: Record<ComplaintStatus, string> = {
  OPEN: "bg-danger-soft text-danger",
  IN_PROGRESS: "bg-wait-soft text-wait",
  RESOLVED: "bg-brand-soft text-brand-dark",
};
export const complaintNumber = (number: number) => `CP-${String(number).padStart(4, "0")}`;

export const REFERRER_LABELS: Record<ReferrerKind, string> = {
  DOCTOR: "Doctor", HOSPITAL: "Hospital or clinic", PATIENT: "Patient", STAFF: "Staff", CAMP: "Health camp", OTHER: "Other",
};
export const REFERRER_KINDS = Object.keys(REFERRER_LABELS) as ReferrerKind[];

export const RATING_LABELS: Record<number, string> = { 1: "Very bad", 2: "Bad", 3: "Okay", 4: "Good", 5: "Very good" };
/** A rating this low opens a complaint by itself. */
export const LOW_RATING = 2;
/** Feedback links stop working this long after they were made. */
export const FEEDBACK_DAYS = 60;

/** Offered while typing why someone is not interested, so the report can group them. */
export const LOST_REASONS = ["Went to another hospital", "Too expensive", "Too far", "Doctor not available", "Only asking for information", "Could not be reached", "No longer needed"];

export const AUTO_STATUS_LABELS: Record<AutoMessageStatus, string> = { SENDING: "Not confirmed", ACCEPTED: "Accepted by Wati", FAILED: "Failed" };

/** Records what the website and the automatic messages do. It can never sign in. */
export const CRM_USERNAME = "crm-auto";

/** Puts the values into a template; unknown fields are left as they are. */
export const fillTemplate = (body: string, values: Record<string, string>) =>
  body.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);

export const whatsappLink = (phone: string, text: string) => `https://wa.me/91${phone}?text=${encodeURIComponent(text)}`;
export const smsLink = (phone: string, text: string) => `sms:+91${phone}?body=${encodeURIComponent(text)}`;
export const callLink = (phone: string) => `tel:+91${phone}`;
