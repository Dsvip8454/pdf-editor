// Run in its own Node 24 process. Only DOM plumbing is stubbed. Uses shipped PDFium.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const [, , inputs, outputs] = process.argv;
mkdirSync(outputs,{recursive:true});
const elements=new Map();
function element(id) {
  if(!elements.has(id)) elements.set(id,{
    value:'All',style:{},dataset:{},parentElement:{style:{}},options:[],
    classList:{toggle(){},remove(){}},append(){},addEventListener(){},
    replaceChildren(...items){this.options=items},add(item){this.options.push(item)},
    get length(){return this.options.length},scrollTo(){},
    getContext(){return {putImageData(data){assert(data.pixels.length>0)}}},
  });
  return elements.get(id);
}
const ops=['left','right','up','down','grow','shrink','rotate','delete'].map(op=>{
  const button=element(op);button.dataset.op=op;return button;
});
globalThis.document={getElementById:element,createElement:element,querySelectorAll:()=>ops,
  querySelector:key=>key==='[data-op]'?ops[0]:element(key)};
globalThis.Option=class {constructor(text,value){Object.assign(this,{text,value})}};
globalThis.ImageData=class {constructor(pixels){this.pixels=pixels}};
globalThis.parent=new EventTarget();
globalThis.window=new EventTarget();
globalThis.addEventListener=()=>{};
globalThis.fetch=async url=>{
  assert.equal(url.protocol,'file:');
  return new Response(readFileSync(fileURLToPath(url)));
};
await import('../../public/assets/ik-objects-v2/editor-photo1.js');
const show=async name=>window.ikShow(new File([readFileSync(join(inputs,name+'.pdf'))],name+'.pdf'),0,1,1,0,0,0,0);
const select=kind=>{
  const target=element('list').options.find(o=>o.text.startsWith(kind+' '));
  assert.ok(target,kind);
  element('list').onchange({target});
};
await show('one');
const failures=[];
for(const op of ['up','down','right','left','grow','shrink','rotate','delete']){
  select('Image');
  assert.equal(element(op).disabled,false);
  const before=parseFloat(element('box').style.top);
  await element(op).onclick();
  const bytes=window.ikCurrent().bytes;
  assert.ok(bytes,element('status').textContent);
  writeFileSync(join(outputs,op+'.pdf'),bytes);
  const after=parseFloat(element('box').style.top);
  if(op==='up' && !(after<before) || op==='down' && !(after>before)) failures.push({op,before,after});
  await element('undo').onclick();
  assert.equal(window.ikCurrent().bytes,null);
  console.log(op,'save + undo OK');
}
select('Image');
await element('right').onclick();
select('Text');
await element('down').onclick();
writeFileSync(join(outputs,'combined.pdf'),window.ikCurrent().bytes);
await show('nested');
select('Image');
assert.ok(ops.every(op=>op.disabled));
assert.equal(window.ikCurrent().bytes,null);
await show('multi');
await element('next').onclick();
assert.equal(window.ikCurrent().page,1);
await element('prev').onclick();
assert.equal(window.ikCurrent().page,0);
for(const name of ['corrupted','protected']) await assert.rejects(show(name),/Cannot open PDF/);
console.log('nested guard, navigation, invalid and protected input OK');
assert.deepEqual(failures,[]);
for (const [name,count] of Object.entries({
  one:1,multi:4,mixed:3,'text-heavy':8,'image-heavy':6,annotations:1,
  form:1,scanned:1,unicode:1,large:150,links:1,attachments:1,nested:1,
})) {
  await show(name);
  for (let i=0;i<count;i++) {
    if(i)await element('next').onclick();
    assert.equal(window.ikCurrent().page,i);
    assert.equal(element('pageNo').textContent,(i+1)+' / '+count);
    assert.ok(element('canvas').width>0&&element('canvas').height>0);
    assert.equal(window.ikCurrent().bytes,null);
    assert.equal(element('undo').disabled,true);
  }
  console.log(name,count,'PDFium render and clean state PASS');
}
