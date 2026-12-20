export function PrivacyPage() {
  return (
    <main className="page container narrow prose-page">
      <p className="eyebrow">Privacy notice</p>
      <h1>Privacy notice</h1>
      <p>Last updated: 20 December 2026</p>
      <h2>What we collect</h2>
      <p>
        Your name, email, account role, intake answers, appointments,
        payment claim status, and any message you send through the contact
        form. Therapists also provide professional information and a
        documents link.
      </p>
      <h2>Who can see it</h2>
      <p>
        Your intake answers are visible only to you and the therapist you
        book. Your appointments are visible to you, your therapist, and the
        admin. Public therapist profiles show only the professional
        information the therapist chose to publish. The admin can see
        accounts and applications to run the service.
      </p>
      <h2>Emails we send</h2>
      <p>
        Booking request, confirmation and cancellation notices, and payment
        claim notices. We do not sell your information and do not send
        advertising email.
      </p>
      <h2>Where it is stored</h2>
      <p>
        Account and booking data are stored in Firebase Authentication and
        Cloud Firestore (Google). Notification emails are sent through
        EmailJS. Video sessions use Jitsi Meet links.
      </p>
      <h2>Your choices</h2>
      <p>
        You can sign out at any time. To ask for your account data to be
        removed, contact{' '}
        <a href="mailto:mihretwondu@gmail.com">mihretwondu@gmail.com</a>.
      </p>
    </main>
  );
}
