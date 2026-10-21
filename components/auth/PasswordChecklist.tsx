import { Check, Circle } from 'lucide-react';
import { PASSWORD_RULES } from '@/lib/auth/password-rules';

/** Live password rules under a new-password field. Each rule pairs an icon and words ("done" / "not yet") with its
 * color, so color is never the only signal; a polite live region announces the running count. */
export function PasswordChecklist({ id, password }: { id: string; password: string }) {
  const results = PASSWORD_RULES.map((rule) => ({ ...rule, met: rule.test(password) }));
  const met = results.filter((r) => r.met).length;
  return (
    <div data-slot="password-checklist">
      <p id={`${id}-title`} data-slot="password-checklist-title">Your password needs:</p>
      <ul id={id} aria-labelledby={`${id}-title`}>
        {results.map((rule) => (
          <li key={rule.id} data-rule={rule.id} data-met={rule.met}>
            {rule.met ? <Check className="size-4 shrink-0" aria-hidden="true" /> : <Circle className="size-4 shrink-0" aria-hidden="true" />}
            <span>{rule.label}<span className="sr-only">{rule.met ? ', done' : ', not yet'}</span></span>
          </li>
        ))}
      </ul>
      <p className="sr-only" aria-live="polite" data-slot="password-checklist-status">
        {password ? `${met} of ${results.length} password requirements met.` : ''}
      </p>
    </div>
  );
}
