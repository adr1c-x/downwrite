/** Preferences chosen in the Settings dialog. Theme, tab layout and line numbers
    predate it and stay at the top level of the session for older recovery files. */
export interface Settings {
  /** Focus Mode keeps the line being edited in the middle of the window. */
  typewriter: boolean;
  /** Lines left visible above and below the current one in Focus Mode; null shows all. */
  linesAbove: number | null;
  linesBelow: number | null;
  /** Hiding the interface also takes the window full screen. */
  hideFullScreen: boolean;
  /** Look for a new version once each launch. */
  checkUpdatesOnLaunch: boolean;
}

export const defaultSettings: Settings = { typewriter: true, linesAbove: 3, linesBelow: 3, hideFullScreen: true, checkUpdatesOnLaunch: true };

export const MAX_FOCUS_LINES = 10;

const lines = (value: unknown, fallback: number | null) => {
  if (value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(MAX_FOCUS_LINES, Math.max(1, Math.round(value)));
};
const flag = (value: unknown, fallback: boolean) => typeof value === 'boolean' ? value : fallback;

/** Reads settings from a recovery session, keeping defaults for anything missing or malformed. */
export function normalizeSettings(raw: unknown): Settings {
  const value = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  return {
    typewriter: flag(value.typewriter, defaultSettings.typewriter),
    linesAbove: lines(value.linesAbove, defaultSettings.linesAbove),
    linesBelow: lines(value.linesBelow, defaultSettings.linesBelow),
    hideFullScreen: flag(value.hideFullScreen, defaultSettings.hideFullScreen),
    checkUpdatesOnLaunch: flag(value.checkUpdatesOnLaunch, defaultSettings.checkUpdatesOnLaunch),
  };
}

/** How far, in pixels from the middle of the current line, Focus Mode's fade reaches
    full transparency. The current line stays opaque and the fade runs over one line
    more than the count, so the last counted line still reads clearly (about a third
    of full ink at 3 lines) and the one after is a ghost. Null means no fade. */
export function fadeDistance(count: number | null, lineHeight: number) {
  if (count === null) return 100_000;
  return lineHeight / 2 + (count + 1) * lineHeight;
}
