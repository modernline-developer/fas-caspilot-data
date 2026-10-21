// Topic filters for the grant matches list. A topic is a plain keyword read over the opportunity's own title and description, nothing scored or stored.
import { hasTheme } from './eligibility';

/** FAS pays for mental-health therapy and counseling for families (D-044), so these are the words that mark a grant as mental-health related. */
export const MENTAL_HEALTH_TERMS: string[] = ['mental health', 'behavioral health', 'therapy', 'counseling', 'psychotherapy', 'psychiatric', 'psychological', 'trauma', 'suicide', 'emotional wellbeing', 'emotional well-being'];

export const TOPICS = { 'mental-health': 'Mental health' } as const;
export type Topic = keyof typeof TOPICS;

/** The topic named in the page's `?topic=` value; anything else (missing, repeated, unknown, or an inherited key like `constructor`) means no filter. */
export const parseTopic = (v: string | string[] | undefined): Topic | null => (typeof v === 'string' && Object.hasOwn(TOPICS, v) ? (v as Topic) : null);

/** True when the title or description holds a mental-health term; "physical therapy" and "trauma center" style senses do not count (see `hasTheme`). */
export const isMentalHealth = (title: string, description: string | null): boolean => {
  const text = `${title}\n${description ?? ''}`;
  return MENTAL_HEALTH_TERMS.some((t) => hasTheme(text, t));
};
