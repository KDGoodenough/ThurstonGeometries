/** Stored colors are palette keys. Rendering styles live in render/palette.js. */
export function pointName(index) {
  let name = '';
  for (let n=index+1; n>0; n=Math.floor((n-1)/26)) name = String.fromCharCode(65+(n-1)%26) + name;
  return name;
}

/** Geometry-specific, versioned data with bounded undo/redo history.
 * A stored empty array means the user chose an empty world.
 */
export class Points {
  constructor(model, colors, storage) {
    this.model = model;
    this.colors = colors;
    this.storage = storage;
    this.key = 'geometries.points.' + model.id;
    this.undoStack = [];
    this.redoStack = [];
    this.examples = () => model.examples.map((p,id) => ({...p,id}));
    this.items = this.examples();
    this.persistent = Boolean(storage);
    try {
      const raw = storage?.getItem(this.key);
      if (raw != null) {
        const saved = JSON.parse(raw);
        if (!Array.isArray(saved) || !saved.every(p => this.valid(p)) ||
            new Set(saved.map(p=>p.id)).size !== saved.length) throw Error('Invalid saved points');
        this.items = saved;
      }
    } catch { this.persistent = false; }
  }
  valid(p) {
    return p && Number.isSafeInteger(p.id) && p.id >= 0 && this.model.pointValid(p.position) && this.colors.includes(p.color);
  }
  save() {
    try { if (this.persistent) this.storage.setItem(this.key, JSON.stringify(this.items)); }
    catch { this.persistent = false; }
  }
  commit(items) {
    this.undoStack.push(this.items);
    if (this.undoStack.length > 64) this.undoStack.shift();
    this.items = items;
    this.redoStack.length = 0;
    this.save();
  }
  findAt(position) {
    return this.items.find(p => this.model.samePoint(p.position, position));
  }
  add(position, color) {
    const id = (this.items.at(-1)?.id ?? -1) + 1;
    const p = {id, position, color};
    if (!this.valid(p)) throw new RangeError('Point out of range');
    this.commit([...this.items,p]);
    return p;
  }
  remove(id) { this.commit(this.items.filter(p=>p.id !== id)); }
  clear() { if (this.items.length) this.commit([]); }
  reset() { this.commit(this.examples()); }
  travel(from, to) {
    if (!from.length) return false;
    to.push(this.items);
    this.items = from.pop();
    this.save();
    return true;
  }
  undo() { return this.travel(this.undoStack,this.redoStack); }
  redo() { return this.travel(this.redoStack,this.undoStack); }
}
