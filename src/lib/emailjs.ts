/**
 * "I've paid" notification email through EmailJS.
 *
 * Subject line: "Payment claimed: {client name} — {amount}"
 * (amount from the appointment price snapshot, with currency,
 * "Free" if zero). The chosen account (Birr/Dollar), therapist,
 * session date/time and session type go in the body.
 *
 * Sent from the client's browser (EmailJS is made for this; the
 * public key is meant to be in the website code). The email only
 * tells the admin to check the bank — the admin's confirmation
 * on the admin page is what marks a session paid, so a fake
 * email can never mark anything paid.
 *
 * Config lives in paymentConfig.ts. While the config is still
 * placeholder values this returns { sent: false } without
 * calling EmailJS, and the caller must not tell the client an
 * email was sent.
 */
import {
  EMAILJS_PUBLIC_KEY,
  EMAILJS_SERVICE_ID,
  EMAILJS_TEMPLATE_ID,
  PAYMENT_NOTIFICATION_EMAIL,
  isEmailJsConfigured,
} from './paymentConfig';

export interface PaymentClaimEmailVars {
  clientName: string;
  therapistName: string;
  sessionDateTime: string;
  amount: string;
  /** Account the client says they paid into, e.g.
   * "Birr account (Bank of Abyssinia 278019292)". */
  account: string;
  sessionType: string;
}

export async function sendPaymentClaimEmail(
  vars: PaymentClaimEmailVars
): Promise<{ sent: boolean }> {
  if (!isEmailJsConfigured()) {
    return { sent: false };
  }
  try {
    const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: EMAILJS_SERVICE_ID,
        template_id: EMAILJS_TEMPLATE_ID,
        user_id: EMAILJS_PUBLIC_KEY,
        template_params: {
          to_email: PAYMENT_NOTIFICATION_EMAIL,
          // Client name + amount up front, in the subject line.
          // The template Subject should be:
          //   Payment claimed: {{client_name}} — {{amount}}
          // ({{subject}} carries the same text for templates
          // that use it.)
          subject: `Payment claimed: ${vars.clientName} — ${vars.amount}`,
          client_name: vars.clientName,
          amount: vars.amount,
          account: vars.account,
          therapist_name: vars.therapistName,
          session_datetime: vars.sessionDateTime,
          session_type: vars.sessionType,
        },
      }),
    });
    return { sent: res.ok };
  } catch {
    // Network failure etc. — the claim itself is already saved;
    // the admin still sees "awaiting confirmation" on /admin.
    return { sent: false };
  }
}
