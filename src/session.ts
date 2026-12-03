import { makeDocument } from './types';
import type { DocumentState } from './types';
import { welcome } from './welcome';

// Remove only the untouched sample shipped in v0.1. User edits and disk files stay intact.
export function restoreDocuments(documents: DocumentState[] = []): DocumentState[] {
  const restored = documents.filter(doc => !(doc.path === null && doc.name === 'Welcome.md' && doc.content === welcome && doc.savedContent === welcome))
    // Earlier versions stored verbatim Windows paths (\\?\C:\…); the backend now uses ordinary ones.
    .map(doc => doc.path && /^\\\\\?\\[A-Za-z]:/.test(doc.path) ? { ...doc, path: doc.path.slice(4) } : doc);
  return restored.length ? restored : [makeDocument()];
}
