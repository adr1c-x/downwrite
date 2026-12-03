// One history for both editors. A mode change is never an edit.
export class DocumentHistory {
  private entries: string[];
  private index = 0;
  private lastEdit = 0;
  private boundary = true;

  constructor(content: string) { this.entries = [content]; }
  get canUndo() { return this.index > 0; }
  get canRedo() { return this.index < this.entries.length - 1; }
  breakGroup() { this.boundary = true; }

  record(content: string, now = Date.now()) {
    if (content === this.entries[this.index]) return;
    const group = !this.boundary && now - this.lastEdit < 500 && this.index > 0 && !this.canRedo;
    this.entries = this.entries.slice(0, this.index + 1);
    if (group) this.entries[this.index] = content;
    else { this.entries.push(content); this.index++; }
    if (this.entries.length > 200) { this.entries.shift(); this.index--; }
    // Keep large documents from retaining hundreds of full-size copies.
    while (this.entries.length > 2 && this.entries.reduce((size, entry) => size + entry.length * 2, 0) > 20 * 1024 * 1024) {
      this.entries.shift(); this.index--;
    }
    this.lastEdit = now;
    this.boundary = false;
  }

  undo() { this.breakGroup(); return this.entries[this.index = Math.max(0, this.index - 1)]; }
  redo() { this.breakGroup(); return this.entries[this.index = Math.min(this.entries.length - 1, this.index + 1)]; }
}
