"""Render static packaging proofs. No simulation, scene code, or input bindings."""
from pathlib import Path
import sys,math,io
sys.path.insert(0,str(Path(__file__).parent))
from sheet import *
from PIL import ImageFilter
WORLDS='meadow desert ice jungle ocean volcano temple space'.split()
TITLES=['Đồng Xanh','Sa Mạc','Hang Băng','Rừng Sâu','Đáy Biển','Núi Lửa','Đền Cổ','Không Gian']

def landscape(name,width):
    canvas=Image.new('RGBA',(width,round(width*9/16)))
    layers=sorted((BASE/'svg/worlds'/name).glob('*.svg'))
    if not layers:raise ValueError(name)
    for layer in layers:canvas.alpha_composite(render('worlds/'+name+'/'+layer.stem,width))
    if canvas.getchannel('A').getextrema()[0]<250:raise ValueError('Transparency gap on '+name)
    return canvas

def paste(canvas,key,x,y,width,shadow=0,a=(.5,.5),angle=0):
    s=canvas.width/1920
    im=render(key,round(s*width))
    if angle:
        diag=round(2.5*max(im.size));box=Image.new('RGBA',(diag,diag));box.alpha_composite(im,(round(diag/2-a[0]*im.width),round(diag/2-a[1]*im.height)));im=box.rotate(angle,resample=Image.Resampling.BICUBIC);a=(.5,.5)
    pos=round(x*s-im.width*a[0]),round(y*s-im.height*a[1])
    if shadow:
        blur=round(s*shadow);mask=Image.new('L',(im.width+blur*4,im.height+blur*4));mask.paste(im.getchannel('A'),(blur*2,blur*2));mask=mask.filter(ImageFilter.GaussianBlur(blur*.55)).point(lambda c:c*.55)
        shade=Image.new('RGBA',mask.size,'#200f2d');shade.putalpha(mask);canvas.alpha_composite(shade,(pos[0]-blur*2,pos[1]-blur))
    canvas.alpha_composite(im,pos)

def label(im,x,y,text,size,color='#fff2cf',outline=2,anchor='lm'):
    s=im.width/1920
    ImageDraw.Draw(im).text((round(x*s),round(y*s)),text,font=font(round(size*s),True),fill=color,anchor=anchor,stroke_width=round(outline*s),stroke_fill='#37172b')

def composite():
    im=landscape('meadow',3840);s=2
    def add(*args,**kw):paste(im,*args,**kw)
    items=[(155,437,116,'gold-01'),(334,596,105,'rock-03'),(468,427,82,'diamond'),(631,707,235,'gold-03'),(239,824,154,'gold-05'),(427,953,86,'mystery-bag'),(668,500,98,'rock-02'),(866,919,116,'tnt'),(902,661,86,'gold-02'),(1091,796,90,'diamond'),(1235,909,131,'rock-04'),(1387,682,191,'gold-04'),(1460,440,96,'mole-gem-1'),(1599,832,127,'gold-bag'),(1733,482,119,'rock-01'),(1777,676,90,'gold-02'),(1118,460,74,'rock-05'),(1514,976,85,'bone'),(1820,934,83,'diamond-pink'),(740,941,70,'gold-01')]
    for x,y,w,key in items:
        if 'diamond' in key or w>170:add('fx/glow',x,y,w*1.44)
        add('items/'+key,x,y,w,shadow=9)
    for x,y,w in [(526,666,49),(761,746,27),(450,406,35),(1124,763,28),(1340,621,42),(1401,598,19),(261,775,37),(1813,900,29)]:add('fx/cross',x,y,w)
    add('miner/miner-aim',815,271,216,4,(.5,1))
    x0,y0,x1,y1=960,232,1221,528
    draw=ImageDraw.Draw(im);dst=math.hypot(x1-x0,y1-y0);theta=math.atan2(x1-x0,y1-y0)
    for w,fill in [(13,'#301e2a'),(8,'#d98534'),(4,'#ffe087')]:draw.line((x0*s,y0*s,x1*s,y1*s),width=w*s,fill=fill)
    for i in range(10,int(dst)-4,11):
        x=x0+(x1-x0)*i/dst;y=y0+(y1-y0)*i/dst
        draw.line(((x-1)*s,(y+4)*s,(x+1)*s,(y-4)*s),width=4,fill='#78371e')
    add('rig/winch',960,275,181,4,(.5,1));add('rig/claw-open',x1,y1,115,5,(.5,0),math.degrees(theta))
    add('ui/hud-board',239,98,425,6);add('items/coin',106,89,70)
    label(im,149,79,'1.250',42,'#ffdf65');label(im,269,83,'/ 1.500',27)
    add('ui/progress-track',238,121,286);progress=render('ui/progress-fill',540);im.alpha_composite(progress.crop((0,0,450,progress.height)),(206,229))
    for i in range(3):add('ui/heart',98+i*54,190,54,2)
    add('ui/hud-board',1603,97,377,6);add('items/timepiece',1488,88,61);label(im,1525,89,'00:45',38);label(im,1656,92,'1 – 3',28,'#ffdc75')
    add('ui/round-honey',1842,89,100,5);add('ui/icon-pause',1842,86,59)
    add('ui/round-berry',104,969,153,6);add('shop/dynamite',101,951,106,3);label(im,146,1009,'×3',39,'#fff2ae',4,'mm')
    im=im.convert('RGB');im.save(PRE/'meadow-4k.png');im.resize((1600,900),Image.Resampling.LANCZOS).save(PRE/'meadow.jpg',quality=94,subsampling=0)

def places():
    board=Image.new('RGB',(1976,2496),'#24182b');d=ImageDraw.Draw(board)
    for i,key in enumerate(WORLDS):
        im=landscape(key,960);x=20+i%2*976;y=14+i//2*620
        d.text((x+7,y+5),f'{i+1:02}     {TITLES[i]}',fill='#ffdd91',font=font(31,True));board.paste(im,(x,y+59))
        im.resize((640,360),Image.Resampling.LANCZOS).convert('RGB').save(BASE/'world-cards'/(key+'.webp'),quality=91,method=6)
    board.save(PRE/'worlds.jpg',quality=93,subsampling=0)

def interior():
    im=render('interiors/shop',3840);paste(im,'miner/shopkeeper',426,962,544,14,(.5,1))
    paste(im,'ui/panel',1280,598,1010,12);paste(im,'ui/sign',1280,233,600,9);label(im,1280,220,'CỬA HÀNG THỢ MỎ',43,'#ffe083',3,'mm')
    for i,(k,n,v) in enumerate([('dynamite','Thuốc nổ',30),('clover','Cỏ may mắn',120),('strength','Nước tăng lực',80),('diamond-polish','Rửa kim cương',100),('hourglass','Đồng hồ cát',90),('magnet','Nam châm',180)]):
        x=1005+i%3*274;y=407+i//3*252
        paste(im,'shop/'+k,x,y,158,5);label(im,x,y+94,n,29,'#492135',0,'mm');paste(im,'ui/button-mint',x,y+145,174,3);label(im,x,y+141,f'{v} $',26,'#ffffc9',2,'mm')
    im.convert('RGB').resize((1920,1080),Image.Resampling.LANCZOS).save(PRE/'shop-scene.jpg',quality=95,subsampling=0)

def icons():
    dest=BASE/'icons';dest.mkdir(exist_ok=True)
    for n in (32,180,192,512):render('ui/app-icon',n).save(dest/f'icon-{n}.png')
    pic=Image.new('RGBA',(512,512),'#261c35');pic.alpha_composite(render('ui/app-icon',392),(60,60));pic.save(dest/'maskable-512.png')

if __name__=='__main__':
    (BASE/'world-cards').mkdir(exist_ok=True)
    for n in sys.argv[1:] or ['icons','composite','places','interior']:
        {'icons':icons,'composite':composite,'places':places,'interior':interior}[n]()
