import type { ReactNode } from "react";

// Interface glyphs. Kept few on purpose: only where a shape says more than a word (disclosure, close, send, reply).
// The four target glyphs are our own filled two-tone drawings, all in cobalt (dark and light), not a stock icon set.

function Stroke({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

function Duotone({ children }: { children: ReactNode }) {
  return <svg viewBox="0 0 32 32" aria-hidden="true">{children}</svg>;
}

export const ChevronIcon = () => <Stroke><path d="m6 9 6 6 6-6" /></Stroke>;
export const CloseIcon = () => <Stroke><path d="M6 6l12 12M18 6 6 18" /></Stroke>;
export const SendIcon = () => <Stroke><path d="M5 12h13M13 6l6 6-6 6" /></Stroke>;
export const ReplyIcon = () => <Stroke><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 6 6v4" /></Stroke>;
export const CopyIcon = () => <Stroke><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></Stroke>;
export const CheckIcon = () => <Stroke><path d="m5 12 5 5 9-10" /></Stroke>;

/** Two people: the one in front in cobalt, the one behind in a light cobalt tint. */
export const PeopleGlyph = () => (
  <Duotone>
    <circle className="glyph-base" cx="21" cy="10" r="4.5" />
    <path className="glyph-base" d="M13.5 26a7.5 7.5 0 0 1 15 0z" />
    <circle className="glyph-ink" cx="12" cy="11.5" r="5" />
    <path className="glyph-ink" d="M3 28a9 9 0 0 1 18 0z" />
  </Duotone>
);

/** A play triangle on a phone-shaped card: views of the campaign clips. */
export const ViewsGlyph = () => (
  <Duotone>
    <rect className="glyph-base" x="7" y="3" width="18" height="26" rx="4" />
    <path className="glyph-ink" d="M13 11.2v9.6a1 1 0 0 0 1.5.86l8-4.8a1 1 0 0 0 0-1.72l-8-4.8a1 1 0 0 0-1.5.86z" />
  </Duotone>
);

/** A sound wave: people making videos with the sound. */
export const SoundGlyph = () => (
  <Duotone>
    <rect className="glyph-base" x="3" y="12" width="4" height="8" rx="2" />
    <rect className="glyph-ink" x="9.5" y="6" width="4" height="20" rx="2" />
    <rect className="glyph-base" x="16" y="9" width="4" height="14" rx="2" />
    <rect className="glyph-ink" x="22.5" y="4" width="4" height="24" rx="2" />
  </Duotone>
);

/** Rising bars, the last one cobalt: extra streams. */
export const StreamsGlyph = () => (
  <Duotone>
    <rect className="glyph-base" x="4" y="18" width="6" height="10" rx="1.5" />
    <rect className="glyph-base" x="13" y="12" width="6" height="16" rx="1.5" />
    <rect className="glyph-ink" x="22" y="4" width="6" height="24" rx="1.5" />
  </Duotone>
);
