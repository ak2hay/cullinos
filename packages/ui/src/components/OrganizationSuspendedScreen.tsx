export function OrganizationSuspendedScreen({ onBack }: { onBack?: () => void }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-bg-primary p-8 text-center text-text-primary">
      <h1 className="text-2xl font-semibold">This restaurant is suspended</h1>
      <p className="max-w-md text-text-secondary">
        Sign-in is blocked until the account is reactivated.
      </p>
      {onBack ? (
        <button type="button" className="text-sm text-brand-primary underline" onClick={onBack}>
          Back to sign in
        </button>
      ) : null}
    </div>
  );
}
