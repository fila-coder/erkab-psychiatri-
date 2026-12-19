import { useState } from 'react';
import { useAuth } from '../lib/auth';
import { supportRepo } from '../repositories';
import { Button } from '../components/Button';

export function ContactPage() {
  const { user } = useAuth();
  const [name, setName] = useState(user?.displayName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [message, setMessage] = useState('');
  // Honeypot: invisible to people, filled by spam bots. A filled
  // honeypot is silently dropped (fake success, nothing saved).
  const [website, setWebsite] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSent(false);
    if (website.trim()) {
      setSent(true);
      setMessage('');
      return;
    }
    const cleanName = name.trim();
    const cleanEmail = email.trim();
    const cleanMessage = message.trim();
    if (cleanName.length < 2 || cleanName.length > 100) {
      setError('Please enter your name (2–100 characters).');
      return;
    }
    if (
      cleanEmail.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)
    ) {
      setError('Please enter a valid email address.');
      return;
    }
    if (cleanMessage.length < 10 || cleanMessage.length > 2000) {
      setError('Please write a message of 10–2000 characters.');
      return;
    }
    setSending(true);
    try {
      await supportRepo.create({
        userId: user?.uid || 'anonymous',
        name: cleanName,
        email: cleanEmail,
        message: cleanMessage,
        createdAt: new Date().toISOString(),
      });
      setSent(true);
      setMessage('');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not send your message. Please email us directly.'
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="page container narrow prose-page">
      <p className="eyebrow">Contact</p>
      <h1>Contact us</h1>
      <p>
        Email: <a href="mailto:mihretwondu@gmail.com">mihretwondu@gmail.com</a>
        <br />
        Phone: <a href="tel:+251912126610">+251 91 212 6610</a>
      </p>

      <div className="card">
        <h2>Send us a message</h2>
        <form onSubmit={(e) => void onSubmit(e)} className="form">
          <label>
            Your name
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              minLength={2}
              maxLength={100}
              autoComplete="name"
            />
          </label>
          <label>
            Your email
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              maxLength={254}
              autoComplete="email"
            />
          </label>
          <label>
            Message
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              required
              minLength={10}
              maxLength={2000}
            />
            <span className="muted">{message.trim().length}/2000</span>
          </label>
          <div className="honeypot-field" aria-hidden="true">
            <label>
              Website
              <input
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                tabIndex={-1}
                autoComplete="off"
              />
            </label>
          </div>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {sent && (
            <p className="success">
              Thank you — your message has been sent.
            </p>
          )}
          <Button type="submit" disabled={sending}>
            {sending ? 'Sending…' : 'Send message'}
          </Button>
        </form>
      </div>
    </main>
  );
}
