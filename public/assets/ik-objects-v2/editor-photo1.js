import {init} from './index.browser.js'
const $=id=>document.getElementById(id), canvas=document.querySelector('canvas')
const say=t=>$('status').textContent=t
const check=x=>{if(!x)throw Error('PDF operation failed. Check file and permissions.');return x}
let fit=1,p,m,tmp,doc,page,ptr,idx=0,scale=1,w,h,objects=[],selected,history=[],bytes,canEdit
const mem=()=>m.HEAPU8
const alloc=n=>check(m._malloc(n))
const view=(Type,len)=>new Type(mem().buffer,tmp,len)
function open(data,i){
 const a=alloc(data.length)
 mem().set(data,a)
 const d=p.FPDF_LoadMemDocument(a,data.length,'')
 if(!d){m._free(a);throw Error('Cannot open PDF. Check for password or file damage.')}
 const q=p.FPDF_LoadPage(d,i)
 if(!q){p.FPDF_CloseDocument(d);m._free(a);throw Error('Cannot open page')}
 if(page)p.FPDF_ClosePage(page)
 if(doc){p.FPDF_CloseDocument(doc);m._free(ptr)}
 doc=d;page=q;ptr=a;bytes=data;idx=i;window.ikChanged?.()
 canEdit=!!(p.FPDF_GetDocPermissions(doc)&8)
 draw()
}
function draw(){
 objects=[];filter();canvas.width=0;$('save').disabled=true;$('undo').disabled=true
 const density=Math.min(1.5,Math.sqrt(15990000/(p.FPDF_GetPageWidth(page)*p.FPDF_GetPageHeight(page)))/scale);w=Math.round(p.FPDF_GetPageWidth(page)*scale*density)
 h=Math.round(p.FPDF_GetPageHeight(page)*scale*density)
 if(w<1||h<1||w*h>16000000)throw Error('Page too large. Zoom out.')
 const b=check(p.FPDFBitmap_Create(w,h,0))
 try{
 p.FPDFBitmap_FillRect(b,0,0,w,h,0xffffffff)
 p.FPDF_RenderPageBitmap(b,page,0,0,w,h,0,17)
 const start=p.FPDFBitmap_GetBuffer(b)
 canvas.width=w;canvas.height=h;canvas.parentElement.style.width=w/density+'px'
 canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(mem().buffer,start,w*h*4),w,h),0,0)
 }finally{p.FPDFBitmap_Destroy(b)}
 $('zoom').textContent=Math.round(scale/fit*100)+'%'
 $('pageNo').textContent=(idx+1)+' / '+p.FPDF_GetPageCount(doc)
 $('save').disabled=!canEdit
 $('undo').disabled=!history.length
 scan()
}
const transform=([a,b,c,d,e,f],[x,y])=>[a*x+c*y+e,b*x+d*y+f]
function scan(){
 objects=[]
 let visited=0
 function walk(form,chain){
 const count=form?p.FPDFFormObj_CountObjects(form):p.FPDFPage_CountObjects(page)
 if(count<0||chain.length>24)throw Error('Cannot read object tree')
 for(let i=0;i<count;i++){
 if(++visited>50000)throw Error('Too many page objects')
 const o=check(form?p.FPDFFormObj_GetObject(form,i):p.FPDFPage_GetObject(page,i))
 const type=p.FPDFPageObj_GetType(o)
 if(type===5){
 check(p.FPDFPageObj_GetMatrix(o,tmp))
 walk(o,[[...view(Float32Array,6)],...chain]);continue
 }
 const kind=['','Text','Shape','Image','Shading'][type]
 if(!kind||!p.FPDFPageObj_GetBounds(o,tmp,tmp+4,tmp+8,tmp+12))continue
 const [l,b,r,t]=view(Float32Array,4)
 const points=[[l,b],[l,t],[r,b],[r,t]].map(pt=>{
 const [x,y]=chain.reduce((v,a)=>transform(a,v),pt)
 check(p.FPDF_PageToDevice(page,0,0,w,h,0,x,y,tmp,tmp+4))
 return [...view(Int32Array,2)]
 })
 const xs=points.map(v=>v[0]),ys=points.map(v=>v[1])
 objects.push({o,slot:i,kind,nested:!!chain.length,l,b,r,t,x:Math.min(...xs),y:Math.min(...ys),X:Math.max(...xs),Y:Math.max(...ys)})
 }}
 walk(0,[]);filter()
}
function filter(){
 const type=$('filter').value
 $('list').replaceChildren(new Option('Select object',''))
 objects.forEach((v,i)=>{
 v.match=type==='All'||type===v.kind
 if(v.match)$('list').add(new Option(v.kind+' '+(i+1)+(v.nested?' · nested':''),i))
 })
 select('')
 say(($('list').length-1)+' objects'+(canEdit?'':' · view only'))
}
function textMetrics(v){
 if(!v.metrics){
   const basic=Math.max(1,v.t-v.b)
   let size=basic,baseline=v.b,horizontal=true
   if(p.FPDFPageObj_GetMatrix(v.o,tmp)){
     const [a,b,c,d,e,f]=view(Float32Array,6)
     baseline=f
     horizontal=Math.abs(b)<=0.03*Math.abs(a)
     if(p.FPDFTextObj_GetFontSize(v.o,tmp)){
       const fs=Math.abs(view(Float32Array,1)[0])*Math.hypot(c,d)
       if(fs>0 && Number.isFinite(fs))size=Math.min(Math.max(fs,basic),Math.max(18,basic*3))
     }
   }
   v.metrics={size,baseline,horizontal}
 }
 return v.metrics
}
function unionLine(seed,parts){
 if(parts.length<2)return seed
 const result={...seed,anchor:seed,parts}
 for(const o of parts){
   for(const k of ['x','y','l','b'])result[k]=Math.min(result[k],o[k])
   for(const k of ['X','Y','r','t'])result[k]=Math.max(result[k],o[k])
 }
 return result
}
function textLine(seed){
 if(!seed||seed.kind!=='Text'||seed.nested)return seed
 const a=textMetrics(seed)
 if(!a.horizontal)return seed
 const candidates=objects.filter(v=>{
   if(v.kind!=='Text'||v.nested)return false
   const b=textMetrics(v)
   const em=Math.max(a.size,b.size)
   if(!b.horizontal||Math.min(a.size,b.size)<em*.52)return false
   const overlap=Math.min(v.t,seed.t)-Math.max(v.b,seed.b)
   return Math.abs(a.baseline-b.baseline)<=.22*em &&
     (overlap>=-.15*em && Math.abs((v.t+v.b-seed.t-seed.b)/2)<=.80*em)
 }).sort((a,b)=>a.l-b.l)
 let run=[],end=-Infinity
 for(const v of candidates){
   if(v.l-end>Math.max(1,.86*Math.min(a.size,textMetrics(v).size))){
     if(run.includes(seed))break
     run=[];end=-Infinity
   }
   run.push(v);end=Math.max(end,v.r)
 }
 return run.includes(seed)?unionLine(seed,run):seed
}
const partsOf=v=>v.parts||[v]
const canMove=v=>v&&(v.kind==='Image'||v.kind==='Text')&&!v.nested&&canEdit&&!objects.some(a=>a.kind==='Shading'&&!a.nested)

function select(i,group=null){
 $('list').value=i
 const v=selected=group||objects[i]
 $('box').hidden=!v;globalThis.photoControls?.(v)
 if(v)Object.assign($('box').style,{left:v.x/w*100+'%',top:v.y/h*100+'%',width:(v.X-v.x)/w*100+'%',height:(v.Y-v.y)/h*100+'%'})
 document.querySelectorAll('[data-op]').forEach(el=>el.disabled=!canEdit||!v||(v.parts&&!['left','right','up','down'].includes(el.dataset.op))||v.nested||v.kind==='Shading'||objects.some(a=>a.kind==='Shading'&&!a.nested))
 $('replace').disabled=!v||v.kind!=='Image'||document.querySelector('[data-op]').disabled
 if(v)say((v.parts?'Text line · '+v.parts.length:v.kind)+(document.querySelector('[data-op]').disabled?' · read only':' selected'))
}
function serialize(){
 const writer=check(p.PDFiumExt_OpenFileWriter())
 try{
 check(p.PDFiumExt_SaveAsCopy(doc,writer))
 const n=check(p.PDFiumExt_GetFileWriterSize(writer)),buf=alloc(n)
 try{check(p.PDFiumExt_GetFileWriterData(writer,buf,n));return mem().slice(buf,buf+n)}
 finally{m._free(buf)}
 }finally{p.PDFiumExt_CloseFileWriter(writer)}
}
function resizePhoto(v,frame,crop){
 if(!canMove(v)||v.kind!=='Image')throw Error('Read only')
 const [left,top,right,bottom]=frame
 const point=(x,y)=>{check(p.FPDF_DeviceToPage(page,0,0,w,h,0,x,y,tmp,tmp+8));return [...view(Float64Array,2)]}
 const [a,b]=point(0,0),[c,d]=point(w,0)
 const vertical=Math.abs(d-b)>Math.abs(c-a)
 const fx=vertical?[top,bottom]:[left,right],fy=vertical?[left,right]:[top,bottom]
 const sx=fx[1]-fx[0],sy=fy[1]-fy[0]
 const [ex,ey]=point(0,h)
 const x=v.l+(v.r-v.l)*((vertical?ex:c)>a?fx[0]:1-fx[1])
 const y=v.b+(v.t-v.b)*((vertical?d:ey)>b?fy[0]:1-fy[1])
 if(!(sx>0&&sy>0))throw Error('Invalid bounds')
 if(!crop){
   p.FPDFPageObj_Transform(v.o,sx,0,0,sy,x-sx*v.l,y-sy*v.b)
   return
 }
 check(p.FPDFPageObj_GetMatrix(v.o,tmp))
 const [A,B,C,D]=view(Float32Array,6)
 if(Math.abs(B)>.001||Math.abs(C)>.001||A<=0||D<=0||vertical||c<a||ey>b)throw Error('Crop requires an upright image and page')
 check(p.FPDFImageObj_GetImagePixelSize(v.o,tmp,tmp+4))
 const [W,H]=view(Uint32Array,2)
 if(!W||!H||W*H>12000000)throw Error('Crop supports up to 12 megapixels')
 const set=(o,matrix)=>{view(Float32Array,6).set(matrix);check(p.FPDFPageObj_SetMatrix(o,tmp))}
 set(v.o,[W,0,0,H,0,0])
 const bmp=check(p.FPDFImageObj_GetRenderedBitmap(doc,page,v.o))
 try{
   const width=p.FPDFBitmap_GetWidth(bmp),height=p.FPDFBitmap_GetHeight(bmp)
   const stride=p.FPDFBitmap_GetStride(bmp),format=p.FPDFBitmap_GetFormat(bmp)
   if(![3,4].includes(format))throw Error('Unsupported image format')
   const l=Math.max(0,Math.round(width*left)),t=Math.max(0,Math.round(height*top))
   const cw=Math.min(width,Math.round(width*right))-l,ch=Math.min(height,Math.round(height*bottom))-t
   if(cw<1||ch<1)throw Error('Crop area too small')
   const out=check(p.FPDFBitmap_Create(cw,ch,format===4?1:0))
   try{
     const src=p.FPDFBitmap_GetBuffer(bmp),dst=p.FPDFBitmap_GetBuffer(out),step=p.FPDFBitmap_GetStride(out)
     for(let n=0;n<ch;n++){
       const start=src+(t+n)*stride+l*4
       mem().copyWithin(dst+n*step,start,start+cw*4)
     }
     let obj=check(p.FPDFPageObj_NewImageObj(doc))
     try{
       check(p.FPDFImageObj_SetBitmap(0,0,obj,out))
       set(obj,[(v.r-v.l)*sx,0,0,(v.t-v.b)*sy,x,y])
       check(p.FPDFPage_RemoveObject(page,v.o));p.FPDFPageObj_Destroy(v.o)
       check(p.FPDFPage_InsertObjectAtIndex(page,obj,v.slot));obj=0
     }finally{if(obj)p.FPDFPageObj_Destroy(obj)}
   }finally{p.FPDFBitmap_Destroy(out)}
 }finally{p.FPDFBitmap_Destroy(bmp)}
}
function replaceImage(v,image){
 const {width,height}=image
 if(!width||!height||width*height>12000000)throw Error('Choose an image under 12 megapixels.')
 const c=document.createElement('canvas')
 c.width=width;c.height=height
 const ctx=c.getContext('2d')
 ctx.drawImage(image,0,0)
 const rgba=ctx.getImageData(0,0,width,height).data
 for(let k=0;k<rgba.length;k+=4){
   const r=rgba[k];rgba[k]=rgba[k+2];rgba[k+2]=r
 }
 const bmp=check(p.FPDFBitmap_Create(width,height,1))
 let obj=0
 try{
   mem().set(rgba,p.FPDFBitmap_GetBuffer(bmp))
   obj=check(p.FPDFPageObj_NewImageObj(doc))
   check(p.FPDFImageObj_SetBitmap(0,0,obj,bmp))
   check(p.FPDFPageObj_GetMatrix(v.o,tmp))
   check(p.FPDFPageObj_SetMatrix(obj,tmp))
   check(p.FPDFPage_RemoveObject(page,v.o))
   p.FPDFPageObj_Destroy(v.o)
   check(p.FPDFPage_InsertObjectAtIndex(page,obj,v.slot))
   obj=0
 }finally{
   if(obj)p.FPDFPageObj_Destroy(obj)
   p.FPDFBitmap_Destroy(bmp)
 }
}
// Render the small affected area once per drag. All visibility changes
// are confined to a disposable PDFium document sharing the input bytes.
function splitImage(v){
 const x=Math.max(0,v.x-2),y=Math.max(0,v.y-2)
 const width=Math.min(w,v.X+2)-x,height=Math.min(h,v.Y+2)-y
 check(width>0&&height>0)
 const copy=check(p.FPDF_LoadMemDocument(ptr,bytes.length,''))
 let q=0
 try{
   q=check(p.FPDF_LoadPage(copy,idx))
   const slots=new Set(partsOf(v).map(o=>o.slot))
   const items=[...slots].map(n=>check(p.FPDFPage_GetObject(q,n)))
   for(const item of items)check(p.FPDFPageObj_GetType(item)===(v.kind==='Text'?1:3))
   function tile(alpha){
     const bitmap=check(p.FPDFBitmap_Create(width,height,alpha?1:0))
     try{
       p.FPDFBitmap_FillRect(bitmap,0,0,width,height,alpha?0:0xffffffff)
       p.FPDF_RenderPageBitmap(bitmap,q,-x,-y,w,h,0,alpha?16:17)
       const start=p.FPDFBitmap_GetBuffer(bitmap)
       return new ImageData(new Uint8ClampedArray(mem().buffer,start,width*height*4).slice(),width,height)
     }finally{p.FPDFBitmap_Destroy(bitmap)}
   }
   for(const item of items)check(p.FPDFPageObj_SetIsActive(item,false))
   const background=tile(false)
   for(const item of items)check(p.FPDFPageObj_SetIsActive(item,true))
   const count=p.FPDFPage_CountObjects(q)
   for(let n=0;n<count;n++){
     if(!slots.has(n))check(p.FPDFPageObj_SetIsActive(check(p.FPDFPage_GetObject(q,n)),false))
   }
   return {x,y,width,height,background,layer:tile(true)}
 }finally{
   if(q)p.FPDF_ClosePage(q)
   p.FPDF_CloseDocument(copy)
 }
}
function edit(op,image){
 const v=selected,i=objects.indexOf(v?.anchor||v)
 const slots=v?.parts?.map(o=>o.slot)
 if(slots&&!['drag','left','right','up','down'].includes(op))return
 if(!v)return
 const old=bytes
 try{
 if(op==='resizePhoto'||op==='cropPhoto')resizePhoto(v,image,op==='cropPhoto')
 else if(op==='drag'){
 const point=(x,y)=>{check(p.FPDF_DeviceToPage(page,0,0,w,h,0,x,y,tmp,tmp+8));return [...view(Float64Array,2)]}
 const [x,y]=point(0,0),[u,z]=point(...image)
 for(const part of partsOf(v))p.FPDFPageObj_Transform(part.o,1,0,0,1,u-x,z-y)
 }else if(op==='rotate'){
 const x=(v.l+v.r)/2,y=(v.b+v.t)/2
 p.FPDFPageObj_Transform(v.o,0,-1,1,0,x-y,y+x)
 }else if(op==='replace')replaceImage(v,image)
 else if(op==='delete'){check(p.FPDFPage_RemoveObject(page,v.o));p.FPDFPageObj_Destroy(v.o)}
 else{
 const s=op==='grow'?1.1:op==='shrink'?1/1.1:1
 const [dx,dy]=({left:[-5,0],right:[5,0],up:[0,-5],down:[0,5]})[op]||[0,0]
 const point=(x,y)=>{check(p.FPDF_DeviceToPage(page,0,0,w,h,0,x,y,tmp,tmp+8));return [...view(Float64Array,2)]}
 const [x,y]=point(0,0),[u,z]=point(dx*150,dy*150)
 for(const part of partsOf(v))p.FPDFPageObj_Transform(part.o,s,0,0,s,(u-x)*scale/100+(1-s)*(v.l+v.r)/2,(z-y)*scale/100+(1-s)*(v.b+v.t)/2)
 }
 check(p.FPDFPage_GenerateContent(page))
 open(serialize(),idx)
 history.push([old,idx]);if(history.length>5)history.shift()
 $('undo').disabled=false
 if(op!=='delete'&&objects[i]?.kind===v.kind){
   const moved=slots&&objects.filter(o=>!o.nested&&o.kind==='Text'&&slots.includes(o.slot))
   if(!slots)select(i)
   else if(moved.length===slots.length&&moved.includes(objects[i]))select(i,unionLine(objects[i],moved))
 }
 }catch(e){open(old,idx);throw e}
}
const safe=fn=>async e=>{try{await fn(e)}catch(err){say(err.message)}}
select('')
const source = new Promise(resolve => {
 function receive(e){
  if(e.origin!==window.origin||e.source!==parent||!(e.data?.file instanceof File))return
  removeEventListener('message',receive)
  resolve(e.data)
 }
 addEventListener('message',receive)
})
try{
 p=await init({wasmBinary:new Uint8Array(await (await fetch(new URL('./pdfium.wasm',import.meta.url))).arrayBuffer())})
 m=p.pdfium;p.PDFiumExt_Init();tmp=alloc(32)
 $('filter').onchange=filter
 $('list').onchange=e=>select(e.target.value)
 let drag=null
 const box=$('box'),cropBtn=$('crop'),cancelBtn=$('cancelCrop')
 let crop=null,gesture=null
 const full=()=>[0,0,1,1]
 function paint(v,[l,t,r,b]){
   const W=v.X-v.x,H=v.Y-v.y
   Object.assign(box.style,{left:(v.x+l*W)/w*100+'%',top:(v.y+t*H)/h*100+'%',width:(r-l)*W/w*100+'%',height:(b-t)*H/h*100+'%'})
 }
 function finish(commit){
   const g=gesture
   if(!g)return
   gesture=null
   if(g.handle.hasPointerCapture(g.id))g.handle.releasePointerCapture(g.id)
   g.ghost?.remove()
   if(g.original && page===g.page)canvas.getContext('2d').putImageData(g.original,g.x,g.y)
   if(selected!==g.v)return
   paint(g.v,g.start)
   if(!commit||!g.next)return
   if(crop){crop=g.next;paint(g.v,crop);return}
   safe(()=>edit('resizePhoto',g.next))()
 }
 globalThis.photoControls=v=>{
   finish(false);crop=null
   const show=v?.kind==='Image'&&canMove(v)
   box.classList.toggle('photo',!!show);box.classList.remove('cropping')
   cropBtn.hidden=!show;cropBtn.textContent='Crop';cancelBtn.hidden=true
 }
 function cancelCrop(){
   finish(false)
   if(crop&&selected){paint(selected,full());globalThis.photoControls(selected);say('Image selected')}
 }
 cropBtn.onclick=safe(()=>{
   if(!selected||gesture)return
   if(crop){
     if(crop.some((n,k)=>n!==full()[k]))edit('cropPhoto',crop)
     else cancelCrop()
     return
   }
   crop=full();box.classList.add('cropping');cropBtn.textContent='Apply';cancelBtn.hidden=false
   say('Drag blue handles inward')
 })
 cancelBtn.onclick=cancelCrop
 window.addEventListener('keydown',e=>{if(e.key==='Escape')cancelCrop()})
 window.addEventListener('blur',()=>finish(false))
 for(const dir of ['nw','n','ne','w','e','sw','s','se']){
   const handle=document.createElement('span')
   handle.dataset.edge=dir
   Object.assign(handle.style,{cursor:dir+'-resize',left:dir.includes('w')?'0%':dir.includes('e')?'100%':'50%',top:dir.includes('n')?'0%':dir.includes('s')?'100%':'50%'})
   box.append(handle)
   handle.onpointerdown=e=>{
     if(!e.isPrimary||e.button||gesture||drag||!canMove(selected))return
     e.preventDefault();e.stopPropagation()
     const v=selected,rect=canvas.getBoundingClientRect()
     handle.setPointerCapture(e.pointerId)
     gesture={handle,id:e.pointerId,v,start:crop||full(),page,sx:e.clientX,sy:e.clientY,W:(v.X-v.x)*rect.width/w,H:(v.Y-v.y)*rect.height/h}
   }
   handle.onpointermove=e=>{
     const g=gesture
     if(!g||g.id!==e.pointerId||g.handle!==handle)return
     const dx=(e.clientX-g.sx)/g.W,dy=(e.clientY-g.sy)/g.H
     if(!g.next&&Math.hypot(e.clientX-g.sx,e.clientY-g.sy)<2)return
     const v=g.v,mx=Math.min(1,6/g.W),my=Math.min(1,6/g.H)
     let [l,t,r,b]=g.start
     if(dir.includes('w'))l=Math.min(r-mx,Math.max(crop?0:-v.x/(v.X-v.x),l+dx))
     if(dir.includes('e'))r=Math.max(l+mx,Math.min(crop?1:(w-v.x)/(v.X-v.x),r+dx))
     if(dir.includes('n'))t=Math.min(b-my,Math.max(crop?0:-v.y/(v.Y-v.y),t+dy))
     if(dir.includes('s'))b=Math.max(t+my,Math.min(crop?1:(h-v.y)/(v.Y-v.y),b+dy))
     if(!crop&&!g.ghost)try{
       const tile=splitImage(v),ctx=canvas.getContext('2d'),ghost=document.createElement('canvas')
       ghost.width=tile.width;ghost.height=tile.height
       ghost.getContext('2d').putImageData(tile.layer,0,0)
       const W=v.X-v.x,H=v.Y-v.y
       Object.assign(ghost.style,{position:'absolute',pointerEvents:'none',left:(tile.x-v.x)*100/W+'%',top:(tile.y-v.y)*100/H+'%',width:tile.width*100/W+'%',height:tile.height*100/H+'%'})
       g.x=tile.x;g.y=tile.y;g.original=ctx.getImageData(g.x,g.y,tile.width,tile.height)
       g.ghost=ghost;box.append(ghost);ctx.putImageData(tile.background,g.x,g.y)
     }catch(err){finish(false);say(err.message);return}
     g.next=[l,t,r,b];paint(v,g.next)
   }
   handle.onpointerup=e=>{if(gesture?.id===e.pointerId)finish(true)}
   handle.onpointercancel=handle.onlostpointercapture=e=>{if(gesture?.id===e.pointerId)finish(false)}
 }
 canvas.addEventListener('pointerdown',e=>{if(crop||gesture){e.preventDefault();e.stopImmediatePropagation()}},true)

 function locate(e){
   const r=canvas.getBoundingClientRect()
   const x=(e.clientX-r.left)*w/r.width,y=(e.clientY-r.top)*h/r.height
   const contains=v=>v.match&&x>=v.x-3&&x<=v.X+3&&y>=v.y-3&&y<=v.Y+3
   if(!e.shiftKey&&selected?.parts&&contains(selected))return selected
   if(selected?.kind==='Image'&&contains(selected)&&!$('replace').disabled&&$('filter').value!=='All')return selected
   return objects.filter(contains).sort((a,b)=>Number(b.kind==='Text'&&!b.nested)-Number(a.kind==='Text'&&!a.nested)||(a.X-a.x)*(a.Y-a.y)-(b.X-b.x)*(b.Y-b.y))[0]
 }
 function clearDrag(){
   const d=drag;drag=null
   if(!d)return
   if(d.original&&d.page===page&&objects.includes(d.item.anchor||d.item)){
     canvas.getContext('2d').putImageData(d.original,d.left,d.top)
   }
   $('box').style.background=''
   d.ghost?.remove()
   $('box').style.transform=''
   canvas.style.cursor='grab'
   if(canvas.hasPointerCapture(d.id))canvas.releasePointerCapture(d.id)
 }
 function offset(e){
   const r=canvas.getBoundingClientRect(),v=drag.item
   const clamp=(n,a,b)=>Math.min(Math.max(0,b),Math.max(Math.min(0,a),n))
   return [clamp(Math.round((e.clientX-r.left-drag.x)*w/r.width),-v.x,w-v.X),
           clamp(Math.round((e.clientY-r.top-drag.y)*h/r.height),-v.y,h-v.Y)]
 }
 canvas.onpointerdown=e=>{
   if(!e.isPrimary||e.button!==0||drag)return
   const hit=locate(e)
   const v=hit?.parts||e.shiftKey||!canMove(hit)?hit:textLine(hit)
   select(v?objects.indexOf(v.anchor||v):'',v)
   if(!canMove(v)||e.pointerType==='touch')return
   e.preventDefault()
   canvas.tabIndex=-1;canvas.focus({preventScroll:true})
   const r=canvas.getBoundingClientRect()
   canvas.setPointerCapture(e.pointerId)
   drag={id:e.pointerId,item:v,x:e.clientX-r.left,y:e.clientY-r.top}
   canvas.style.cursor='grabbing'
 }
 canvas.onpointermove=e=>{
   if(!drag){
     const v=locate(e)
     canvas.style.cursor=canMove(v)?'grab':v?'pointer':'default'
     return
   }
   if(e.pointerId!==drag.id)return
   if(selected!==drag.item)return clearDrag()
   const [dx,dy]=offset(e),v=drag.item,r=canvas.getBoundingClientRect()
   if(!drag.ghost){
     if(Math.hypot(dx*r.width/w,dy*r.height/h)<3)return
     try{
       const {x,y,width,height,background,layer}=splitImage(v)
       const ctx=canvas.getContext('2d')
       const ghost=document.createElement('canvas')
       ghost.width=width;ghost.height=height
       ghost.getContext('2d').putImageData(layer,0,0)
       ghost.style.cssText='position:absolute;display:block;pointer-events:none'
       const sx=Math.max(1,v.X-v.x),sy=Math.max(1,v.Y-v.y)
       Object.assign(ghost.style,{left:(x-v.x)*100/sx+'%',top:(y-v.y)*100/sy+'%',width:width*100/sx+'%',height:height*100/sy+'%'})
       drag.original=ctx.getImageData(x,y,width,height)
       drag.left=x;drag.top=y;drag.page=page
       drag.ghost=ghost
       $('box').append(ghost)
       $('box').style.background='transparent'
       ctx.putImageData(background,x,y)
     }catch(err){
       clearDrag()
       say('Cannot preview this object. Use the move arrows.')
       return
     }

   }
   $('box').style.transform='translate('+(dx*r.width/w)+'px,'+(dy*r.height/h)+'px)'
 }
 canvas.onpointerup=safe(e=>{
   if(!drag||drag.id!==e.pointerId)return
   const [dx,dy]=offset(e)
   const commit=drag.ghost&&selected===drag.item&&canMove(selected)&&(dx||dy)
   clearDrag()
   if(commit){
     const main=document.querySelector('main')
     const {scrollTop,scrollLeft}=main
     try{edit('drag',[dx,dy])}finally{main.scrollTo(scrollLeft,scrollTop)}
   }
 })
 canvas.onpointercancel=canvas.onlostpointercapture=e=>{if(drag?.id===e.pointerId)clearDrag()}
 window.addEventListener('blur',clearDrag)
 window.addEventListener('keydown',e=>{if(e.key==='Escape'&&drag){e.preventDefault();clearDrag()}})
 for(const el of document.querySelectorAll('[data-op]'))el.onclick=safe(()=>edit(el.dataset.op))
 $('replace').onclick=()=>$('upload').click()
 $('upload').onchange=safe(async e=>{
 const f=e.target.files[0],v=selected
 e.target.value=''
 if(!f||!v||$('replace').disabled)return
 if(!['image/png','image/jpeg'].includes(f.type))throw Error('Choose PNG or JPEG.')
 const image=await createImageBitmap(f)
 try{if(v===selected&&!$('replace').disabled)edit('replace',image)}
 finally{image.close()}
 })
 $('scan').onclick=safe(()=>page&&scan())
 for(const [id,d] of [['prev',-1],['next',1]])$(id).onclick=safe(()=>{if(doc&&idx+d>=0&&idx+d<p.FPDF_GetPageCount(doc))open(bytes,idx+d)})
 for(const [id,d] of [['minus',-.25],['plus',.25]])$(id).onclick=safe(()=>{if(page){scale=Math.max(.5*fit,Math.min(4*fit,scale+d*fit));draw()}})
 $('undo').onclick=safe(()=>{
   if(!history.length)return
   const previous=history[history.length-1]
   open(...previous)
   history.pop()
   $('undo').disabled=!history.length
 })
 $('save').onclick=()=>{
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}))
 link.download='imageskart-edited.pdf';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000)
 }
 let original,currentFile
 const main=document.querySelector('main')
 window.ikCurrent=()=>({page:idx,bytes:bytes!==original?bytes:null,zoom:scale/fit,x:main.scrollLeft,y:main.scrollTop})
 window.ikChanged=()=>parent.dispatchEvent(new CustomEvent('ik-object-update',{detail:bytes!==original}))
 window.ikShow=async(file,index,z,width,x,y,px,py)=>{
   clearDrag()
   const reuse=currentFile===file && original===bytes && page && idx===index
   const data=reuse?original:new Uint8Array(await file.arrayBuffer())
   const prev=scale
   fit=width
   scale=z*fit
   main.style.padding=py+'px '+px+'px'
   history=[]
   $('undo').disabled=true
   currentFile=null
   if(!reuse){original=data;open(data,index)}
   else if(Math.abs(prev-scale)>.0001)draw()
   else select('')
   if(!canvas.width)throw Error('Render failed')
   currentFile=file
   main.scrollTo(x,y)
 }
}catch(e){say('Engine failed to load. Check WebAssembly and file hosting.');console.error(e)}
