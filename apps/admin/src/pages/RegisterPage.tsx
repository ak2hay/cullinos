import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { AuthLayout } from '@/components/auth/AuthLayout';
import { Button, Input, PhoneField, Turnstile, isTurnstileEnabled } from '@cullinos/ui';
import { DEFAULT_TRIAL_DAYS } from '@cullinos/shared';
import { authApi } from '@/lib/api';
import { isValidMobile } from '@/lib/format';
import { TURNSTILE_SITE_KEY } from '@/lib/turnstile';

export function RegisterPage() {
  const [companyName, setCompanyName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [gstin, setGstin] = useState('');
  const [captchaToken, setCaptchaToken] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const turnstileOn = isTurnstileEnabled(TURNSTILE_SITE_KEY);

  const onCaptchaToken = useCallback((token: string) => setCaptchaToken(token), []);
  const onCaptchaExpire = useCallback(() => setCaptchaToken(''), []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!isValidMobile(ownerPhone)) {
      setError('Enter a valid mobile number');
      return;
    }
    if (turnstileOn && !captchaToken) {
      setError('Please complete the security check');
      return;
    }
    setLoading(true);
    try {
      const result = await authApi.registerOwner({
        companyName,
        ownerName,
        ownerEmail,
        ownerPhone,
        city: city.trim() || undefined,
        address: address.trim() || undefined,
        gstin: gstin.trim() || undefined,
        captchaToken: captchaToken || undefined,
      });
      const deliveryNote =
        result.emailSent || result.smsSent
          ? result.message
          : `${result.message} (Email sent: ${result.emailSent ? 'yes' : 'no'}; SMS sent: ${
              result.smsSent ? 'yes' : 'no'
            }. Ensure Resend and MSG91 are configured in Super Admin → Settings.)`;
      setSuccess(deliveryNote);
      setCompanyName('');
      setOwnerName('');
      setOwnerEmail('');
      setOwnerPhone('');
      setCity('');
      setAddress('');
      setGstin('');
      setCaptchaToken('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
      setCaptchaToken('');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout
      title="Start your free trial"
      subtitle={`${DEFAULT_TRIAL_DAYS} days of Enterprise features. Login credentials are sent to your email and mobile.`}
    >
      {success ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-status-success/30 bg-status-success/10 px-4 py-3 text-sm text-status-success">
            {success}
          </div>
          <Link to="/login" className="text-sm font-medium text-brand-primary hover:underline">
            Go to login
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error ? (
            <div className="rounded-lg border border-status-error/30 bg-status-error/10 px-4 py-3 text-sm text-status-error">
              {error}
            </div>
          ) : null}
          <Input
            label="Restaurant name"
            required
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
          />
          <Input
            label="Your name"
            required
            value={ownerName}
            onChange={(e) => setOwnerName(e.target.value)}
          />
          <Input
            label="Work email"
            type="email"
            required
            autoComplete="email"
            value={ownerEmail}
            onChange={(e) => setOwnerEmail(e.target.value)}
          />
          <PhoneField
            label="Mobile number"
            required
            value={ownerPhone}
            onChange={setOwnerPhone}
          />
          <Input label="City" value={city} onChange={(e) => setCity(e.target.value)} />
          <Input label="Address" value={address} onChange={(e) => setAddress(e.target.value)} />
          <Input
            label="GSTIN"
            value={gstin}
            onChange={(e) => setGstin(e.target.value.toUpperCase())}
            placeholder="27AAAAA0000A1Z5"
          />
          {turnstileOn ? (
            <Turnstile
              siteKey={TURNSTILE_SITE_KEY}
              onToken={onCaptchaToken}
              onExpire={onCaptchaExpire}
            />
          ) : null}
          <Button type="submit" className="w-full" loading={loading}>
            Create account
          </Button>
          <p className="text-center text-sm text-text-secondary">
            Already have an account?{' '}
            <Link to="/login" className="text-brand-primary hover:underline">
              Sign in
            </Link>
          </p>
        </form>
      )}
    </AuthLayout>
  );
}
