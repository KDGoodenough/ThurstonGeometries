import {locate} from './atlas.js';

/** Stored colors are palette keys. Rendering styles live in render/palette.js. */
export function pointName(index) {
  let name = '';
  for (let n=index+1; n>0; n=Math.floor((n-1)/26)) name = String.fromCharCode(65+(n-1)%26) + name;
  return name;
}

/** One active scene per tab. Reloading can recover the current edit, but
 * changing geometry always starts a new history and a fresh set of points.
 * The former per-geometry localStorage records are left untouched.
 */
export class Points {
  constructor(model, colors, storage, fresh=false) {
    this.model = model;
    this.colors = colors;
    this.storage = storage;
    this.key = 'geometries.current-points.v2';
    this.undoStack = [];
    this.redoStack = [];
    this.examples = () => this.model.examples.map((p,id) => ({...p,id}));
    this.items = this.examples();
    this.persistent = Boolean(storage);
    if (fresh) { this.save(); return; }
    try {
      const raw = storage?.getItem(this.key);
      if (raw != null) {
        const {modelId, items:saved} = JSON.parse(raw);
        if (modelId !== model.id) { this.save(); return; }
        if (!Array.isArray(saved) || !saved.every(p => this.valid(p)) ||
            new Set(saved.map(p=>p.id)).size !== saved.length) throw Error('Invalid saved points');
        this.items = saved;
      }
    } catch { this.persistent = false; }
  }
  switchTo(model) {
    return model===this.model ? this : new Points(model,this.colors,this.storage,true);
  }
  // A new tiling of the same space keeps user edits and their history.
  // An untouched example scene can use the new cell's own starting points.
  retile(model) {
    if(model.id!==this.model.id) throw new RangeError('Expected the same space');
    const original=this.model.examples;
    const preset=this.items.length===original.length && this.items.every((p,i)=>
      p.id===i && p.color===original[i].color && model.samePoint(p.position,original[i].position));
    this.model=model;
    if(preset) {
      this.items=this.examples();
      this.save();
    }
    return preset;
  }
  valid(p) {
    return p && Number.isSafeInteger(p.id) && p.id >= 0 && this.model.pointValid(p.position)
      && (p.address===undefined || this.model.travel?.valid(p.address)) && this.colors.includes(p.color);
  }
  save() {
    try { if (this.persistent) this.storage.setItem(this.key, JSON.stringify({modelId:this.model.id,items:this.items})); }
    catch { this.persistent = false; }
  }
  commit(items) {
    this.undoStack.push(this.items);
    if (this.undoStack.length > 64) this.undoStack.shift();
    this.items = items;
    this.redoStack.length = 0;
    this.save();
  }
  findAt(position,address) {
    return this.items.find(p=>{
      const local=locate(this.model,p,address);
      return local && this.model.samePoint(local,position);
    });
  }
  add(position, color, address) {
    const id = (this.items.at(-1)?.id ?? -1) + 1;
    const p = {id, position, color};
    if(address!==undefined) p.address=address;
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
