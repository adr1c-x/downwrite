import type { CSSProperties } from 'react';
import { fadeDistance } from './settings';
import type { Settings } from './settings';

/* Focus Mode: typewriter scrolling and the fade around the current line.
   The fade is a mask on the editor's scroll container (styles.css), centered on
   --focus-y. It changes only how text is painted, so every line stays clickable
   and selectable. */

/** Line height of Markdown source (SourceEditor.tsx). */
export const SOURCE_LINE = 26.25;
/** The visual editor's fade counts in a slightly longer unit: wrapped lines are 28px
    apart, but paragraphs add 14px between them, so a count reads about right both in
    long paragraphs and in short ones. Source has no paragraph spacing. */
export const VISUAL_FADE_LINE = 33;

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Scrolls so the middle of the caret sits in the middle of the scroller. Typing and
    moving with keys jump straight there, like a typewriter's carriage, and a glide
    started mid-typing would keep restarting and lag behind. A click glides to the
    new line, unless reduced motion is on. */
export function centerCaret(scroller: HTMLElement, caret: { top: number; bottom: number }, glide = false) {
  const box = scroller.getBoundingClientRect();
  const delta = (caret.top + caret.bottom) / 2 - (box.top + box.height / 2);
  if (Math.abs(delta) < 1) return;
  scroller.scrollTo({ top: scroller.scrollTop + delta, behavior: glide && !reducedMotion() ? 'smooth' : 'instant' });
}

/** Puts the fade's middle on the caret, for Focus Mode without typewriter scrolling. */
export function followCaret(region: HTMLElement, scroller: HTMLElement, caret: { top: number; bottom: number }) {
  const y = (caret.top + caret.bottom) / 2 - scroller.getBoundingClientRect().top;
  region.style.setProperty('--focus-y', `${Math.round(y)}px`);
}

/** The fade's extent for the editing area. --focus-y is left to followCaret, and the
    stylesheet falls back to the middle without it. */
export function fadeStyle(settings: Settings, lineHeight: number): CSSProperties {
  return {
    '--focus-half': `${lineHeight / 2}px`,
    '--focus-above': `${fadeDistance(settings.linesAbove, lineHeight)}px`,
    '--focus-below': `${fadeDistance(settings.linesBelow, lineHeight)}px`,
  } as CSSProperties;
}
