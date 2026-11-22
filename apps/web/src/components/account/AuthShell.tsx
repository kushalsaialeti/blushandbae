import type { ReactNode } from 'react';
import { ScriptWord } from '@/components/brand/ScriptWord';

/** The quiet centred card for sign in, create account and password reset. */
export function AuthShell({
  before,
  script,
  intro,
  children,
}: {
  before: string;
  script: string;
  intro?: string;
  children: ReactNode;
}) {
  return (
    <div className="page-x flex justify-center py-12 lg:py-20">
      <section
        aria-labelledby="auth-title"
        className="w-full max-w-[460px] rounded-[28px] border border-line bg-paper p-6 lg:p-9"
      >
        <h1
          id="auth-title"
          className="m-0 text-[34px] font-light tracking-[0.05em] text-cocoa lg:text-[40px]"
        >
          {before} <ScriptWord headingSize={40}>{script}</ScriptWord>
        </h1>
        {intro ? <p className="muted mt-2 mb-0 text-[15px]">{intro}</p> : null}
        <div className="mt-6">{children}</div>
      </section>
    </div>
  );
}
