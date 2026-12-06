import { describe, expect, it } from 'vitest';
import { defaultSettings, fadeDistance, normalizeSettings } from './settings';

describe('normalizeSettings', () => {
  it('uses the defaults for sessions from before Settings existed', () => {
    expect(normalizeSettings(undefined)).toEqual(defaultSettings);
    expect(normalizeSettings('nonsense')).toEqual(defaultSettings);
  });

  it('keeps valid choices, including showing all lines', () => {
    const settings = { typewriter: false, linesAbove: null, linesBelow: 7, hideFullScreen: false, checkUpdatesOnLaunch: false };
    expect(normalizeSettings(settings)).toEqual(settings);
  });

  it('clamps line counts and ignores values of the wrong type', () => {
    expect(normalizeSettings({ linesAbove: 0, linesBelow: 40, typewriter: 'yes' })).toEqual({ ...defaultSettings, linesAbove: 1, linesBelow: 10 });
    expect(normalizeSettings({ linesAbove: 2.6, linesBelow: Number.NaN })).toEqual({ ...defaultSettings, linesAbove: 3, linesBelow: 3 });
  });
});

describe('fadeDistance', () => {
  it('reaches transparency a line past the last visible one', () => {
    // Half of the current line, then three lines and one more to fade across.
    expect(fadeDistance(3, 28)).toBe(14 + 4 * 28);
  });

  it('shows everything when all lines are chosen', () => {
    expect(fadeDistance(null, 28)).toBeGreaterThan(10_000);
  });
});
