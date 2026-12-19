/**
 * Booking notification emails through EmailJS (V28).
 *
 * One generic template ("Menged notifications", the second/final
 * free template) carries every event: new request -> therapist,
 * confirmed -> client, cancelled -> the other side. Template
 * variables: {{to_email}} {{subject}} {{heading}} {{message}}
 * {{details}} {{action_label}} {{action_url}}. Setup steps for
 * the dashboard are in NOTIFICATIONS-SETUP.md.
 *
 * Privacy: emails carry names, date/time, session type and a
 * portal link only — never intake answers, payment account
 * numbers, or the video-call link (that stays in the portal).
 *
 * Best-effort by design: while NOTIFY_TEMPLATE_ID is still the
 * placeholder this silently skips, and any send failure is
 * swallowed. A notification must never block or undo a booking,
 * confirmation, or cancellation — callers fire it after the
 * appointment write succeeds, once per action, never on render.
 */
import {
  EMAILJS_PUBLIC_KEY,
  EMAILJS_SERVICE_ID,
  NOTIFY_TEMPLATE_ID,
  isNotifyConfigured,
} from './paymentConfig';
import type { Appointment } from './types';
import { sessionTypeLabel } from './types';

export interface NotificationEmail {
  to: string;
  subject: string;
  heading: string;
  message: string;
  details: string;
  actionLabel: string;
  actionUrl: string;
}

export async function sendNotification(
  email: NotificationEmail
): Promise<{ sent: boolean }> {
  if (!isNotifyConfigured() || !email.to) {
    return { sent: false };
  }
  try {
    const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: EMAILJS_SERVICE_ID,
        template_id: NOTIFY_TEMPLATE_ID,
        user_id: EMAILJS_PUBLIC_KEY,
        template_params: {
          to_email: email.to,
          subject: email.subject,
          heading: email.heading,
          message: email.message,
          details: email.details,
          action_label: email.actionLabel,
          action_url: email.actionUrl,
        },
      }),
    });
    return { sent: res.ok };
  } catch {
    return { sent: false };
  }
}

function portalUrl(path: '/patient' | '/provider'): string {
  return `${window.location.origin}${path}`;
}

function detailsFor(
  appt: Pick<Appointment, 'startAt' | 'sessionType'>,
  clientName: string,
  therapistName: string
): string {
  const when = new Date(appt.startAt).toLocaleString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  return [
    `Client: ${clientName}`,
    `Therapist: ${therapistName}`,
    `When: ${when}`,
    `Session: ${sessionTypeLabel(appt)}`,
  ].join('\n');
}

/** New booking request -> therapist. Fired by the client after
 * both booking writes succeed. */
export function notifyBookingRequest(appt: {
  startAt: string;
  sessionType?: Appointment['sessionType'];
  clientName: string;
  therapistName: string;
  therapistEmail?: string;
}): void {
  if (!appt.therapistEmail) return;
  void sendNotification({
    to: appt.therapistEmail,
    subject: `New session request from ${appt.clientName} — Menged`,
    heading: 'You have a new session request',
    message:
      `Selam ${appt.therapistName}, ${appt.clientName} has requested a ` +
      `session with you on Menged. Please open your therapist portal ` +
      `to confirm or cancel the request.`,
    details: detailsFor(appt, appt.clientName, appt.therapistName),
    actionLabel: 'Open therapist portal',
    actionUrl: portalUrl('/provider'),
  });
}

/** Confirmed -> client. Fired by the therapist after confirming. */
export function notifyConfirmed(appt: Appointment): void {
  if (!appt.clientEmail) return;
  const therapistName = appt.therapistName || 'your therapist';
  const clientName = appt.clientName || 'there';
  void sendNotification({
    to: appt.clientEmail,
    subject: 'Your Menged session is confirmed',
    heading: 'Your session is confirmed',
    message:
      `Selam ${clientName}, good news — ${therapistName} has confirmed ` +
      `your session. Open your account before the session time for ` +
      `the joining details. Payment is after the session.`,
    details: detailsFor(appt, clientName, therapistName),
    actionLabel: 'Open my account',
    actionUrl: portalUrl('/patient'),
  });
}

/** Cancelled -> the other side. Fired by whoever cancelled. */
export function notifyCancelled(
  appt: Appointment,
  cancelledBy: 'client' | 'therapist'
): void {
  const therapistName = appt.therapistName || 'your therapist';
  const clientName = appt.clientName || 'your client';
  if (cancelledBy === 'client') {
    if (!appt.therapistEmail) return;
    void sendNotification({
      to: appt.therapistEmail,
      subject: `Session cancelled by ${clientName} — Menged`,
      heading: 'A session was cancelled',
      message:
        `Selam ${therapistName}, ${clientName} has cancelled this ` +
        `session. The time slot is open again for other clients.`,
      details: detailsFor(appt, clientName, therapistName),
      actionLabel: 'Open therapist portal',
      actionUrl: portalUrl('/provider'),
    });
  } else {
    if (!appt.clientEmail) return;
    void sendNotification({
      to: appt.clientEmail,
      subject: 'Your Menged session was cancelled',
      heading: 'Your session was cancelled',
      message:
        `Selam ${clientName}, we are sorry — ${therapistName} had to ` +
        `cancel this session. You can request another open time from ` +
        `your account whenever you are ready.`,
      details: detailsFor(appt, clientName, therapistName),
      actionLabel: 'Book another time',
      actionUrl: portalUrl('/patient'),
    });
  }
}
