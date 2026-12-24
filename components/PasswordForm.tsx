'use client';

import { useActionState } from 'react';
import { changePasswordAction, type FormState } from '@/lib/auth/actions';

export function PasswordForm({ first = false }: { first?: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(changePasswordAction, null);
  const field = (id: string, label: string, auto: string) => (
    <div className="stack" style={{ gap: 6 }}>
      <label htmlFor={id} className="field-label">{label}</label>
      <input id={id} name={id} type="password" autoComplete={auto} className="input" required />
    </div>
  );
  return (
    <form action={action} className="stack gap-16" noValidate aria-label="Change password">
      {field('current', first ? 'Temporary password' : 'Current password', 'current-password')}
      {field('password', 'New password', 'new-password')}
      {field('confirm', 'Confirm new password', 'new-password')}
      <span className="helper">At least 8 characters.</span>
      {state?.error && <div className="error-box" role="alert">{state.error}</div>}
      {state?.message && <div className="ok-box" role="status">{state.message}</div>}
      <button type="submit" className="btn btn-primary" style={{ alignSelf: 'flex-start' }} disabled={pending}>{pending ? 'Saving…' : first ? 'Save and continue' : 'Change password'}</button>
    </form>
  );
}
