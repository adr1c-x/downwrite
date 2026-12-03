import { describe, expect, it } from 'vitest';
import { DocumentHistory } from './history';

describe('document history shared across editing modes', () => {
  it('groups typing and preserves the original snapshot', () => {
    const history = new DocumentHistory('original');
    history.record('first edit', 1000); history.record('continued typing', 1100);
    expect(history.undo()).toBe('original'); expect(history.redo()).toBe('continued typing');
  });
  it('keeps mode and save boundaries separate and discards redo after a new edit', () => {
    const history = new DocumentHistory('a'); history.record('b', 1000);
    history.breakGroup(); history.record('c', 1001);
    expect(history.undo()).toBe('b'); expect(history.undo()).toBe('a');
    history.record('d', 1002); expect(history.canRedo).toBe(false); expect(history.undo()).toBe('a');
  });
  it('does not create an edit for unchanged content and bounds retained history', () => {
    const history = new DocumentHistory(''); history.record(''); expect(history.canUndo).toBe(false);
    for (let i = 0; i < 250; i++) { history.breakGroup(); history.record(String(i)); }
    for (let i = 0; i < 300; i++) history.undo();
    expect(history.canUndo).toBe(false); expect(history.canRedo).toBe(true);
  });
});
