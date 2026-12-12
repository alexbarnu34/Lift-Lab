import type { ReactNode } from "react";

// Interface glyphs (24px grid, 1.75 stroke). Not brand logos: those come from the brand's own files.

function Glyph({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export const PlusIcon = () => <Glyph><path d="M12 5v14M5 12h14" /></Glyph>;
export const ChevronIcon = () => <Glyph><path d="m6 9 6 6 6-6" /></Glyph>;
export const CloseIcon = () => <Glyph><path d="M6 6l12 12M18 6 6 18" /></Glyph>;
export const SendIcon = () => <Glyph><path d="M5 12h13M13 6l6 6-6 6" /></Glyph>;
export const ReplyIcon = () => <Glyph><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 6 6v4" /></Glyph>;
export const ChatIcon = () => <Glyph><path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.2A8 8 0 1 1 20 12z" /></Glyph>;
export const LogOutIcon = () => <Glyph><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H4" /></Glyph>;
export const CopyIcon = () => <Glyph><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></Glyph>;
export const CheckIcon = () => <Glyph><path d="m5 12 5 5 9-10" /></Glyph>;
export const ExternalIcon = () => <Glyph><path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" /></Glyph>;

export const UsersIcon = () => (
  <Glyph><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14a6.5 6.5 0 0 1 3.5 6" /></Glyph>
);
export const EyeIcon = () => (
  <Glyph><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></Glyph>
);
export const SoundIcon = () => (
  <Glyph><path d="M9 18V5l11-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" /></Glyph>
);
export const StreamsIcon = () => <Glyph><path d="M3 17l5-5 4 4 8-9" /><path d="M14 7h6v6" /></Glyph>;
