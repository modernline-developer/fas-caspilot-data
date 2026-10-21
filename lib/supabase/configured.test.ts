import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { supabaseConfigured } from './configured';

// #405: /login and the signed-out frames ship with every signed-out visit, so they must not pull in supabase-js or the signed-in shell.
const src = (p: string) => readFileSync(p, 'utf8');
const imports = (p: string) => [...src(p).matchAll(/^import\s[^;]*?from\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]);

describe('supabaseConfigured', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('is true only when both public settings are present', () => {
    for (const [url, key, want] of [['http://127.0.0.1:54321', 'pk', true], ['', 'pk', false], ['http://127.0.0.1:54321', '', false], ['', '', false]] as const) {
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', url);
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', key);
      expect(supabaseConfigured(), `${url}|${key}`).toBe(want);
    }
  });
});

describe('signed-out bundle guard (#405)', () => {
  it('/login, SignedOutFrame and Wordmark import neither supabase-js nor the signed-in shell', () => {
    for (const f of ['app/login/page.tsx', 'components/status/SignedOutFrame.tsx', 'components/shell/Wordmark.tsx']) {
      const deps = imports(f);
      expect(deps.filter((d) => /supabase\/(client|ssr|supabase-js)|@supabase\/|shell\/(ShellFrame|AppShell)|ui\/sheet/.test(d)), f).toEqual([]);
    }
  });
  it('the root error boundary loads ShellFrame only on demand', () => {
    expect(imports('components/status/ErrorFrame.tsx')).not.toContain('@/components/shell/ShellFrame');
    expect(src('components/status/ErrorFrame.tsx')).toMatch(/dynamic\(\(\) => import\("@\/components\/shell\/ShellFrame"\)/);
  });
  it('the root not-found boundary (StatusFrame) reaches ShellFrame only through the lazy wrapper', () => {
    expect(imports('components/status/StatusFrame.tsx').filter((d) => /shell\/(ShellFrame|AppShell)$/.test(d))).toEqual([]);
    expect(src('components/shell/ShellLoader.tsx')).toMatch(/^import type \{ ShellFrame \} from "\.\/ShellFrame";$/m);
    expect(src('components/shell/LazyShellFrame.tsx')).toMatch(/dynamic\(\(\) => import\("\.\/ShellFrame"\)/);
    // #87: the 403 crumb still reaches the frame after the loader split.
    expect(src('components/status/StatusFrame.tsx')).toContain("forbidden={forbidden}");
    expect(src('components/shell/ShellLoader.tsx')).toContain("forbidden={forbidden}");
    expect(src('components/shell/AppShell.tsx')).toContain("forbidden={forbidden}");
  });
});
