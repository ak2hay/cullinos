import { Resend } from 'resend';
import { NextResponse } from 'next/server';
import { BUSINESS_NAP } from '@/lib/business';
import { verifyTurnstileToken } from '@/lib/turnstile';

interface ContactPayload {
  name?: string;
  business?: string;
  email?: string;
  phone?: string;
  city?: string;
  outlets?: string;
  plan?: string;
  message?: string;
  website?: string;
  'cf-turnstile-response'?: string;
}

/** Linear-time shape check: one "@", no whitespace, and a dot inside the domain. */
function isPlausibleEmail(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 254 || /\s/.test(value)) return false;
  const at = value.indexOf('@');
  if (at < 1 || at !== value.lastIndexOf('@')) return false;
  const domain = value.slice(at + 1);
  const dot = domain.lastIndexOf('.');
  return dot > 0 && dot < domain.length - 1;
}

const rateLimit = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT = 5;
const RATE_WINDOW_MS = 60_000;

export async function POST(request: Request) {
  try {
    const ip = request.headers.get('x-forwarded-for') ?? 'unknown';
    if (!checkRateLimit(ip)) {
      return NextResponse.json({ error: 'Too many requests. Try again later.' }, { status: 429 });
    }

    const body = (await request.json()) as ContactPayload;

    if (body.website) {
      return NextResponse.json({ ok: true });
    }

    const turnstileOk = await verifyTurnstileToken(body['cf-turnstile-response'], ip);
    if (!turnstileOk) {
      return NextResponse.json({ error: 'Security check failed. Please try again.' }, { status: 400 });
    }

    const { name, business, email, message } = body;

    if (!name?.trim() || !business?.trim() || !email?.trim() || !message?.trim()) {
      return NextResponse.json({ error: 'Please fill in all required fields.' }, { status: 400 });
    }

    if (!isPlausibleEmail(email)) {
      return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
    }

    const apiKey = process.env.RESEND_API_KEY;
    const toEmail = process.env.CONTACT_TO_EMAIL ?? BUSINESS_NAP.email;
    const fromEmail = process.env.CONTACT_FROM_EMAIL ?? 'onboarding@resend.dev';

    const apiBase = (
      process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000/api/v1'
    ).replace(/\/$/, '');
    let reference: string | undefined;
    try {
      const saved = await fetch(`${apiBase}/public/marketing/inquiries`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(process.env.INTERNAL_API_KEY
            ? { 'x-internal-key': process.env.INTERNAL_API_KEY }
            : {}),
        },
        body: JSON.stringify({
          name,
          business,
          email,
          phone: body.phone,
          city: body.city,
          outlets: body.outlets,
          plan: body.plan,
          message,
        }),
      });
      const persisted = (await saved.json().catch(() => null)) as { id?: string } | null;
      if (!saved.ok || !persisted?.id) {
        console.error('[contact] Inquiry was not saved', saved.status);
        return NextResponse.json(
          { error: 'Could not save your message. Please try again.' },
          { status: 502 },
        );
      }
      reference = persisted.id;
    } catch (err) {
      console.error('[contact] Failed to persist inquiry:', err);
      return NextResponse.json(
        { error: 'Could not save your message. Please try again.' },
        { status: 502 },
      );
    }

    const text = [
      `Reference ID: ${reference}`,
      `Name: ${name}`,
      `Business: ${business}`,
      `Email: ${email}`,
      `Phone: ${body.phone ?? '—'}`,
      `City: ${body.city ?? '—'}`,
      `Outlets: ${body.outlets ?? '—'}`,
      `Plan: ${body.plan ?? '—'}`,
      '',
      'Message:',
      message,
    ].join('\n');

    if (!apiKey) {
      console.log('[contact] RESEND_API_KEY not set. Submission logged:\n', text);
      return NextResponse.json({ ok: true, mode: 'logged', reference });
    }

    const resend = new Resend(apiKey);
    const result = await resend.emails.send({
      from: `Cullinos Website <${fromEmail}>`,
      to: [toEmail],
      replyTo: email,
      subject: `Cullinos inquiry from ${business}`,
      text,
    });

    if (result.error) {
      console.error('[contact] Resend error:', result.error);
      return NextResponse.json({ error: 'Failed to send message.' }, { status: 500 });
    }

    return NextResponse.json({ ok: true, reference });
  } catch (err) {
    console.error('[contact] Unexpected error:', err);
    return NextResponse.json({ error: 'Something went wrong.' }, { status: 500 });
  }
}

function checkRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = rateLimit.get(key);

  if (!entry || now > entry.resetAt) {
    rateLimit.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }

  if (entry.count >= RATE_LIMIT) {
    return false;
  }

  entry.count += 1;
  return true;
}
