"""Generate synthetic inputs. No production documents or network access."""
from pathlib import Path
import fitz as pdf
import random
from PIL import Image
from io import BytesIO

import sys
out=Path(sys.argv[1])
out.mkdir(parents=True,exist_ok=True)
names='one multi mixed text-heavy image-heavy annotations form protected scanned corrupted unicode large links attachments nested'.split()
def generate():
    for name in names:
        dest=out/(name+'.pdf')
        if name=='corrupted':
            dest.write_bytes(b'%PDF-1.7\n1 0 obj\n<< /Type /Catalog')
            continue
        d=pdf.open()
        count={'multi':4,'mixed':3,'large':150,'text-heavy':8,'image-heavy':6}.get(name,1)
        for n in range(count):
            size=[(595,842),(792,612),(400,400)][n] if name=='mixed' else (595,842)
            p=d.new_page(width=size[0],height=size[1])
            p.insert_text((36,48),f'IK-{n+1:03} Original text')
            p.draw_rect((45,80,130,110),color=(1,0,0))
            if name=='mixed' and n==2: p.set_rotation(90)
            if name=='text-heavy':
                for j in range(54):
                    p.insert_text((40,130+12*j),f'Line {j} | Find this phrase and preserve adjacent text. ',fontsize=9)
            if name in ('image-heavy','large','nested','one'):
                side=512 if name=='image-heavy' else 128
                image=Image.frombytes('RGB',(side,side),random.Random(n).randbytes(side*side*3))
                b=BytesIO()
                image.save(b,'JPEG')
                for y in ([135,355,575] if name=='image-heavy' else [135]):
                    p.insert_image((50,y,250,y+200),stream=b.getvalue())
        if name=='annotations': p.add_text_annot((240,160),'QA note')
        if name=='form':
            w=pdf.Widget()
            w.field_name='qa_field'
            w.field_type=pdf.PDF_WIDGET_TYPE_TEXT
            w.field_value='before'
            w.rect=pdf.Rect(150,150,350,185)
            p.add_widget(w)
        if name=='links': p.insert_link(dict(kind=pdf.LINK_URI,uri='https://example.invalid/',**{'from':pdf.Rect(30,30,180,60)}))
        if name=='attachments': d.embfile_add('sample.txt',b'QA attachment')
        if name=='unicode':
            from reportlab.pdfgen.canvas import Canvas
            from reportlab.pdfbase import pdfmetrics
            from reportlab.pdfbase.ttfonts import TTFont
            c=Canvas(str(dest),pagesize=(595,842))
            c.drawString(36,794,'IK-001 Original text')
            # Character extraction fixture. Shaped typography requires separate visual review.
            for y,kind,sample in [(680,'Devanagari','हिन्दी नमस्ते मराठी'),(620,'Telugu','తెలుగు')]:
                pdfmetrics.registerFont(TTFont(kind,f'/usr/share/fonts/truetype/noto/NotoSans{kind}-Regular.ttf'))
                c.setFont(kind,18)
                c.drawString(36,y,sample)
            c.save()
            continue
        if name in ('scanned','nested'):
            src=d
            d=pdf.open()
            p=d.new_page(width=595,height=842)
            if name=='scanned': p.insert_image(p.rect,pixmap=src[0].get_pixmap(matrix=pdf.Matrix(2,2)))
            else:
                for y in [10,420]: p.show_pdf_page(pdf.Rect(10,y,290,y+390),src,0)
        d.set_metadata({'author':'IK QA'})
        opts=dict(encryption=pdf.PDF_ENCRYPT_AES_256,user_pw='fixture-only',owner_pw='fixture-owner') if name=='protected' else {}
        d.save(dest,deflate=True,**opts)
        d.close()
if __name__=='__main__': generate()
