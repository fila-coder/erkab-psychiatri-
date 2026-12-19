import { useCallback, useEffect, useState } from 'react';
import { createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import { friendlyAuthError, useAuth } from '../lib/auth';
import { getSecondaryAuth } from '../lib/firebase';
import {
  appointmentsRepo,
  auditRepo,
  availabilityRepo,
  patientsRepo,
  therapistsRepo,
  usersRepo,
} from '../repositories';
import type {
  AppUser,
  Appointment,
  AvailabilitySlot,
  PatientProfile,
  PsychiatristProfile,
} from '../lib/types';
import { sessionTypeLabel } from '../lib/types';
import { Button } from '../components/Button';

function statusPill(status: string): string {
  if (status === 'ACTIVE' || status === 'verified') return 'pill pill-green';
  if (status === 'REJECTED') return 'pill pill-red';
  if (status === 'PENDING') return 'pill pill-amber';
  return 'pill pill-grey';
}

export function AdminPage() {
  const { user } = useAuth();
  const [apps, setApps] = useState<PsychiatristProfile[]>([]);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [tName, setTName] = useState('');
  const [tEmail, setTEmail] = useState('');
  const [tPassword, setTPassword] = useState('');
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<AppUser | null>(null);
  const [details, setDetails] = useState<{
    intake: PatientProfile | null;
    appointments: Appointment[];
  } | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState('');
  const [sessions, setSessions] = useState<Appointment[]>([]);
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [sessionsError, setSessionsError] = useState('');
  const [payMethod, setPayMethod] = useState<Record<string, 'BANK_TRANSFER' | 'EXTERNAL'>>({});
  const [confirmBusy, setConfirmBusy] = useState<string | null>(null);

  // Read-only detail view for one user: account info for everyone,
  // plus the intake answers for a client, the application for a
  // therapist, and that person's appointments. The firestore.rules
  // already let an admin read all three collections, so no rule
  // change is needed for this.
  async function viewDetails(u: AppUser) {
    setSelected(u);
    setDetails(null);
    setDetailsError('');
    setDetailsLoading(true);
    try {
      const [intake, appointments] = await Promise.all([
        u.role === 'PATIENT' ? patientsRepo.get(u.uid) : Promise.resolve(null),
        u.role === 'PATIENT'
          ? appointmentsRepo.listByPatient(u.uid)
          : u.role === 'PSYCHIATRIST'
            ? appointmentsRepo.listByProvider(u.uid)
            : Promise.resolve([] as Appointment[]),
      ]);
      setDetails({ intake, appointments });
    } catch (err) {
      setDetailsError(
        err instanceof Error ? err.message : 'Could not load this user’s details.'
      );
    } finally {
      setDetailsLoading(false);
    }
  }

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    setSessionsError('');
    try {
      const [a, u] = await Promise.all([
        therapistsRepo.listApplications(),
        usersRepo.list(),
      ]);
      setApps(a);
      setUsers(u);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the admin portal.');
    } finally {
      setLoading(false);
    }
    // Sessions and slots load separately: if they fail, the rest of
    // the admin page still works and the section shows its own error.
    const [s, sl] = await Promise.allSettled([
      appointmentsRepo.listAll(),
      availabilityRepo.listAll(),
    ]);
    if (s.status === 'fulfilled') {
      setSessions(s.value);
    } else {
      setSessionsError('Could not load the sessions list.');
    }
    if (sl.status === 'fulfilled') {
      setSlots(sl.value);
    } else {
      setSessionsError('Could not load the sessions list.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function approve(app: PsychiatristProfile) {
    if (!user) return;
    if (app.trustPassport?.overall !== 'verified') {
      setError(
        'Verify the Trust Passport first — open their documents, review them, then click Verify.'
      );
      return;
    }
    setBusy(app.uid);
    setError('');
    setInfo('');
    try {
      const updated: PsychiatristProfile = {
        ...app,
        status: 'ACTIVE',
        updatedAt: new Date().toISOString(),
      };
      await therapistsRepo.upsertApplication(updated);
      await therapistsRepo.publishPublic(updated);
      await auditRepo.append({
        actorId: user.uid,
        action: 'provider.ACTIVE',
        targetType: 'therapist',
        targetId: app.uid,
        reason: 'Approved by admin',
      });
      setInfo(`${app.professionalName} is now ACTIVE and listed for public booking.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not approve this application.');
    } finally {
      setBusy(null);
    }
  }

  async function verifyPassport(app: PsychiatristProfile) {
    if (!user) return;
    setBusy(app.uid);
    setError('');
    setInfo('');
    try {
      const verified = {
        identity: { status: 'verified' },
        licence: { status: 'verified' },
        qualification: { status: 'verified' },
        interview: { status: 'verified' },
        overall: 'verified',
        verificationDate: new Date().toISOString(),
      };
      const updated: PsychiatristProfile = {
        ...app,
        trustPassport: verified,
        updatedAt: new Date().toISOString(),
      };
      await therapistsRepo.upsertApplication(updated);
      await auditRepo.append({
        actorId: user.uid,
        action: 'provider.VERIFIED',
        targetType: 'therapist',
        targetId: app.uid,
        reason: 'Trust Passport verified by admin after reviewing documents',
      });
      setInfo(`${app.professionalName} is now verified. You can approve them.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not verify this Trust Passport.');
    } finally {
      setBusy(null);
    }
  }

  function generatePassword() {
    const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    setTPassword(
      Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')
    );
  }

  // Create a therapist's sign-in account from this page — no Firebase
  // Console needed. The sign-in is created on a secondary Auth
  // instance so the admin stays signed in, then the therapist's
  // profile doc is written with the admin's own session.
  async function addTherapist(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    const name = tName.trim();
    const email = tEmail.trim().toLowerCase();
    setError('');
    setInfo('');
    if (!name || !email || tPassword.length < 8) {
      setError(
        'Enter the therapist’s full name, email and a password of at least 8 characters.'
      );
      return;
    }
    setAdding(true);
    let uid: string | null = null;
    try {
      const secondary = getSecondaryAuth();
      const cred = await createUserWithEmailAndPassword(
        secondary,
        email,
        tPassword
      );
      uid = cred.user.uid;
      try {
        await signOut(secondary);
      } catch {
        /* non-fatal — the admin session is untouched */
      }
      const t = new Date().toISOString();
      const profile: AppUser = {
        uid,
        email,
        displayName: name,
        role: 'PSYCHIATRIST',
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        status: 'active',
        createdAt: t,
        updatedAt: t,
      };
      await usersRepo.create(profile);
      await auditRepo.append({
        actorId: user.uid,
        action: 'therapist.CREATED',
        targetType: 'therapist',
        targetId: uid,
        reason: 'Therapist account created by admin',
      });
      setInfo(
        `Therapist account created for ${name} (${email}). Share these sign-in details with them — email: ${email}, password: ${tPassword}. After they sign in, they complete their application, and you verify and approve it below.`
      );
      setTName('');
      setTEmail('');
      setTPassword('');
      await load();
    } catch (err) {
      if (uid) {
        setError(
          `The sign-in account for ${email} was created, but the therapist profile could not be saved (${err instanceof Error ? err.message : 'unknown error'}). Publish the updated firestore.rules first, then delete this sign-in in the Firebase Console and try again.`
        );
      } else if (
        (err as { code?: string }).code === 'auth/email-already-in-use'
      ) {
        setError('An account with this email already exists.');
      } else {
        setError(friendlyAuthError(err));
      }
    } finally {
      setAdding(false);
    }
  }

  async function reject(app: PsychiatristProfile) {
    if (!user) return;
    setBusy(app.uid);
    setError('');
    setInfo('');
    try {
      const updated: PsychiatristProfile = {
        ...app,
        status: 'REJECTED',
        updatedAt: new Date().toISOString(),
      };
      await therapistsRepo.upsertApplication(updated);
      await therapistsRepo.unpublishPublic(app.uid);
      await auditRepo.append({
        actorId: user.uid,
        action: 'provider.REJECTED',
        targetType: 'therapist',
        targetId: app.uid,
        reason: 'Rejected by admin',
      });
      setInfo(`${app.professionalName} was rejected and removed from public booking.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reject this application.');
    } finally {
      setBusy(null);
    }
  }

  // Mark a booking paid after verifying the payment arrived, by
  // bank transfer or outside the platform. The admin's
  // confirmation is what marks it paid.
  async function confirmPayment(a: Appointment) {
    if (!user) return;
    const method = payMethod[a.id] ?? 'BANK_TRANSFER';
    setConfirmBusy(a.id);
    setError('');
    setInfo('');
    try {
      await appointmentsRepo.confirmPayment(a.id, method, user.uid);
      await auditRepo.append({
        actorId: user.uid,
        action: 'payment.CONFIRMED',
        targetType: 'appointment',
        targetId: a.id,
        reason:
          method === 'BANK_TRANSFER'
            ? 'Payment confirmed by admin (bank transfer)'
            : 'Payment confirmed by admin (outside platform)',
      });
      setInfo(
        `Payment confirmed for the session on ${new Date(a.startAt).toLocaleString()}.`
      );
      await load();
      if (selected) {
        await viewDetails(selected);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not confirm this payment.');
    } finally {
      setConfirmBusy(null);
    }
  }

  function userName(uid: string): string {
    return users.find((x) => x.uid === uid)?.displayName ?? 'Unknown user';
  }

  function priceLabel(a: Appointment): string {
    if (!a.priceSnapshot) return '—';
    if (a.priceSnapshot.amount === 0) return 'Free';
    return `${a.priceSnapshot.amount} ${a.priceSnapshot.currency}`;
  }

  function paymentCell(a: Appointment) {
    if (a.paymentStatus === 'PAID') {
      return (
        <span className="pill pill-green">
          Paid —{' '}
          {a.paymentMethod === 'EXTERNAL'
            ? 'Outside platform'
            : a.paymentMethod === 'CHAPA'
              ? 'Chapa'
              : 'Bank transfer'}
        </span>
      );
    }
    return (
      <div>
        {a.paymentClaimed ? (
          <p className="claimed-line">
            <span className="pill pill-amber">
              Payment claimed — awaiting confirmation
            </span>
            {a.paymentClaimedAt && (
              <span className="muted">
                {' '}
                {new Date(a.paymentClaimedAt).toLocaleString()}
              </span>
            )}
          </p>
        ) : (
          <p className="claimed-line">
            <span className="muted">No payment</span>
          </p>
        )}
        <div className="row">
          <select
            aria-label="Payment method"
            className="inline-select"
            value={payMethod[a.id] ?? 'BANK_TRANSFER'}
            onChange={(e) =>
              setPayMethod((m) => ({
                ...m,
                [a.id]: e.target.value as 'BANK_TRANSFER' | 'EXTERNAL',
              }))
            }
          >
            <option value="BANK_TRANSFER">Bank transfer</option>
            <option value="EXTERNAL">Outside platform</option>
          </select>
          <Button
            size="sm"
            disabled={confirmBusy === a.id}
            onClick={() => void confirmPayment(a)}
          >
            {confirmBusy === a.id ? 'Confirming…' : 'Confirm payment'}
          </Button>
        </div>
      </div>
    );
  }

  const selectedApp = selected
    ? apps.find((a) => a.uid === selected.uid)
    : undefined;
  const selectedRoleLabel =
    selected?.role === 'PATIENT'
      ? 'Client'
      : selected?.role === 'PSYCHIATRIST'
        ? 'Therapist'
        : 'Admin';

  return (
    <main className="page container">
      <p className="eyebrow">Admin portal</p>
      <h1>Administration</h1>
      <p className="muted">
        Approve therapists before they appear for public booking. Only
        approved therapists are listed on Find a therapist.
      </p>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {info && <p className="success">{info}</p>}

      {loading ? (
        <p>Loading…</p>
      ) : (
        <>
          <div className="stat-grid">
            <div className="stat">
              <div className="stat-label">Applications</div>
              <div className="stat-value">{apps.length}</div>
            </div>
            <div className="stat">
              <div className="stat-label">Active therapists</div>
              <div className="stat-value">
                {apps.filter((a) => a.status === 'ACTIVE').length}
              </div>
            </div>
            <div className="stat">
              <div className="stat-label">Users</div>
              <div className="stat-value">{users.length}</div>
            </div>
          </div>

          <div className="card">
            <h2>Add a therapist</h2>
            <p className="muted">
              Create a therapist&rsquo;s sign-in here — no Firebase
              Console needed. Give the email and password to the
              therapist. After they sign in, they complete their
              application, and you verify and approve it below.
            </p>
            <form onSubmit={(e) => void addTherapist(e)} className="form">
              <label>
                Full name
                <input
                  type="text"
                  required
                  autoComplete="off"
                  value={tName}
                  onChange={(e) => setTName(e.target.value)}
                />
              </label>
              <label>
                Email
                <input
                  type="email"
                  required
                  autoComplete="off"
                  value={tEmail}
                  onChange={(e) => setTEmail(e.target.value)}
                />
              </label>
              <label>
                Password (min. 8 characters)
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={tPassword}
                  onChange={(e) => setTPassword(e.target.value)}
                />
              </label>
              <div className="row">
                <Button type="button" variant="soft" onClick={generatePassword}>
                  Generate password
                </Button>
                <Button type="submit" disabled={adding}>
                  {adding ? 'Creating…' : 'Add therapist'}
                </Button>
              </div>
            </form>
          </div>

          <div className="card">
            <h2>All sessions ({sessions.length})</h2>
            <p className="muted">
              Every booking, newest first — which client booked with
              which therapist, the booking status, and whether the
              payment is confirmed.
            </p>
            {sessionsError ? (
              <p className="error" role="alert">
                {sessionsError}
              </p>
            ) : sessions.length === 0 ? (
              <p className="muted">No sessions yet.</p>
            ) : (
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>Client</th>
                      <th>Therapist</th>
                      <th>Type</th>
                      <th>Price</th>
                      <th>Status</th>
                      <th>Payment</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sessions.map((a) => (
                      <tr key={a.id}>
                        <td>{new Date(a.startAt).toLocaleString()}</td>
                        <td>{userName(a.patientId)}</td>
                        <td>{userName(a.providerId)}</td>
                        <td>
                          <span className="pill pill-teal">
                            {sessionTypeLabel(a)}
                          </span>
                        </td>
                        <td>{priceLabel(a)}</td>
                        <td>
                          <span className={statusPill(a.status)}>
                            {a.status}
                          </span>
                        </td>
                        <td>{paymentCell(a)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card">
            <h2>All slots ({slots.length})</h2>
            <p className="muted">
              Every published time slot, with the therapist who published
              it and whether it is still open.
            </p>
            {sessionsError ? (
              <p className="error" role="alert">
                {sessionsError}
              </p>
            ) : slots.length === 0 ? (
              <p className="muted">No slots published yet.</p>
            ) : (
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      <th>Therapist</th>
                      <th>When</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {slots.map((s) => (
                      <tr key={s.id}>
                        <td>{userName(s.providerId)}</td>
                        <td>{new Date(s.startAt).toLocaleString()}</td>
                        <td>
                          <span className={statusPill(s.status)}>
                            {s.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card">
            <h2>Therapist applications ({apps.length})</h2>
            {apps.length === 0 ? (
              <p>No applications yet.</p>
            ) : (
              <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Status</th>
                    <th>Trust Passport</th>
                    <th>Documents</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {apps.map((a) => (
                    <tr key={a.uid}>
                      <td>
                        <strong>{a.professionalName}</strong>
                        <br />
                        <span className="muted">{a.bio}</span>
                        <br />
                        <span className="muted">
                          {(a.specialties || []).join(', ')}
                        </span>
                      </td>
                      <td>
                        <span className={statusPill(a.status)}>{a.status}</span>
                      </td>
                      <td>
                        <span className={statusPill(a.trustPassport?.overall || 'unverified')}>
                          {a.trustPassport?.overall || 'unverified'}
                        </span>
                      </td>
                      <td>
                        {a.driveEvidenceUrl ? (
                          <a href={a.driveEvidenceUrl} target="_blank" rel="noreferrer">
                            Open documents
                          </a>
                        ) : (
                          <span className="muted">No link</span>
                        )}
                      </td>
                      <td>
                        <div className="row">
                          <Button
                            size="sm"
                            disabled={
                              busy === a.uid ||
                              a.trustPassport?.overall === 'verified' ||
                              a.status === 'ACTIVE' ||
                              a.status === 'REJECTED'
                            }
                            onClick={() => void verifyPassport(a)}
                          >
                            Verify
                          </Button>
                          <Button
                            size="sm"
                            disabled={busy === a.uid || a.status === 'ACTIVE'}
                            onClick={() => void approve(a)}
                          >
                            {busy === a.uid ? 'Working…' : 'Approve'}
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={busy === a.uid || a.status === 'REJECTED'}
                            onClick={() => void reject(a)}
                          >
                            Reject
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            )}
            <p className="muted">
              To approve a therapist, first open their documents, review
              them, then click Verify. Approval needs a verified Trust
              Passport.
            </p>
          </div>

          {selected && (
            <div className="card">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <h2>Details — {selected.displayName}</h2>
                <Button
                  size="sm"
                  variant="soft"
                  onClick={() => setSelected(null)}
                >
                  Close
                </Button>
              </div>
              <dl className="detail-list">
                <dt>Email</dt>
                <dd>{selected.email}</dd>
                <dt>Role</dt>
                <dd>{selectedRoleLabel}</dd>
                <dt>Status</dt>
                <dd>
                  <span className={statusPill(selected.status)}>
                    {selected.status}
                  </span>
                </dd>
                <dt>Timezone</dt>
                <dd>{selected.timezone}</dd>
                <dt>Member since</dt>
                <dd>{new Date(selected.createdAt).toLocaleDateString()}</dd>
                <dt>User ID</dt>
                <dd className="muted">{selected.uid}</dd>
              </dl>

              {selected.role === 'PATIENT' && (
                <>
                  <h3>Intake</h3>
                  {detailsLoading ? (
                    <p>Loading…</p>
                  ) : detailsError ? (
                    <p className="error" role="alert">
                      {detailsError}
                    </p>
                  ) : details?.intake ? (
                    <dl className="detail-list">
                      <dt>Where they are</dt>
                      <dd>{details.intake.jurisdiction}</dd>
                      {details.intake.intake ? (
                        <>
                          <dt>Reasons</dt>
                          <dd>
                            {details.intake.intake.reasons.join(', ')}
                          </dd>
                          <dt>Languages</dt>
                          <dd>
                            {details.intake.intake.languages.join(', ')}
                          </dd>
                          <dt>Completed</dt>
                          <dd>
                            {new Date(
                              details.intake.intake.completedAt
                            ).toLocaleDateString()}
                          </dd>
                        </>
                      ) : (
                        <>
                          <dt>Intake answers</dt>
                          <dd className="muted">
                            Intake not completed yet.
                          </dd>
                        </>
                      )}
                    </dl>
                  ) : (
                    <p className="muted">Intake not completed yet.</p>
                  )}
                </>
              )}

              {selected.role === 'PSYCHIATRIST' && (
                <>
                  <h3>Application</h3>
                  {selectedApp ? (
                    <dl className="detail-list">
                      <dt>Professional name</dt>
                      <dd>{selectedApp.professionalName}</dd>
                      <dt>Bio</dt>
                      <dd>{selectedApp.bio}</dd>
                      <dt>Specialties</dt>
                      <dd>{selectedApp.specialties.join(', ')}</dd>
                      <dt>Languages</dt>
                      <dd>{selectedApp.languages.join(', ')}</dd>
                      <dt>Jurisdictions</dt>
                      <dd>{selectedApp.jurisdictions.join(', ')}</dd>
                      <dt>Session length</dt>
                      <dd>{selectedApp.sessionDurationMin} minutes</dd>
                      <dt>Price</dt>
                      <dd>
                        {selectedApp.price.amount === 0
                          ? 'Free'
                          : `${selectedApp.price.amount} ${selectedApp.price.currency}`}
                      </dd>
                      <dt>Status</dt>
                      <dd>
                        <span className={statusPill(selectedApp.status)}>
                          {selectedApp.status}
                        </span>
                      </dd>
                      <dt>Trust Passport</dt>
                      <dd>{selectedApp.trustPassport?.overall || 'unverified'}</dd>
                      <dt>Documents</dt>
                      <dd>
                        {selectedApp.driveEvidenceUrl ? (
                          <a
                            href={selectedApp.driveEvidenceUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Open documents
                          </a>
                        ) : (
                          <span className="muted">No link</span>
                        )}
                      </dd>
                    </dl>
                  ) : (
                    <p className="muted">
                      No application submitted yet — they complete it
                      after signing in.
                    </p>
                  )}
                </>
              )}

              {selected.role !== 'ADMIN' && (
                <>
                  <h3>
                    Appointments ({details?.appointments.length ?? 0})
                  </h3>
                  {detailsLoading ? (
                    <p>Loading…</p>
                  ) : detailsError ? (
                    <p className="error" role="alert">
                      {detailsError}
                    </p>
                  ) : details && details.appointments.length === 0 ? (
                    <p className="muted">No appointments yet.</p>
                  ) : (
                    <div className="table-wrap">
                      <table className="data">
                        <thead>
                          <tr>
                            <th>When</th>
                            <th>
                              {selected.role === 'PATIENT'
                                ? 'Therapist'
                                : 'Client'}
                            </th>
                            <th>Type</th>
                            <th>Status</th>
                            <th>Payment</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(details?.appointments ?? []).map((a) => {
                            const otherId =
                              selected.role === 'PATIENT'
                                ? a.providerId
                                : a.patientId;
                            const other = users.find(
                              (x) => x.uid === otherId
                            );
                            return (
                              <tr key={a.id}>
                                <td>
                                  {new Date(a.startAt).toLocaleString()}
                                </td>
                                <td>
                                  {other?.displayName ?? 'Unknown user'}
                                </td>
                                <td>
                                  <span className="pill pill-teal">
                                    {sessionTypeLabel(a)}
                                  </span>
                                </td>
                                <td>
                                  <span className={statusPill(a.status)}>
                                    {a.status}
                                  </span>
                                </td>
                                <td>{paymentCell(a)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          <div className="card">
            <h2>Users ({users.length})</h2>
            {users.length === 0 ? (
              <p>No users yet.</p>
            ) : (
              <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.uid}>
                      <td>{u.displayName}</td>
                      <td>{u.email}</td>
                      <td>
                        {u.role === 'PATIENT'
                          ? 'Client'
                          : u.role === 'PSYCHIATRIST'
                            ? 'Therapist'
                            : 'Admin'}
                      </td>
                      <td>
                        <span className={statusPill(u.status)}>{u.status}</span>
                      </td>
                      <td>
                        <Button
                          size="sm"
                          variant="soft"
                          onClick={() => void viewDetails(u)}
                        >
                          View
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            )}
          </div>
        </>
      )}
    </main>
  );
}
