export function EmergencyPage() {
  return (
    <main className="page container narrow prose-page">
      <p className="eyebrow">Emergency</p>
      <h1>If this is an emergency</h1>
      <div className="alert-card" role="alert">
        <strong>
          Menged is not an emergency service. If you are in immediate
          danger, call your local emergency services first.
        </strong>
      </div>
      <p>
        General emergency number: <strong>911</strong>. Use your local
        emergency number where it differs.
      </p>
      <p>
        In Ethiopia, you can also call these national mental-health
        support lines:
      </p>
      <ul>
        <li>
          <strong>
            <a href="tel:8335">8335</a>
          </strong>{' '}
          — Ethiopian Public Health Institute, reported available 24/7.
        </li>
        <li>
          <strong>
            <a href="tel:952">952</a>
          </strong>{' '}
          — Ministry of Health mental-health support line.
        </li>
      </ul>
      <p>
        If one line does not answer, try the other, or go to your
        nearest hospital emergency department.
      </p>
      <p>
        If you can reach a safe place, go there, and ask someone you
        trust to stay with you until help arrives.
      </p>
    </main>
  );
}
