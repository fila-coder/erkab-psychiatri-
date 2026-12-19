export type UserRole = 'PATIENT' | 'PSYCHIATRIST' | 'ADMIN';

export interface AppUser {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  timezone: string;
  status: 'active' | 'disabled';
  createdAt: string;
  updatedAt: string;
}

export interface PatientProfile {
  uid: string;
  jurisdiction: string;
  intake?: {
    reasons: string[];
    languages: string[];
    completedAt: string;
  };
  updatedAt: string;
}

export interface TrustPassport {
  identity: { status: string };
  licence: { status: string };
  qualification: { status: string };
  interview: { status: string };
  overall: string;
  verificationDate?: string;
}

export interface PsychiatristProfile {
  uid: string;
  professionalName: string;
  bio: string;
  specialties: string[];
  languages: string[];
  jurisdictions: string[];
  sessionDurationMin: number;
  price: { amount: number; currency: string };
  trustPassport: TrustPassport;
  cancellationPolicy: string;
  status: 'DRAFT' | 'PENDING' | 'ACTIVE' | 'REJECTED';
  driveEvidenceUrl?: string;
  applicationNotes?: string;
  updatedAt: string;
}

export interface AvailabilitySlot {
  id: string;
  providerId: string;
  // Therapist contact snapshotted when the slot is published, so a
  // booking client can email the therapist a "new request"
  // notification. Slots are readable only by signed-in users;
  // the therapist's users doc stays own/admin-only. Older slots
  // have no email and their bookings send no therapist alert.
  providerEmail?: string;
  providerName?: string;
  startAt: string;
  endAt: string;
  status: 'open' | 'booked';
  appointmentId?: string | null;
  updatedAt: string;
}

export interface Appointment {
  id: string;
  patientId: string;
  providerId: string;
  startAt: string;
  endAt: string;
  timezone: string;
  status: 'REQUESTED' | 'CONFIRMED' | 'CANCELLED';
  availabilitySlotId: string;
  // How the session happens, chosen by the client when requesting
  // the slot. Older appointments have no sessionType and are video.
  sessionType?: SessionType;
  priceSnapshot?: { amount: number; currency: string } | null;
  // Who booked, snapshotted at booking time so the therapist can
  // see the client's name and intake context without any rules
  // widening (users/patients docs stay own/admin-only). Only
  // fields already in the intake form are copied: jurisdiction,
  // reasons, preferred languages, and when the intake was
  // completed. Older appointments have no snapshot and the
  // therapist portal shows a graceful fallback for them.
  clientName?: string;
  // Contact emails snapshotted at booking for notifications
  // (request/confirmed/cancelled). clientEmail is the client's
  // verified account email; therapistEmail comes from the slot
  // (see AvailabilitySlot), therapistName from the public
  // profile. Older appointments have none and send no email.
  clientEmail?: string;
  therapistEmail?: string;
  therapistName?: string;
  intakeSnapshot?: {
    jurisdiction: string;
    reasons: string[];
    languages: string[];
    completedAt: string;
  } | null;
  // Payment is after the session, by bank transfer. The client taps
  // "I've paid" to claim payment (paymentClaimed); an admin then
  // checks the bank and confirms. 'No payment' until an admin
  // confirms. Older appointments have no payment fields and read
  // as unpaid. New confirmations record 'BANK_TRANSFER' (or
  // 'EXTERNAL' for payment outside the platform); 'CHAPA' is
  // legacy and only appears on old records — never a default.
  paymentStatus?: 'UNPAID' | 'PAID';
  paymentMethod?: 'BANK_TRANSFER' | 'EXTERNAL' | 'CHAPA';
  paymentClaimed?: boolean;
  paymentClaimedAt?: string;
  paymentConfirmedAt?: string;
  paymentConfirmedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export type SessionType = 'VIDEO' | 'FACE_TO_FACE';

// Visible label for a session type. Missing sessionType (older
// records) is a video session.
export function sessionTypeLabel(a: {
  sessionType?: SessionType;
}): 'Video' | 'Face to face' {
  return a.sessionType === 'FACE_TO_FACE' ? 'Face to face' : 'Video';
}

export interface SupportTicket {
  id: string;
  userId: string;
  name: string;
  email: string;
  message: string;
  createdAt: string;
}

// What the client sees as the session price: a zero amount is a
// free session, never a missing price. A missing price is said
// plainly instead of guessed.
export function formatPrice(
  price?: { amount: number; currency: string } | null
): string {
  if (!price) return 'Price not set';
  if (price.amount === 0) return 'Free';
  return `${price.currency} ${price.amount}`;
}

export const REASONS = [
  'Anxiety',
  'Depression',
  'Stress',
  'Sleep problems',
  'Relationship issues',
  'Grief or loss',
  'Trauma',
  'Other',
];

export const LANGUAGES = ['English', 'Amharic', 'Arabic', 'French'];
export const JURISDICTIONS = ['ET', 'KE', 'UG', 'AE', 'GB', 'US'];
