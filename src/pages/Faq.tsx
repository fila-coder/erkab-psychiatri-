import { Link } from 'react-router-dom';

export function FaqPage() {
  return (
    <main className="page container narrow prose-page">
      <p className="eyebrow">FAQ</p>
      <h1>Frequently asked questions</h1>

      <h2>How do I book a therapist?</h2>
      <p>
        Create a client account, complete your confidential intake, find
        an approved therapist on the Find page, and request one of
        their open time slots. The therapist confirms your request,
        and the appointment then shows a video-call link.
      </p>

      <h2>How do I know a therapist is verified?</h2>
      <p>
        Therapists only appear for public booking after a Menged admin
        approves them. Approval follows checks of identity, licence,
        qualification and interview — the Trust Passport. Unapproved
        therapists are never listed.
      </p>

      <h2>How does the video call work?</h2>
      <p>
        Confirmed appointments include a &quot;Join video call&quot;
        button that opens a Jitsi meeting in a new tab. No software to
        install. Only the client and the therapist of that
        appointment see the link.
      </p>

      <h2>Can I cancel an appointment?</h2>
      <p>
        Yes. A client can cancel a requested or confirmed
        appointment from their portal, and a therapist can cancel a
        requested or confirmed appointment from theirs. The time
        slot becomes open again straight away. See the cancellation
        policy page for details.
      </p>

      <h2>Is my information private?</h2>
      <p>
        Your intake answers and appointments are visible only to you and
        the therapist you book. See the privacy notice for details.
      </p>

      <h2>Is Menged an emergency service?</h2>
      <p>
        No. Menged is not an emergency service. If you are in immediate
        danger, call your local emergency services first — see the
        emergency page.
      </p>

      <h2>I am a therapist. How do I join?</h2>
      <p>
        Therapists join by invitation. A Menged admin sets up your
        account and gives you your sign-in details. After you sign in,
        complete your application in the provider portal — an admin
        reviews it before you can be listed for public booking. To ask
        about joining, contact us through the{' '}
        <Link to="/contact">contact page</Link>.
      </p>
    </main>
  );
}
