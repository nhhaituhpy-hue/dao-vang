"""Validate assets and export the self-contained handoff index, not game code."""
from pathlib import Path
import sys, json, html, re, math, wave, subprocess
from collections import Counter
from xml.etree import ElementTree as XML
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'tools/art'))
from sheet import BASE,PRE,render,Image
from proof import WORLDS,TITLES
import numpy as np
from imageio_ffmpeg import get_ffmpeg_exe

def put(path,data):path.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
def images():
    out={}; warnings=[]
    for path in sorted(BASE.rglob('*')):
        fmt=path.suffix[1:];
        if fmt not in ['svg','png','webp']:continue
        rel=path.relative_to(BASE).as_posix();key=rel.removeprefix('svg/').rsplit('.',1)[0];anchor=[.5,.5]
        if fmt=='svg':
            content=path.read_text(encoding='utf-8-sig');root=XML.fromstring(content);w,h=int(root.get('width')),int(root.get('height'))
            assert list(map(float,root.get('viewBox').replace(',',' ').split()))==[0,0,w,h],rel
            ids=[e.get('id') for e in root.iter() if 'id' in e.attrib]
            assert len(set(ids))==len(ids) and set(re.findall(r'url\(#([^)]+)\)',content)).issubset(ids),rel
            assert not re.search('<(image|script|foreignObject|text|style)\\b|href=|url\\((?!#)',content),rel
            anchor=list(map(float,root.get('data-anchor','0,0' if w==1920 else '0.5,0.5').split(',')))
            assert len(anchor)==2 and all(0<=x<=1 for x in anchor)
            img=render(key,w*2);assert img.size==(w*2,h*2),rel
            box=img.getbbox();assert box,rel
            if not key.startswith(('worlds/','interiors/','rig/','fx/','ui/progress','ui/app-icon')) and (box[0]==0 or box[1]==0 or box[2]==w*2 or box[3]==h*2):warnings.append(key)
        else:
            with Image.open(path) as im:im.load();w,h=im.size
        assert key not in out
        item={'path':rel,'width':w,'height':h,'anchor':anchor,'bytes':path.stat().st_size}
        if key.startswith('items/'):item['inkBoxPx']=[round(v/2,1) for v in box]
        out[key]=item
    print('Images:',len(out),'touching a canvas edge:',warnings)
    return out

def audio():
    ff=get_ffmpeg_exe();out={};cuepath=ROOT/'tools/audio/cues.json';cues={}
    if cuepath.exists():
        info=json.loads(cuepath.read_text(encoding='utf8'))
        for entry in info['tracks']+info['sfx']:cues[Path(entry['path']).name]=entry
    for f in sorted((BASE/'audio').glob('*/*')):
        family=f.parent.name;key=family+'/'+f.stem;loop=family=='music' or key.endswith('-loop');meta=cues.get(f.name,{})
        if f.suffix=='.wav':
            with wave.open(str(f),'rb') as wav:
                assert (wav.getnchannels(),wav.getframerate(),wav.getsampwidth())==(2,48000,2),key
                pcm=np.frombuffer(wav.readframes(wav.getnframes()),'<i2').reshape(-1,2).astype('f')/32768
        else:
            raw=subprocess.check_output([ff,'-v','error','-i',str(f),'-f','f32le','-acodec','pcm_f32le','-'])
            pcm=np.frombuffer(raw,'<f4').reshape(-1,2)
        peak=np.max(np.abs(pcm));assert 0.0001<peak<1 and np.all(np.isfinite(pcm)),key
        if meta:
            assert len(pcm)==meta['samples'] and loop==meta['loop'],key
        record={'path':f.relative_to(BASE).as_posix(),'bytes':f.stat().st_size,'channels':2,'sampleRate':48000,'samples':len(pcm),'duration':round(len(pcm)/48000,6),'peakDb':round(20*math.log10(peak),2),'loop':loop}
        if loop:record.update(loopStartSample=0,loopEndSample=len(pcm),edgeDelta=round(float(np.max(np.abs(pcm[0]-pcm[-1]))),6))
        for field in ('bpm','bars','description','title','event','category','note','name','mood','style'):
            if field in meta:record[field]=meta[field]
        out[key]=record
    loops=[v for v in out.values() if v['loop']];print('Audio:',len(out),'cues:',len(cues),'loops:',len(loops),'max dBFS:',max(v['peakDb'] for v in out.values()),'largest loop step:',max(v['edgeDelta'] for v in loops))
    if cuepath.exists():assert len(cues)==len(out) and set(cues)=={Path(r['path']).name for r in out.values()}
    return out

def index():
    img=images();snd=audio()
    if not (ROOT/'tools/audio/cues.json').exists():print('Awaiting cue sheet');return
    worlds=[]
    for w,t in zip(WORLDS,TITLES):
        layers=sorted(k for k in img if k.startswith('worlds/'+w+'/'));assert len(layers)==6
        worlds.append({'id':w,'labelVi':t,'card':'world-cards/'+w,'music':'music/'+w,'layers':layers})
    anim={'mole':{'fps':9,'loop':True,'frames':[f'items/mole-{n}' for n in range(1,5)]},'mole-gem':{'fps':9,'loop':True,'frames':[f'items/mole-gem-{n}' for n in range(1,5)]},'blast':{'fps':20,'loop':False,'frames':[f'fx/blast-{n}' for n in range(1,7)]},'coin':{'fps':14,'loop':True,'frames':['items/coin']+[f'fx/coin-spin-{n}' for n in range(2,7)]},'grab':{'fps':22,'loop':False,'frames':['rig/claw-open','rig/claw-half','rig/claw-closed']}}
    shop='dynamite clover diamond-polish strength gold-book stone-book mining-bomb magnet hourglass xray-glasses double-hook oil blast-shield slowdown detector revival'.split()
    versus='fog slip heavy spring guard'.split()
    rig={'winch':{'base':'rig/winch-base','overlays':['rig/wheel','rig/crank'],'centerPx':[160,96],'static':'rig/winch'},'claw':{'size':[160,160],'anchor':[.5,0],'cap':'rig/claw-cap','arms':[{'id':'rig/claw-left','pivotPx':[52,51],'closedDegrees':-34},{'id':'rig/claw-right','pivotPx':[108,51],'closedDegrees':34}]},'rope':{'tile':'rig/rope','repeatAxis':'y'}}
    for a in anim.values():assert set(a['frames']).issubset(img)
    sets={'shop':['shop/'+n for n in shop],'versus':['shop/'+n for n in versus],'idleSkins':['miner/miner-'+n for n in 'idle cowboy explorer arctic diver astronaut golden jade royal'.split()],'gold':['items/gold-%02d'%i for i in range(1,6)],'rock':['items/rock-%02d'%i for i in range(1,6)]}
    for a in sets.values():assert set(a).issubset(img)
    data={'version':1,'pathBase':'manifest-directory','designSize':[1920,1080],'surfaceY':270,'worlds':worlds,'rig':rig,'clips':anim,'sets':sets,'images':img,'audio':snd}
    assert len(snd)==76 and len(worlds)==8
    put(BASE/'manifest.json',data)
    n=sum(v['bytes'] for v in list(img.values())+list(snd.values())); print(f'Media bytes: {n}');print(Counter(v['path'].split('.')[-1] for v in list(img.values())+list(snd.values())))
    gallery(data)

def gallery(data):
    def esc(x):return html.escape(str(x))
    views={'meadow-4k.png':'Đồng Xanh · Mẫu ghép 4K','shop-scene.jpg':'Cửa hàng · Mẫu ghép','worlds.jpg':'Tám thế giới','miner.png':'Thợ mỏ và người bán','rig.png':'Máy tời và càng','items.png':'Kho báu và chướng ngại','shop.png':'Cửa hàng và đối kháng','ui.png':'Giao diện','fx.png':'Hiệu ứng','badges.png':'Huy chương'}
    page='''<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Đào Vàng · Kho tài nguyên</title><style>body{background:#21162a;color:#fff4de;font:17px/1.5 Segoe UI,sans-serif;margin:auto;max-width:1160px;padding:3vw}a{color:#ffcc68;text-decoration:none}nav a{margin-right:24px}h1,h2{color:#ffce7a}small{color:#eed4cf}img{width:100%;border-radius:15px;display:block}article{padding:14px;background:#402639;border-radius:15px;min-width:0}audio{display:block;width:100%;margin-top:12px}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(305px,100%),1fr));gap:12px}h2{margin-top:42px}summary{cursor:pointer;font-weight:bold;padding:10px 0}details img{margin:12px auto}footer{margin-top:35px}</style><body><h1>Đào Vàng · Kho tài nguyên</h1>'''
    page+=f'<p>{len(data["images"])} hình · {len(data["audio"])} tệp âm thanh · Mẫu tĩnh để duyệt, không phải trò chơi.</p><nav><a href="#image">Hình ảnh</a><a href="#music">Nhạc nền</a><a href="#sfx">Hiệu ứng âm thanh</a><a href="../public/assets/manifest.json">Bảng kê JSON</a></nav>'
    page+='<h2>Nghe nhanh</h2><audio controls preload="none" src="audio-sampler.mp3"></audio><h2 id="image">Hình ảnh</h2>'
    for i,(path,title) in enumerate(views.items()):
        page+='<details'+(' open' if not i else '')+f'><summary>{title}</summary><a href="{path}"><img loading="lazy" src="{path}" alt="{title}"></a></details>'
    for q,title in [('music','Nhạc nền'),('sfx','Hiệu ứng âm thanh')]:
        page+=f'<h2 id="{q}">{title}</h2><section>'
        for k,s in data['audio'].items():
            if k.split('/')[0]!=q:continue
            path='../public/assets/'+s['path'];desc=s.get('event',s.get('description',''))
            page+=f'<article><a href="{path}">{k.split("/")[-1]}</a> · {s["duration"]:.2f}s'+(' · lặp' if s['loop'] else '')+f'<br><small>{esc(desc)}</small><audio controls preload="none" src="{path}"></audio></article>'
        page+='</section>'
    page+='<footer><a href="#">Về đầu trang ↑</a></footer></body></html>'
    (PRE/'index.html').write_text(page,encoding='utf8')

if __name__=='__main__':index()
