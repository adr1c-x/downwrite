import { describe, expect, it } from 'vitest';
import { restoreDocuments } from './session';
import { makeDocument } from './types';
import { welcome } from './welcome';

describe('session migration', () => {
  it('replaces only the untouched built-in sample with a blank document', () => {
    const sample = makeDocument({ name: 'Welcome.md', content: welcome });
    const restored = restoreDocuments([sample]);
    expect(restored).toHaveLength(1);
    expect(restored[0].name).toBe('Untitled.md');
    expect(restored[0].content).toBe('');
  });

  it('converts verbatim Windows paths from earlier versions to ordinary ones', () => {
    const [drive, network] = restoreDocuments([
      makeDocument({ name: 'a.md', path: '\\\\?\\C:\\Notes\\a.md' }),
      makeDocument({ name: 'b.md', path: '\\\\?\\UNC\\server\\share\\b.md' }),
    ]);
    expect(drive.path).toBe('C:\\Notes\\a.md');
    expect(network.path).toBe('\\\\?\\UNC\\server\\share\\b.md');
  });

  it('retains edits, saved files, and other documents while removing the sample', () => {
    const sample = makeDocument({ name: 'Welcome.md', content: welcome });
    const edited = { ...sample, id: 'edited', content: `${welcome}\nMy notes`, mode: 'source' as const };
    const diskFile = { ...sample, id: 'disk', path: '/tmp/Welcome.md' };
    const notes = makeDocument({ name: 'Notes.md', content: 'User content' });
    expect(restoreDocuments([sample, edited, diskFile, notes])).toEqual([edited, diskFile, notes]);
    expect(restoreDocuments([edited])).toEqual([edited]);
  });
});
