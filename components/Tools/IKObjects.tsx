import React, { useLayoutEffect, useRef } from 'react';
import panel from './objectPanel.html?raw';

export function IKObjects({source,page,close,legacy,active}:{
  active:boolean, source: File | {file:File}, page:number, close:()=>void, legacy:()=>void
}) {
  const file = source instanceof File ? source : source.file;
  const host = useRef<HTMLDivElement>(null);
  const leave = (next:()=>void) => {
    if(window.confirm('Close Edit Objects? Unsaved object changes will be lost.')) next();
  };
  return (
    <div ref={host} data-ik-objects="" role="region" aria-label="Edit Objects"
      style={{display:'flex',position:'absolute',inset:0,zIndex:50,overflow:'hidden',
        visibility:active?'visible':'hidden',pointerEvents:active?'auto':'none'}}>

      {file instanceof File ? <iframe title="Edit Objects" style={{width:'100%',flex:1,minHeight:0,border:0}}
        srcDoc={panel.replace('src="./editor.js"', 'src="/pdf-edit/assets/ik-objects-v2/editor-photo1.js"')}
        onLoad={e=>{
          const win=e.currentTarget.contentWindow;
          if(!win)return;
          const doc=win.document;
          const byId=(id:string)=>doc.getElementById(id)!;
          const more=byId('more') as HTMLDetailsElement;
          const drawer=byId('drawer');
          const nav=doc.querySelector('nav')!;
          const sheet=doc.querySelector('article')!;
          byId('close').onclick=()=>leave(close);
          byId('legacy').onclick=()=>leave(legacy);
          const adapt=()=>{
            doc.body.style.setProperty('--sheet',Math.ceil(sheet.getBoundingClientRect().width)+'px');
            const pages=byId('pages'), zoom=byId('scaling');
            if(win.innerWidth<=575){
              if(zoom.parentElement!==drawer)drawer.prepend(zoom);
            }else if(zoom.parentElement!==nav)nav.insertBefore(zoom,byId('undo'));
            if(win.innerWidth<=850){
              if(pages.parentElement!==drawer)drawer.prepend(pages);
            }else if(pages.parentElement!==nav)nav.insertBefore(pages,zoom);
          };
          const observer=new ResizeObserver(adapt);
          observer.observe(sheet);observer.observe(doc.body);adapt();
          win.addEventListener('pagehide',()=>observer.disconnect(),{once:true});
          doc.addEventListener('pointerdown',event=>{
            if(!more.contains(event.target as Node))more.open=false;
          });
          doc.addEventListener('keydown',event=>{if(event.key==='Escape')more.open=false});
          byId('status').onclick=()=>{more.open=!more.open};
          const status=byId('status');
          new MutationObserver(()=>{status.title=status.textContent||''}).observe(status,{childList:true,subtree:true});
          
        }} />
        : <p>Reopen the original PDF to scan objects.</p>}
    </div>);
}
