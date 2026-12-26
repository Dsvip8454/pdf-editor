import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { bindNavigation } from '../../components/Tools/editorNavigation.ts';
import { deliveredCurrentCopy } from '../../components/Tools/objectSave.ts';

class View extends EventTarget {
  dataset: Record<string, string> = {};
  scrollTop = 20;
  scrollLeft = 15;
  scrollHeight = 600;
  clientHeight = 150;
  id: number | null = null;
  setPointerCapture(id: number) { this.id = id; }
  hasPointerCapture(id: number) { return this.id === id; }
  releasePointerCapture() { this.id = null; }
  pointer(name: string, x = 50, y = 50, id = 1) {
    this.dispatchEvent(Object.assign(new Event(name), {clientX:x, clientY:y, pointerId:id, button:0}));
  }
}
const frames = new Map<number, FrameRequestCallback>();
let handle = 0;
Object.assign(globalThis, {
  window:new EventTarget(),
  requestAnimationFrame: (fn: FrameRequestCallback) => { frames.set(++handle,fn); return handle; },
  cancelAnimationFrame: (id: number) => frames.delete(id),
});
function mount(view: View, mode: 'hand' | 'auto') {
  const dispose = bindNavigation(view as unknown as HTMLElement, mode, () => dispose());
  return dispose;
}
test('IK-01 hand pan, non-owner pointer, repeated release into edit mode', () => {
  const v = new View();
  for (let i=0;i<25;i++) {
    const dispose = mount(v,'hand');
    const top = v.scrollTop;
    v.pointer('pointerdown');
    v.pointer('pointermove',0,0,2);
    assert.equal(v.scrollTop,top);
    v.pointer('pointermove',40,30);
    assert.equal(v.scrollTop,top+20);
    dispose();
    assert.equal(v.id,null);
    v.pointer('pointermove',0,0);
    assert.equal(v.scrollTop,top+20);
    assert.equal(v.dataset.navigation,undefined);
  }
});
test('IK-02 cancel and lost capture release the drag', () => {
  for (const name of ['pointercancel','lostpointercapture','pointerup']) {
    const v = new View(), dispose = mount(v,'hand');
    v.pointer('pointerdown');
    v.pointer(name);
    v.pointer('pointermove',1,1);
    assert.equal(v.scrollTop,20);
    assert.equal(v.id,null);
    dispose();
  }
});
test('IK-03 auto scroll cleanup on Hand switch, Escape and blur', () => {
  const v = new View();
  const dispose = mount(v,'auto');
  frames.get(handle)!(performance.now()+50);
  frames.delete(handle-1);
  assert.ok(v.scrollTop>20);
  dispose();
  mount(v,'hand');
  assert.equal(frames.size,0);
  window.dispatchEvent(Object.assign(new Event('keydown'),{key:'Escape'}));
  assert.equal(v.dataset.navigation,undefined);
  mount(v,'auto');
  window.dispatchEvent(new Event('blur'));
  assert.equal(frames.size,0);
});
test('IK-04 auto stops at bottom, wheel or manual pointer', () => {
  for (const name of ['bottom','wheel','pointerdown']) {
    const v = new View();
    v.scrollTop=449;
    mount(v,'auto');
    if (name==='bottom') frames.get(handle)!(performance.now()+60);
    else v.pointer(name);
    assert.equal(frames.size,0);
  }
});
test('IK-05 save can only release leave guard for the exact delivered revision', () => {
  const b = new Uint8Array([1]);
  assert.ok(deliveredCurrentCopy('delivered',1,1,b,{bytes:b}));
  assert.ok(deliveredCurrentCopy('delivered',1,1,null,{bytes:null}));
  assert.ok(!deliveredCurrentCopy('preview',1,1,b,{bytes:b}));
  assert.ok(!deliveredCurrentCopy('delivered',1,2,b,{bytes:b}));
  assert.ok(!deliveredCurrentCopy('delivered',1,1,b,{bytes:b.slice()}));
  assert.ok(!deliveredCurrentCopy('delivered',1,1,b,undefined));
});
test('IK-06 new ribbon labels are present in each runtime catalog', () => {
  const root='services/i18n/';
  const files=['en-US.ts',...readdirSync(root+'locales').filter(f=>f.endsWith('.ts')).map(f=>'locales/'+f)];
  assert.equal(files.length,22);
  for (const f of files) for (const key of ['editor.hand','editor.autoScroll']) {
    assert.equal(readFileSync(root+f,'utf8').split('"'+key+'"').length,2);
  }
});
test('IK-07 ribbon & search text contrast against raised surfaces', () => {
  const css=readFileSync('assets/design-tokens.css','utf8');
  const brightness=(hex:string)=>[0,2,4].reduce((sum,n,i)=>{
    const s=parseInt(hex.slice(n,n+2),16)/255;
    return sum+[.2126,.7152,.0722][i]*(s<=.04045?s/12.92:((s+.055)/1.055)**2.4);
  },.05);
  const values=(token:string)=>[...css.matchAll(new RegExp('--'+token+': #([0-9a-f]{6})','gi'))].map(m=>brightness(m[1]));
  const bg=values('surface-raised');
  assert.equal(bg.length,2);
  for (const fg of ['text-primary','text-secondary']) bg.forEach((v,i)=>{
    const w=values(fg)[i];
    assert.ok(Math.max(v/w,w/v)>=4.5);
  });
});
