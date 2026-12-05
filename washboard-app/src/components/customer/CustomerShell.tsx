import type { ReactNode } from 'react';

/** Water-drop mark used in the customer-facing header. */
export function DropIcon({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="text-brand"
    >
      <path d="M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11z" />
    </svg>
  );
}

/**
 * Phone-first frame for the pages a customer sees: branch header, a single
 * column of content, and the privacy link at the bottom.
 */
export default function CustomerShell({
  branchName,
  headerRight,
  headerBelow,
  children,
}: {
  branchName?: string | null;
  headerRight?: ReactNode;
  headerBelow?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <div className="mx-auto flex min-h-screen w-full max-w-md flex-col">
        <header className="flex flex-col gap-3 border-b border-line bg-white px-5 pb-4 pt-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <DropIcon />
              <div className="flex flex-col">
                <span className="font-display text-lg font-bold leading-tight">
                  {branchName || 'Car wash'}
                </span>
                <span className="text-[13px] text-muted">Car wash queue</span>
              </div>
            </div>
            {headerRight}
          </div>
          {headerBelow}
        </header>
        <main className="flex flex-1 flex-col gap-5 px-5 py-6">{children}</main>
        <p className="pb-6 text-center text-[13px] text-muted">
          <a href="/privacy" className="text-brand underline-offset-2 hover:underline">
            Privacy
          </a>
        </p>
      </div>
    </div>
  );
}

/** "1 car" / "3 cars". */
export function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** "about 20 min" / "about 1 h 40 min". */
export function aboutMinutes(minutes: number): string {
  if (minutes < 60) return `about ${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `about ${h} h` : `about ${h} h ${m} min`;
}

export const primaryButton =
  'flex h-14 w-full items-center justify-center rounded-2xl bg-brand px-5 text-[17px] font-semibold text-white hover:bg-brand-dark focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/30 disabled:cursor-not-allowed disabled:opacity-60';

export const secondaryButton =
  'flex h-13 w-full items-center justify-center rounded-2xl border border-line-strong bg-white px-5 text-base font-semibold text-ink hover:bg-canvas focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/30 disabled:opacity-60';
