/**
 * ============================================================
 * PAYMENT + EMAIL CONFIG — EDIT THIS ONE FILE
 * ============================================================
 * Everything about how clients pay and how the "I've paid"
 * email is sent lives here.
 *
 * Payment: after the session, the client chooses the Birr or
 * the Dollar (USD) account below, transfers the session amount
 * to that Bank of Abyssinia account, then taps "I've paid" on
 * their appointment. The site emails the admin, who checks the
 * bank account and confirms the payment on the admin page.
 * Birr and FCY are DIFFERENT accounts with different numbers.
 * Only the Birr account has a QR code; never show the Birr QR
 * for the Dollar account.
 *
 * EmailJS: the email is sent from the client's browser through
 * EmailJS (free plan). CONFIGURED 2026-12-17: EmailJS account
 * created, Gmail service connected as
 * filimongselassie@gmail.com, payment-claim template created
 * and saved with:
 *   Subject:  Payment claimed: {{client_name}} — {{amount}}
 *   To email: {{to_email}} (PAYMENT_NOTIFICATION_EMAIL below)
 *   From Name: Menged
 *   Body variables: {{client_name}} {{amount}} {{account}}
 *     {{therapist_name}} {{session_datetime}} {{session_type}}
 *   {{account}} is the account the client says they paid
 *   into, e.g. "Birr account (Bank of Abyssinia
 *   278019292)" — check that account in the bank.
 * The three EMAILJS values below are public-by-design
 * identifiers (they ship in the browser bundle). Never put
 * the EmailJS private key anywhere in this app.
 * STILL TO DO in the EmailJS dashboard: add the client's
 * email as Cc on the template once her address is known, so
 * she receives a copy of each payment-claim email. Also run
 * the dashboard template test ("Test It") to prove sending
 * works before relying on it.
 */

// --- Bank accounts shown to clients (Bank of Abyssinia) ---
export type PaymentAccountChoice = 'BIRR' | 'USD';

export interface PaymentAccount {
  /** Label on the choice button, e.g. "Birr" / "Dollar (USD)". */
  label: string;
  bank: string;
  accountName: string;
  accountNumber: string;
  /** QR image in public/, or null when the account has none. */
  qrImage: string | null;
}

export const PAYMENT_ACCOUNTS: Record<
  PaymentAccountChoice,
  PaymentAccount
> = {
  BIRR: {
    label: 'Birr',
    bank: 'Bank of Abyssinia',
    accountName: 'FILIMON GEBRESELASSIE HAGOS',
    accountNumber: '278019292',
    // QR cropped from the bank's account card photo. Clients
    // can scan it with their banking app. Birr account only.
    qrImage: '/abyssinia-qr.png',
  },
  USD: {
    label: 'Dollar (USD)',
    bank: 'Bank of Abyssinia',
    accountName: 'FILIMON GEBRESELASSIE HAGOS',
    accountNumber: '278019985',
    // No QR provided for the FCY account — do not reuse the
    // Birr QR here.
    qrImage: null,
  },
};

// Which account is selected first, from the session price
// currency: ETB -> Birr, USD -> Dollar, anything else -> Birr.
// The client can always switch.
export function defaultPaymentChoice(
  price?: { amount: number; currency: string } | null
): PaymentAccountChoice {
  return price?.currency === 'USD' ? 'USD' : 'BIRR';
}

// --- Face-to-face sessions ---
// Shown to the client on a confirmed face-to-face appointment
// so they can call to arrange where to meet. No address is
// shown anywhere yet.
export const FACE_TO_FACE_PHONE = '+251 91 212 6610';

// --- EmailJS (configured 2026-12-17; public identifiers) ---
export const EMAILJS_PUBLIC_KEY = 's1Qyya_yG_n-zUrQS';
export const EMAILJS_SERVICE_ID = 'service_m1rau9t';
export const EMAILJS_TEMPLATE_ID = 'template_spoq12k';
// Where the "I've paid" notification email goes (the admin).
export const PAYMENT_NOTIFICATION_EMAIL = 'filimongselassie@gmail.com';

// --- Booking notifications (V28) ---
// Second/final free EmailJS template: ONE generic template for
// booking request / confirmed / cancelled emails. Create it in
// the EmailJS dashboard following NOTIFICATIONS-SETUP.md, then
// paste its template ID here. While this is still the
// placeholder, notifications silently skip and never block
// booking, confirming, or cancelling.
export const NOTIFY_TEMPLATE_ID = 'template_jdwzyxx';

export function isNotifyConfigured(): boolean {
  return [
    EMAILJS_PUBLIC_KEY,
    EMAILJS_SERVICE_ID,
    NOTIFY_TEMPLATE_ID,
  ].every((v) => v && !v.startsWith('REPLACE_WITH_'));
}

export function isEmailJsConfigured(): boolean {
  return [
    EMAILJS_PUBLIC_KEY,
    EMAILJS_SERVICE_ID,
    EMAILJS_TEMPLATE_ID,
    PAYMENT_NOTIFICATION_EMAIL,
  ].every((v) => v && !v.startsWith('REPLACE_WITH_'));
}
