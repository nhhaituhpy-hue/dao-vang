"""Render contact sheets from the source files without a browser or game build."""
from pathlib import Path
import sys,io,math
ROOT=Path(__file__).resolve().parents[2];sys.path.insert(0,str(ROOT/'.zcode/asset-env'))
from PIL import Image,ImageDraw,ImageFont
import resvg_py
BASE=ROOT/'public/assets'; PRE=ROOT/'previews';PRE.mkdir(exist_ok=True)

def font(n,bold=False):return ImageFont.truetype('C:/Windows/Fonts/'+('segoeuib' if bold else 'segoeui')+'.ttf',n)
def render(key,w=None,h=None):
    path=BASE/'svg'/f'{key}.svg'
    img=Image.open(io.BytesIO(resvg_py.svg_to_bytes(svg_string=path.read_text(encoding='utf-8-sig'),width=w,height=h,skip_system_fonts=True))).convert('RGBA')
    return img

def sheet(name,cols=7,cw=174,ch=172):
    icons=sorted((BASE/'svg'/name).glob('*.svg'));count=len(icons)
    if not count:return
    canvas=Image.new('RGB',(cw*cols+36,ch*math.ceil(count/cols)+94),'#21162a');draw=ImageDraw.Draw(canvas)
    draw.text((29,19),f'ĐÀO VÀNG    /    {name.upper()}',font=font(26,True),fill='#ffd784');draw.text((canvas.width-32,26),f'{count} SVG',font=font(18,True),fill='#ffe7d4',anchor='ra')
    for i,f in enumerate(icons):
        x,y=18+i%cols*cw,73+i//cols*ch
        draw.rounded_rectangle((x+3,y+3,x+cw-3,y+ch-3),radius=15,fill='#543448' if name!='fx' else '#302031')
        img=render(name+'/'+f.stem,cw*2);img.thumbnail((cw-26,ch-41),Image.Resampling.LANCZOS)
        canvas.paste(img,(x+(cw-img.width)//2,y+6+(ch-40-img.height)//2),img)
        t=f.stem;sz=15
        while draw.textlength(t,font(sz))>cw-14:sz-=1
        draw.text((x+cw//2,y+ch-24),t,font=font(sz),fill='#ffe7d4',anchor='mm')
    canvas.save(PRE/(name+'.png'))
if __name__=='__main__':
    for group in sys.argv[1:] or ['items','ui','fx','shop','miner','rig','badges']:
        if group in ['miner','rig']:sheet(group,5,228,222)
        else:sheet(group)
