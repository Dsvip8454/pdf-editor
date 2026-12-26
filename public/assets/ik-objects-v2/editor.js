import {init} from './index.browser.js'
const $=id=>document.getElementById(id), canvas=document.querySelector('canvas')
const say=t=>$('status').textContent=t
const check=x=>{if(!x)throw Error('PDF operation failed. Check file and permissions.');return x}
let p,m,tmp,doc,page,ptr,idx=0,scale=1,w,h,objects=[],selected,history=[],bytes,canEdit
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
 doc=d;page=q;ptr=a;bytes=data;idx=i
 canEdit=!!(p.FPDF_GetDocPermissions(doc)&8)
 draw()
}
function draw(){
 objects=[];filter();canvas.width=0;$('save').disabled=true;$('undo').disabled=true
 w=Math.round(p.FPDF_GetPageWidth(page)*scale*1.5)
 h=Math.round(p.FPDF_GetPageHeight(page)*scale*1.5)
 if(w<1||h<1||w*h>16000000)throw Error('Page too large. Zoom out.')
 const b=check(p.FPDFBitmap_Create(w,h,0))
 try{
 p.FPDFBitmap_FillRect(b,0,0,w,h,0xffffffff)
 p.FPDF_RenderPageBitmap(b,page,0,0,w,h,0,17)
 const start=p.FPDFBitmap_GetBuffer(b)
 canvas.width=w;canvas.height=h;canvas.parentElement.style.width=w/1.5+'px'
 canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(mem().buffer,start,w*h*4),w,h),0,0)
 }finally{p.FPDFBitmap_Destroy(b)}
 $('zoom').textContent=Math.round(scale*100)+'%'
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
function select(i){
 $('list').value=i
 const v=selected=objects[i]
 $('box').hidden=!v
 if(v)Object.assign($('box').style,{left:v.x/w*100+'%',top:v.y/h*100+'%',width:(v.X-v.x)/w*100+'%',height:(v.Y-v.y)/h*100+'%'})
 document.querySelectorAll('[data-op]').forEach(el=>el.disabled=!canEdit||!v||v.nested||v.kind==='Shading'||objects.some(a=>a.kind==='Shading'&&!a.nested))
 $('replace').disabled=!v||v.kind!=='Image'||document.querySelector('[data-op]').disabled
 if(v)say(v.kind+(document.querySelector('[data-op]').disabled?' · read only':' selected'))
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
function edit(op,image){
 const v=selected,i=objects.indexOf(v)
 if(!v)return
 const old=bytes
 try{
 if(op==='rotate'){
 const x=(v.l+v.r)/2,y=(v.b+v.t)/2
 p.FPDFPageObj_Transform(v.o,0,-1,1,0,x-y,y+x)
 }else if(op==='replace')replaceImage(v,image)
 else if(op==='delete'){check(p.FPDFPage_RemoveObject(page,v.o));p.FPDFPageObj_Destroy(v.o)}
 else{
 const s=op==='grow'?1.1:op==='shrink'?1/1.1:1
 const [dx,dy]=({left:[-5,0],right:[5,0],up:[0,5],down:[0,-5]})[op]||[0,0]
 const point=(x,y)=>{check(p.FPDF_DeviceToPage(page,0,0,w,h,0,x,y,tmp,tmp+8));return [...view(Float64Array,2)]}
 const [x,y]=point(0,0),[u,z]=point(dx*150,dy*150)
 p.FPDFPageObj_Transform(v.o,s,0,0,s,(u-x)*scale/100+(1-s)*(v.l+v.r)/2,(z-y)*scale/100+(1-s)*(v.b+v.t)/2)
 }
 check(p.FPDFPage_GenerateContent(page))
 open(serialize(),idx)
 history.push([old,idx]);if(history.length>5)history.shift()
 $('undo').disabled=false
 if(op!=='delete'&&objects[i]?.kind===v.kind)select(i)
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
 canvas.onclick=e=>{
 const x=e.offsetX*w/canvas.clientWidth,y=e.offsetY*h/canvas.clientHeight
 const hit=objects.filter(v=>v.match&&x>=v.x-3&&x<=v.X+3&&y>=v.y-3&&y<=v.Y+3).sort((a,b)=>(a.X-a.x)*(a.Y-a.y)-(b.X-b.x)*(b.Y-b.y))
 select(hit.length?objects.indexOf(hit[0]):'')
 }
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
 for(const [id,d] of [['minus',-.25],['plus',.25]])$(id).onclick=safe(()=>{if(page){scale=Math.max(.25,Math.min(3,scale+d));draw()}})
 $('undo').onclick=safe(()=>open(...history.pop()))
 $('save').onclick=()=>{
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}))
 link.download='imageskart-edited.pdf';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000)
 }
 const input=await source
 await safe(async()=>open(new Uint8Array(await input.file.arrayBuffer()),input.page))()
}catch(e){say('Engine failed to load. Check WebAssembly and file hosting.');console.error(e)}
