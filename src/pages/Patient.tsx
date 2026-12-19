import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import {
  appointmentsRepo,
  auditRepo,
  availabilityRepo,
  jitsiUrl,
  patientsRepo,
  therapistsRepo,
} from '../repositories';
import type {
  Appointment,
  AvailabilitySlot,
  PatientProfile,
  PsychiatristProfile,
  SessionType,
} from '../lib/types';
import {
  JURISDICTIONS,
  LANGUAGES,
  REASONS,
  formatPrice,
  sessionTypeLabel,
} from '../lib/types';
import {
  FACE_TO_FACE_PHONE,
  PAYMENT_ACCOUNTS,
  defaultPaymentChoice,
} from '../lib/paymentConfig';
import type { PaymentAccountChoice } from '../lib/paymentConfig';
import { sendPaymentClaimEmail } from '../lib/emailjs';
import { notifyBookingRequest, notifyCancelled } from '../lib/notifications';
import { Button } from '../components/Button';

function initials(name: string): string {
  return name
    .split(' ')
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

function statusPill(status: string): string {
  if (status === 'CONFIRMED') return 'pill pill-green';
  if (status === 'CANCELLED') return 'pill pill-red';
  return 'pill pill-amber';
}

export function PatientPage() {
  const { user, resendVerification, refreshEmailVerified } = useAuth();
  const [profile, setProfile] = useState<PatientProfile | null>(null);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [providers, setProviders] = useState<Record<string, PsychiatristProfile>>({});
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [booking, setBooking] = useState<string | null>(null);
  // Video or face to face, chosen per slot when requesting it.
  const [slotType, setSlotType] = useState<Record<string, SessionType>>({});
  const [copiedFor, setCopiedFor] = useState<string | null>(null);
  // Birr or Dollar account, chosen per appointment in the
  // payment section. Default follows the price currency.
  const [payChoice, setPayChoice] = useState<
    Record<string, PaymentAccountChoice>
  >({});
  const [claimBusy, setClaimBusy] = useState<string | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyNote, setVerifyNote] = useState('');
  const [claimNote, setClaimNote] = useState<Record<string, string>>({});

  const [jurisdiction, setJurisdiction] = useState('ET');
  const [reasons, setReasons] = useState<string[]>([]);
  const [languages, setLanguages] = useState<string[]>(['English']);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState('');

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      // Load each part separately: one failing list (e.g. appointments)
      // must never hide the intake profile again.
      const [pResult, apptsResult, activeResult] = await Promise.allSettled([
        patientsRepo.get(user.uid),
        appointmentsRepo.listByPatient(user.uid),
        therapistsRepo.listActive(),
      ]);
      if (pResult.status === 'rejected') throw pResult.reason;
      if (activeResult.status === 'rejected') throw activeResult.reason;
      const p = pResult.value;
      const active = activeResult.value;
      setProfile(p);
      if (apptsResult.status === 'fulfilled') {
        setAppointments(apptsResult.value);
      } else {
        setAppointments([]);
        setError(
          apptsResult.reason instanceof Error
            ? apptsResult.reason.message
            : 'Could not load your appointments.'
        );
      }
      const byId: Record<string, PsychiatristProfile> = {};
      for (const pr of active) byId[pr.uid] = pr;
      setProviders(byId);
      if (p?.jurisdiction) setJurisdiction(p.jurisdiction);
      if (p?.intake) {
        setReasons(p.intake.reasons || []);
        setLanguages(p.intake.languages || ['English']);
      }
      // Open slots of approved therapists, for booking.
      const allSlots: AvailabilitySlot[] = [];
      for (const pr of active) {
        const open = await availabilityRepo.listOpenByProvider(pr.uid);
        allSlots.push(...open);
      }
      allSlots.sort((a, b) => a.startAt.localeCompare(b.startAt));
      setSlots(allSlots.slice(0, 20));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your account.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  function toggle(list: string[], value: string, set: (v: string[]) => void) {
    set(list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
  }

  async function saveIntake() {
    if (!user) return;
    setSaving(true);
    setSaved(false);
    setSaveError('');
    try {
      await patientsRepo.upsert({
        uid: user.uid,
        jurisdiction,
        intake: {
          reasons,
          languages,
          completedAt: new Date().toISOString(),
        },
        updatedAt: new Date().toISOString(),
      });
      setSaved(true);
      await load();
    } catch (err) {
      // Never fake "saved": show the real error and offer a retry.
      setSaveError(err instanceof Error ? err.message : 'Could not save intake.');
    } finally {
      setSaving(false);
    }
  }

  async function book(slot: AvailabilitySlot) {
    if (!user) return;
    // New bookings need a verified email, so confirmations and
    // password resets reach a real inbox. Browsing, intake, and
    // existing appointments are never blocked.
    if (!user.emailVerified) {
      setError(
        'Please verify your email before booking. We sent a verification link to ' +
          user.email +
          ' — check your inbox (and spam folder), then use the banner above.'
      );
      return;
    }
    // Never request the same slot twice: a live request or booking for
    // this slot already exists.
    if (
      appointments.some(
        (a) =>
          a.availabilitySlotId === slot.id &&
          (a.status === 'REQUESTED' || a.status === 'CONFIRMED')
      )
    ) {
      setError('You already have a request for this slot.');
      return;
    }
    setBooking(slot.id);
    setError('');
    let appointmentId: string | null = null;
    try {
      const provider = providers[slot.providerId];
      appointmentId = await appointmentsRepo.create({
        patientId: user.uid,
        providerId: slot.providerId,
        startAt: slot.startAt,
        endAt: slot.endAt,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        status: 'REQUESTED',
        availabilitySlotId: slot.id,
        sessionType: slotType[slot.id] ?? 'VIDEO',
        priceSnapshot: provider?.price || null,
        // Snapshot who booked + intake context for the therapist
        // (see types.ts). Only intake-form fields are copied.
        clientName: user.displayName,
        // Contact snapshot for notifications (see types.ts).
        clientEmail: user.email,
        therapistEmail: slot.providerEmail,
        therapistName: provider?.professionalName || slot.providerName,
        intakeSnapshot: profile?.intake
          ? {
              jurisdiction: profile.jurisdiction,
              reasons: profile.intake.reasons || [],
              languages: profile.intake.languages || [],
              completedAt: profile.intake.completedAt,
            }
          : null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      await availabilityRepo.setStatus(slot.id, 'booked', appointmentId);
      // Best-effort alert to the therapist, once, only after both
      // booking writes succeeded. Never blocks the booking.
      notifyBookingRequest({
        startAt: slot.startAt,
        sessionType: slotType[slot.id] ?? 'VIDEO',
        clientName: user.displayName,
        therapistName:
          provider?.professionalName || slot.providerName || 'there',
        therapistEmail: slot.providerEmail,
      });
      await load();
    } catch (err) {
      // Booking is two writes: if marking the slot failed, undo the
      // appointment we just created so no dangling request is left
      // behind. Cancelling is allowed for the patient who owns it.
      if (appointmentId) {
        try {
          await appointmentsRepo.updateStatus(appointmentId, 'CANCELLED');
        } catch {
          // Best effort only — the original booking error is what
          // the user needs to see.
        }
      }
      setError(err instanceof Error ? err.message : 'Could not book this slot.');
    } finally {
      setBooking(null);
    }
  }

  async function cancel(appt: Appointment) {
    // Cancelling frees the slot immediately, with no approval
    // step (settled design). A confirmed session asks first so
    // it is never cancelled by one accidental tap.
    if (
      appt.status === 'CONFIRMED' &&
      !window.confirm(
        'Cancel this confirmed session? The time slot will become open again straight away.'
      )
    ) {
      return;
    }
    setError('');
    try {
      await appointmentsRepo.updateStatus(appt.id, 'CANCELLED');
      if (appt.availabilitySlotId) {
        // Release the slot only if it still belongs to this
        // appointment — `release` no-ops when the slot has since been
        // booked by another appointment.
        await availabilityRepo.release(appt.availabilitySlotId, appt.id);
      }
      // Best-effort alert to the therapist, once per cancel.
      notifyCancelled(
        { ...appt, clientName: appt.clientName || user?.displayName },
        'client'
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel the appointment.');
    }
  }

  async function copyAccountNumber(apptId: string, number: string) {
    try {
      await navigator.clipboard.writeText(number);
    } catch {
      // Clipboard API can be unavailable (older browser, no secure
      // context) — fall back to selecting a temporary field.
      const ta = document.createElement('textarea');
      ta.value = number;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {
        /* the number stays visible to copy by hand */
      }
      document.body.removeChild(ta);
    }
    setCopiedFor(apptId);
    window.setTimeout(() => setCopiedFor(null), 2500);
  }

  // "I've paid": save the claim first, then try to email the admin.
  // The claim is what the admin sees on /admin either way; the page
  // only says an email was sent when EmailJS actually accepted it.
  async function claimPaid(a: Appointment) {
    if (!user) return;
    setClaimBusy(a.id);
    setError('');
    try {
      await appointmentsRepo.claimPayment(a.id);
      try {
        await auditRepo.append({
          actorId: user.uid,
          action: 'payment.CLAIMED',
          targetType: 'appointment',
          targetId: a.id,
          reason: 'Client tapped "I\'ve paid" after bank transfer',
        });
      } catch {
        // Best effort: audit-log creation is admin-only until the
        // scoped rules addition is published. Never block the claim.
      }
      const chosen =
        PAYMENT_ACCOUNTS[
          payChoice[a.id] ?? defaultPaymentChoice(a.priceSnapshot)
        ];
      const { sent } = await sendPaymentClaimEmail({
        clientName: user.displayName,
        therapistName:
          providers[a.providerId]?.professionalName || 'Therapist',
        sessionDateTime: new Date(a.startAt).toLocaleString(),
        amount: formatPrice(a.priceSnapshot),
        account: `${chosen.label} account (${chosen.bank} ${chosen.accountNumber})`,
        sessionType: sessionTypeLabel(a),
      });
      setClaimNote((n) => ({
        ...n,
        [a.id]: sent
          ? 'Thank you — we have emailed the admin to check the bank and confirm your payment.'
          : 'Thank you — your payment claim is saved. The admin will check the bank and confirm your payment.',
      }));
      await load();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not save your payment claim. Please try again.'
      );
    } finally {
      setClaimBusy(null);
    }
  }

  if (!user) return null;

  return (
    <main className="page container">
      <div className="portal-head">
        <span className="avatar avatar-lg" aria-hidden="true">
          {initials(user.displayName)}
        </span>
        <div>
          <p className="eyebrow">Client portal</p>
          <h1>Welcome, {user.displayName}</h1>
          <p className="muted">{user.email}</p>
        </div>
      </div>

      {!user.emailVerified && (
        <div className="verify-banner" role="status">
          <p>
            <strong>Please verify your email.</strong> We sent a
            verification link to {user.email}. You can browse and
            complete your intake now; booking a session needs a
            verified email.
          </p>
          <div className="row">
            <Button
              size="sm"
              variant="soft"
              disabled={verifyBusy}
              onClick={() => {
                setVerifyBusy(true);
                setVerifyNote('');
                void resendVerification()
                  .then(() =>
                    setVerifyNote(
                      'Verification email sent again — check your inbox and spam folder.'
                    )
                  )
                  .catch((err: unknown) =>
                    setVerifyNote(
                      err instanceof Error
                        ? err.message
                        : 'Could not send the verification email.'
                    )
                  )
                  .finally(() => setVerifyBusy(false));
              }}
            >
              {verifyBusy ? 'Sending…' : 'Resend verification email'}
            </Button>
            <Button
              size="sm"
              variant="soft"
              disabled={verifyBusy}
              onClick={() => {
                setVerifyBusy(true);
                setVerifyNote('');
                void refreshEmailVerified()
                  .then((ok) =>
                    setVerifyNote(
                      ok
                        ? 'Email verified — thank you. You can book now.'
                        : 'Not verified yet. Open the link in the email, then try again.'
                    )
                  )
                  .catch(() =>
                    setVerifyNote('Could not check verification. Please try again.')
                  )
                  .finally(() => setVerifyBusy(false));
              }}
            >
              I have verified — check again
            </Button>
          </div>
          {verifyNote && <p className="muted">{verifyNote}</p>}
        </div>
      )}

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <p>Loading…</p>
      ) : (
        <>
          <div className="card">
            <h2>Overview</h2>
            <div className="stat-grid">
              <div className="stat">
                <div className="stat-label">Intake</div>
                <div className="stat-value">
                  {profile?.intake ? 'Complete' : 'Not complete yet'}
                </div>
              </div>
              <div className="stat">
                <div className="stat-label">Jurisdiction</div>
                <div className="stat-value">
                  {profile?.jurisdiction || 'Not set'}
                </div>
              </div>
              <div className="stat">
                <div className="stat-label">Upcoming appointments</div>
                <div className="stat-value">
                  {appointments.filter((a) => a.status !== 'CANCELLED').length}
                </div>
              </div>
            </div>
            {!profile?.intake && (
              <p className="muted">
                Please complete your confidential intake below.
              </p>
            )}
            <Link to="/find" className="btn btn-primary">
              Find a therapist
            </Link>
          </div>

          <div className="card">
            <h2>Your confidential intake</h2>
            <div className="form">
              <label>
                Where are you based?
                <select
                  value={jurisdiction}
                  onChange={(e) => setJurisdiction(e.target.value)}
                >
                  {JURISDICTIONS.map((j) => (
                    <option key={j} value={j}>
                      {j}
                    </option>
                  ))}
                </select>
              </label>
              <fieldset className="check-grid">
                <legend>What would you like help with?</legend>
                {REASONS.map((r) => (
                  <label key={r} className="check-row">
                    <input
                      type="checkbox"
                      checked={reasons.includes(r)}
                      onChange={() => toggle(reasons, r, setReasons)}
                    />
                    {r}
                  </label>
                ))}
              </fieldset>
              <fieldset className="check-grid">
                <legend>Preferred languages</legend>
                {LANGUAGES.map((l) => (
                  <label key={l} className="check-row">
                    <input
                      type="checkbox"
                      checked={languages.includes(l)}
                      onChange={() => toggle(languages, l, setLanguages)}
                    />
                    {l}
                  </label>
                ))}
              </fieldset>
              <Button onClick={() => void saveIntake()} disabled={saving}>
                {saving ? 'Saving…' : 'Save intake'}
              </Button>
              {saveError && (
                <p className="error" role="alert">
                  {saveError}{' '}
                  <button
                    type="button"
                    className="link-button"
                    style={{ color: 'inherit', textDecoration: 'underline' }}
                    onClick={() => void saveIntake()}
                  >
                    Try saving again
                  </button>
                </p>
              )}
              {saved && !saveError && <p className="success">Saved.</p>}
            </div>
          </div>

          <div className="card">
            <h2>Book an open slot</h2>
            {!user.emailVerified && (
              <p className="muted">
                Verify your email first (banner above) — then you can
                request a slot here.
              </p>
            )}
            {slots.length === 0 ? (
              <p>No open slots right now. Approved therapists publish their availability here.</p>
            ) : (
              slots.map((s) => (
                <div key={s.id} className="slot-row">
                  <span>
                    <strong>{providers[s.providerId]?.professionalName || 'Therapist'}</strong>{' '}
                    — {new Date(s.startAt).toLocaleString()} to{' '}
                    {new Date(s.endAt).toLocaleTimeString()}
                  </span>
                  <span className="therapist-price">
                    {formatPrice(providers[s.providerId]?.price)}
                  </span>
                  <div
                    className="session-type-choice"
                    role="radiogroup"
                    aria-label="How would you like to meet?"
                  >
                    <span className="session-type-label">Meet:</span>
                    <label
                      className={
                        (slotType[s.id] ?? 'VIDEO') === 'VIDEO'
                          ? 'type-option type-option-on'
                          : 'type-option'
                      }
                    >
                      <input
                        type="radio"
                        name={`session-type-${s.id}`}
                        checked={(slotType[s.id] ?? 'VIDEO') === 'VIDEO'}
                        onChange={() =>
                          setSlotType((t) => ({ ...t, [s.id]: 'VIDEO' }))
                        }
                      />
                      Video
                    </label>
                    <label
                      className={
                        slotType[s.id] === 'FACE_TO_FACE'
                          ? 'type-option type-option-on'
                          : 'type-option'
                      }
                    >
                      <input
                        type="radio"
                        name={`session-type-${s.id}`}
                        checked={slotType[s.id] === 'FACE_TO_FACE'}
                        onChange={() =>
                          setSlotType((t) => ({
                            ...t,
                            [s.id]: 'FACE_TO_FACE',
                          }))
                        }
                      />
                      Face to face
                    </label>
                  </div>
                  <Button
                    size="sm"
                    disabled={booking === s.id}
                    onClick={() => void book(s)}
                  >
                    {booking === s.id ? 'Booking…' : 'Request appointment'}
                  </Button>
                </div>
              ))
            )}
          </div>

          <div className="card">
            <h2>Your appointments</h2>
            {appointments.length === 0 ? (
              <p>No appointments yet.</p>
            ) : (
              appointments.map((a) => (
                <div key={a.id} className="card appt-card">
                  <p>
                    <strong>{providers[a.providerId]?.professionalName || 'Therapist'}</strong>
                    <br />
                    {new Date(a.startAt).toLocaleString()}{' '}
                    <span className={statusPill(a.status)}>{a.status}</span>{' '}
                    <span className="pill pill-teal">{sessionTypeLabel(a)}</span>
                    <br />
                    <span className="muted">Price: {formatPrice(a.priceSnapshot)}</span>
                  </p>
                  {a.status === 'CONFIRMED' &&
                    a.sessionType !== 'FACE_TO_FACE' && (
                      <p>
                        <a
                          href={jitsiUrl(a.id)}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-primary"
                        >
                          Join video call
                        </a>
                      </p>
                    )}
                  {a.status === 'CONFIRMED' &&
                    a.sessionType === 'FACE_TO_FACE' && (
                      <p className="face-to-face-note">
                        Face to face session. Call to arrange where to
                        meet:{' '}
                        <a
                          href={`tel:${FACE_TO_FACE_PHONE.replace(/\s/g, '')}`}
                        >
                          {FACE_TO_FACE_PHONE}
                        </a>
                      </p>
                    )}
                  {a.status === 'REQUESTED' && (
                    <Button size="sm" variant="danger" onClick={() => void cancel(a)}>
                      Cancel request
                    </Button>
                  )}
                  {a.status === 'CONFIRMED' && (
                    <p>
                      <Button size="sm" variant="danger" onClick={() => void cancel(a)}>
                        Cancel appointment
                      </Button>
                    </p>
                  )}
                  {a.status === 'CONFIRMED' &&
                    !(a.priceSnapshot && a.priceSnapshot.amount === 0) && (
                      <div className="payment-box">
                        <h3>Payment</h3>
                        <p>
                          Please pay{' '}
                          <strong>{formatPrice(a.priceSnapshot)}</strong>{' '}
                          after your session, by bank transfer. Choose
                          the account:
                        </p>
                        {(() => {
                          const choice =
                            payChoice[a.id] ??
                            defaultPaymentChoice(a.priceSnapshot);
                          const acct = PAYMENT_ACCOUNTS[choice];
                          return (
                            <>
                              <div
                                className="session-type-choice payment-choice"
                                role="radiogroup"
                                aria-label="Which account will you pay into?"
                              >
                                {(
                                  Object.keys(
                                    PAYMENT_ACCOUNTS
                                  ) as PaymentAccountChoice[]
                                ).map((key) => (
                                  <label
                                    key={key}
                                    className={
                                      choice === key
                                        ? 'type-option type-option-on'
                                        : 'type-option'
                                    }
                                  >
                                    <input
                                      type="radio"
                                      name={`pay-account-${a.id}`}
                                      checked={choice === key}
                                      onChange={() =>
                                        setPayChoice((c) => ({
                                          ...c,
                                          [a.id]: key,
                                        }))
                                      }
                                    />
                                    {PAYMENT_ACCOUNTS[key].label}
                                  </label>
                                ))}
                              </div>
                              <dl className="detail-list payment-details">
                                <dt>Bank</dt>
                                <dd>{acct.bank}</dd>
                                <dt>Account name</dt>
                                <dd>{acct.accountName}</dd>
                                <dt>Account number</dt>
                                <dd className="account-number-row">
                                  <span className="account-number">
                                    {acct.accountNumber}
                                  </span>
                                  <Button
                                    size="sm"
                                    variant="soft"
                                    onClick={() =>
                                      void copyAccountNumber(
                                        a.id,
                                        acct.accountNumber
                                      )
                                    }
                                  >
                                    {copiedFor === a.id
                                      ? 'Copied ✓'
                                      : 'Copy'}
                                  </Button>
                                </dd>
                              </dl>
                              {acct.qrImage && (
                                <>
                                  <img
                                    className="payment-qr"
                                    src={acct.qrImage}
                                    alt="Bank of Abyssinia payment QR code"
                                    width={180}
                                    height={180}
                                  />
                                  <p className="muted">
                                    Or scan this QR code with your
                                    banking app to pay.
                                  </p>
                                </>
                              )}
                            </>
                          );
                        })()}
                        {a.paymentStatus === 'PAID' ? (
                          <p>
                            <span className="pill pill-green">
                              Paid — thank you
                            </span>
                          </p>
                        ) : a.paymentClaimed ? (
                          <p>
                            <span className="pill pill-amber">
                              Payment claimed — awaiting confirmation
                            </span>
                            {a.paymentClaimedAt && (
                              <span className="muted">
                                {' '}
                                You told us on{' '}
                                {new Date(
                                  a.paymentClaimedAt
                                ).toLocaleString()}
                                . We will confirm after checking the
                                bank.
                              </span>
                            )}
                          </p>
                        ) : (
                          <p>
                            <Button
                              size="sm"
                              disabled={claimBusy === a.id}
                              onClick={() => void claimPaid(a)}
                            >
                              {claimBusy === a.id
                                ? 'Saving…'
                                : "I've paid"}
                            </Button>{' '}
                            <span className="muted">
                              Tap this after you have made the transfer.
                            </span>
                          </p>
                        )}
                        {claimNote[a.id] && (
                          <p className="success">{claimNote[a.id]}</p>
                        )}
                      </div>
                    )}
                </div>
              ))
            )}
          </div>
        </>
      )}
    </main>
  );
}
