import { ReactNode } from "react";
import { ShieldCheck } from "lucide-react";

/**
 * Sign in, sign up and enrolment share the Meerkat Health brand page: the coastal
 * panel on the left and the form on cream. These pages always use the Meerkat
 * colours, whatever theme a practice chose for its workspace.
 */
export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="auth-brand grid min-h-svh gap-2 bg-[#f6f2e9] p-3 text-[#102d54] sm:p-4 lg:grid-cols-[1.05fr_1fr] lg:gap-[clamp(1.5rem,6vw,7rem)] lg:p-5">
      <aside
        aria-label="Meerkat Health"
        className="relative isolate flex min-h-[max(30rem,105vw)] flex-col overflow-hidden rounded-[1.25rem] bg-[#102d54] p-[clamp(1.5rem,4vw,4.5rem)] text-[#f6f2e9] lg:sticky lg:top-5 lg:h-[calc(100svh-2.5rem)] lg:min-h-0"
      >
        <div aria-hidden="true" className="auth-coast absolute inset-0 -z-10" />
        {/* eslint-disable-next-line @next/next/no-img-element -- vector brand logo */}
        <img
          src="/brand/meerkat-health-reverse.svg"
          width={990}
          height={220}
          alt="Meerkat Health"
          className="auth-rise h-auto w-[min(19rem,78%)]"
        />
        <p className="auth-rise mt-[0.9em] text-[clamp(2.4rem,4.4vw,4.75rem)] leading-[0.99] font-extrabold tracking-[-0.055em] [animation-delay:120ms]">
          Care,
          <br />
          <span className="text-[#f5ba55]">closer to you.</span>
        </p>
      </aside>
      <main className="flex items-center justify-center px-3 py-10 sm:px-8 lg:justify-start lg:px-0">
        <div className="auth-rise w-full max-w-[30rem] [animation-delay:80ms]">
          {children}
          <p className="mt-10 flex items-center gap-2 border-t border-[#e2d9c6] pt-5 text-xs text-[#46576b]">
            <ShieldCheck className="size-3.5" />
            Password sign-in with role-based access
          </p>
        </div>
      </main>
    </div>
  );
}
