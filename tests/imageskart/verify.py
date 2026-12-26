"""Independent verification of synthetic inputs and PDFs written by the real object module."""
from pathlib import Path
from sys import argv
import fitz
from fixtures import names
src,outputs=map(Path,argv[1:3])
if not __debug__: raise RuntimeError('Assertions required')
for name in names:
    try:
        doc=fitz.open(src/(name+'.pdf'))
    except fitz.FileDataError:
        assert name=='corrupted'
        print(name,'expected rejection PASS')
        continue
    assert name!='corrupted'
    if name=='protected':
        assert doc.needs_pass and not doc.authenticate('incorrect') and doc.authenticate('fixture-only')
    assert len(doc)==dict(multi=4,mixed=3,large=150,**{'text-heavy':8,'image-heavy':6}).get(name,1)
    for i,p in enumerate(doc):
        assert p.get_pixmap(matrix=fitz.Matrix(.25,.25)).samples
        text=p.get_text()
        if name!='scanned': assert f'IK-{i+1:03}' in text
        if name=='text-heavy': assert text.count('Line ')==54
        if name=='image-heavy': assert len(p.get_image_info())==3
    p=doc[0]
    if name=='mixed': assert doc[1].rect.width==792 and doc[2].rotation==90
    if name=='annotations': assert next(p.annots()).info['content']=='QA note'
    if name=='form': assert next(p.widgets()).field_value=='before'
    if name=='links': assert p.get_links()[0]['uri']=='https://example.invalid/'
    if name=='attachments': assert doc.embfile_get(0)==b'QA attachment'
    if name=='scanned': assert not text.strip() and p.get_images()
    if name=='unicode': assert 'मराठी' in text and 'తెలుగు' in text
    if name=='nested': assert len(p.get_image_info())==2 and p.get_images(full=True)[0][-1]>0
    print(name,'input PASS')
original=fitz.open(src/'one.pdf')[0]
orig=original.get_image_info(hashes=True)[0]
for op in ['up','down','left','right','grow','shrink','rotate','delete','combined']:
    doc=fitz.open(outputs/(op+'.pdf'))
    p=doc[0]
    assert len(doc)==1 and not doc.is_repaired and p.rect==original.rect
    assert p.get_text()==original.get_text() and p.get_drawings()[0]['rect']==original.get_drawings()[0]['rect']
    assert abs(p.get_text('words')[0][1]-original.get_text('words')[0][1]-(5 if op=='combined' else 0))<.05
    images=p.get_image_info(hashes=True)
    assert len(images)==(0 if op=='delete' else 1)
    if images:
        im=images[0]
        assert im['digest']==orig['digest']
        x,y,X,Y=im['bbox']
        dx,dy={'left':(-5,0),'right':(5,0),'up':(0,-5),'down':(0,5),'combined':(5,0)}.get(op,(0,0))
        assert abs((x+X)/2-150-dx)<.05 and abs((y+Y)/2-235-dy)<.05
        width={'grow':220,'shrink':200/1.1}.get(op,200)
        assert abs(X-x-width)<.05 and abs(Y-y-width)<.05
        if op=='rotate': assert abs(im['transform'][1])>199
    assert p.get_pixmap().samples
    print(op,'reopen PASS')
