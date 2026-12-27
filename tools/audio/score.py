"""Original miniature arrangements. One token per bar, one character per eighth-note.
Digits = scale degrees, A/B/C = 10/11/12, '-' sustains, '.' rests. Chord roots
are diatonic; accompaniment figures index chord tones from 1. Drum x/X/o = mf/f/p.
"""
from studio import *
from dataclasses import dataclass
import random

@dataclass
class Piece:
    title:str; description:str; tonic:str; mode:str; bpm:int; meter:str; swing:float
    chords:str; melody:str; lead:str; reply:str; backing:str; picking:str; pad:str; bass:str; bassline:str
    drums:dict; wet:float; echo:float

SCORES={
'menu':Piece('Chuyến xe đầu ngày','Banjo đối đáp kèn gỗ trên nhịp swing, guitar rải và contrabass nhún.','G4','major',106,'4/4',.17,
    '1145 1635 4263 4515',
    '3-5.6-53 2.3-1--. 4.6-8-65 2---..12 '
    '3-5.8-53 6--.3.21 7-5-3.23 2---...5 '
    '6-8-96.. 4.2-46-8 9-8.6--. 5-3--.35 '
    '4.68-6.4 5--2.321 3-5-8--. 7-5.2..2',
    'banjo','reed','nylon','1.**3.**','strings','bass','1-..3-.2',
    {'thud':'X...x...','brush':'..x...X.','hat':'xOxoXoxo','rim':'...o..x.'},.108,0),
'shop':Piece('Quầy hàng tí hon','Điệu shuffle thong thả với đàn điện, marimba, chổi và hợp âm ngắt ngắn.','C4','major',92,'4/4',.27,
    '1265 1436 4255 6215',
    '.3.56-5. 4-2--... .3.68-9. 7--.5.32 '
    '.3.56-58 6-4..2.4 3.57-5.. 6---..35 '
    '8..69-8. 6.4-2..4 5.7-9-B. A-9-7... '
    '8.6.3-56 4-2..321 3---5-.. .2.57-2.',
    'marimba','ep','muted','.**..*2.','organ','bass','1-.23.41',
    {'thud':'X..o....','brush':'..X...x.','stick':'...x..o.','shaker':'x.x.x.xo'},.137,0),
'meadow':Piece('Cỏ may trong nắng','Valse sáo gỗ trên dây búng, guitar nylon và những nhịp trống mềm.','D4','major',88,'3/4',.01,
    '1541 6245 3614 2515',
    '5-3.12 2--.35 6-8-65 3--... '
    '6.8-98 6-4.24 4--6.4 5---.2 '
    '3.57-5 6--.89 A-8-53 4---.6 '
    '9-8.64 5.7-92 3-1--- ..2.34',
    'flute','harp','nylon','1.**3*','strings','pizz','1-..3.',
    {'thud':'X.....','shaker':'..x.Xo','brush':'....o.','rim':'..o..x'},.164,.75),
'desert':Piece('Lối qua đồi cát','Đàn dây đôi và sáo luyến trên thang âm Phrygian trưởng, trống tay đảo phách.','D4','phrygian dominant',94,'4/4',.045,
    '1211 4241 6462 2411',
    '1--.2353 4-2-..12 3.53-212 1--..... '
    '4-6.54.3 2---..42 4.68-654 3---..35 '
    '6-8.9865 4-6-8-64 6-4.2--1 2--4.642 '
    '2-42.121 4-6.54.2 3--.2123 1----...',
    'oud','pipe','harp','1..32.31','strings','bass','1--.3.1.',
    {'djembe':'X..x..x.','tabla':'.o..X..x','shaker':'x.xoX.ox','stick':'...o.x..'},.187,.75),
'ice':Piece('Hoa tuyết trên ray','Chuông hộp nhạc, vibraphone ngân dài và lớp dây mờ, nhịp ba thưa.','E4','minor',72,'3/4',0,
    '1673 4165 3764 2615',
    '3--5.8 6---.4 2-4.65 5---.. '
    '4-68-6 5..3.1 3---.4 5----- '
    '7-9-A- 9--.74 6.8--3 4---.. '
    '2-46.9 8--.64 5-3-1- ...2.5',
    'celesta','vibes','harp','13.23.','cloud','ep','1--.3.',
    {'brush':'....x.','stick':'..o...','shaker':'o...x.','thud':'x.....'},.228,.75),
'jungle':Piece('Dấu chân trên lá','Marimba và ống gỗ đan nhau, bè bass ngắt, conga và bongo so le.','D4','dorian',113,'4/4',.055,
    '1471 1437 6647 1417',
    '1.35.35. 6--4.8.6 7.4.24.2 1--..5.3 '
    '1.35.38. 6.4--.46 5.37-5.3 2---..24 '
    '6..8.9.A 8-6..3.6 4.68.64. 7-4.2-.. '
    '5.3.135. 6--8.64. 5-3.1--. .4.2.7.2',
    'marimba','pipe','wood','.2.31.2.','organ','pizz','1-.3..21',
    {'thud':'X..x..x.','conga':'..x.X..o','bongo':'.o.x..Xo','shaker':'XoxoXoxo','stick':'x..x..x.'},.123,.375),
'ocean':Piece('Con sóng xanh','Steel pan và sáo đáp trên nhịp chèo 6/8, đàn điện và tiếng cát xô.','F4','major',84,'6/8',.01,
    '1541 6425 3614 2515',
    '3-56-5 2--.35 6-84-6 5--... '
    '6-89-8 6----4 2-46-4 5---.2 '
    '3-57-9 8--.63 5-38-5 6---.4 '
    '2-46-8 7-52-7 8---.3 2--..2',
    'pan','flute','ep','1.*3.*','cloud','bass','1-.3-.',
    {'kick':'X..o..','rim':'...X..','shaker':'x.oXox','conga':'..o..x'},.161,1.5),
'volcano':Piece('Mạch lửa ngầm','Trống lớn và bass điện đẩy nhịp dưới kèn đồng, dây gằn cùng tom trầm.','C4','minor',118,'4/4',0,
    '1167 1145 6367 4515',
    '1--.1.35 5-3.1... 6--.6.86 7---42.. '
    '1--.3.58 5--35-.. 4.4.6-84 5---.... '
    '8-6.3--6 7-5.3-57 8-6.8--6 9---7-42 '
    '4.6.8--4 5.7.9--7 8--.5-31 2--.5...',
    'horn','strings','muted','1.13.131','strings','synth','1-1.3.1.',
    {'deep':'X..xX...','taiko':'x..o..X.','snare':'....X...','tom':'..o...xx','open':'..x...x.'},.153,.5),
'temple':Piece('Bậc đá rêu phong','Đàn tranh, sáo trúc và chiêng ngân trên giai điệu ngũ cung, trống thưa.','A3','minor',81,'4/4',.04,
    '1371 4171 3447 3711',
    '1--.345. 7-5--.35 4.7-9-87 8---.... '
    '4-58--75 3---..13 4-7.9-B. 8----... '
    'A--.9-75 8.54-... 4-58-9-8 7---..54 '
    '3--5.7-A 9-7.4--3 1--.3-51 1-----..',
    'zither','pipe','wood','1..3.2..','choir','pizz','1---..3.',
    {'taiko':'X.....o.','stick':'...o..x.','shaker':'..o...x.','gong':'X.......'},.236,.75),
'space':Piece('Quỹ đạo thạch anh','Piano điện, hợp âm trôi nổi và arp ngược pha trên nền sub-bass nửa nhịp.','B3','dorian',98,'4/4',.01,
    '1473 1467 3374 6174',
    '3---.58. 9--.8-64 7--9.B-9 A---.... '
    '5.8--9.A B-9.8--4 6--.38.6 7---...2 '
    '3-5.7-9- A--.9-75 4--.7-92 4---..68 '
    '9--.8-63 5--.3-58 7--.9-B9 8---.6..',
    'ep','synth','pulse','13.243.2','cloud','sub','1--...3.',
    {'deep':'X..o..x.','clap':'....X...','hat':'x.oxx.ox','open':'..x...x.'},.204,.75),
'versus':Piece('Hai đường ray','Hai bè organ và kèn đấu đáp trái phải, riff bass dồn nhịp và trống vỗ tay.','E4','mixolydian',124,'4/4',.08,
    '1741 1745 6274 5715',
    '3.35.8-5 4-2..742 4.46.8-6 5-3..531 '
    '3.35.8-9 7-4.2.47 6.48.64. 5---..25 '
    '6-8.9-A8 9-6.4-24 7-9.B-97 8---..46 '
    '5.75.9-5 7.42.7-4 3--.5.83 2--.5..2',
    'organ','horn','nylon','.*3*.**.','strings','synth','1.3.14.3',
    {'kick':'X..oX.x.','clap':'..X...X.','hat':'xoxoXoxo','rim':'...x..o.','tom':'x....o.x'},.105,0),
}
SCALES={'major':[0,2,4,5,7,9,11],'minor':[0,2,3,5,7,8,10],'phrygian dominant':[0,1,4,5,7,8,10],'dorian':[0,2,3,5,7,9,10],'mixolydian':[0,2,4,5,7,9,10]}

def render(name,s):
    bars=s.melody.split(); chords=[int(c) for c in s.chords if c!=' ']
    assert len(bars)==len(chords)==16
    grid=8 if s.meter=='4/4' else 6
    unit=30/s.bpm; duration=16*grid*unit
    assert 30<=duration<=60
    for pattern in [*bars,*s.drums.values(),s.picking,s.bassline]:
        assert len(pattern)==grid,(name,pattern)
    key=midi(s.tonic); scale=SCALES[s.mode]
    rng=random.Random(310+s.bpm); mix=Mix(duration,True)
    def tone(i): return key+scale[(i-1)%7]+12*((i-1)//7)
    def time(bar,slot):
        return .044+(grid*bar+slot+(s.swing if int(slot)%2 else 0))*unit
    def note(inst,n,bar,slot,length,vol,pan,lag=0):
        t=time(bar,slot)+lag+rng.uniform(-.005,.005)
        signal=voice(inst,n,round(length*unit,3))
        mix.add(t,signal,vol*rng.uniform(.93,1.06),pan)
    for bar,(melody,root) in enumerate(zip(bars,chords)):
        phase=bar//4; turn=bar%4==3
        chord=[tone(root+j)-12 for j in (0,2,4,7)]
        while chord[0]>59: chord=[n-12 for n in chord]
        bassroot=chord[0]
        while bassroot>45: bassroot-=12
        while bassroot<32: bassroot+=12
        # Swap the singer between call and answer. Alternate stereo positions in versus.
        answering=(bar%4 in (1,3) if name=='versus' else (phase==2 or bar in (3,7,13)))
        lead=s.reply if answering else s.lead
        spread=.35 if name=='versus' else .12
        for pos,token in enumerate(melody):
            if token in '.-': continue
            length=1
            while pos+length<grid and melody[pos+length]=='-': length+=1
            n=tone(int(token,16))
            level=.31 if lead in (*STRINGS,*KEYS) else .229
            if lead=='strings': level=.263
            if pos==0: level*=1.075
            note(lead,n,bar,pos,length*.9,level,spread if answering else -spread)
            if bar in (6,12,14) and length>1:
                note(s.lead if answering else s.reply,n-12,bar,pos,length*.84,.108,-.26 if answering else .3,.019)
            if name in ('temple','desert') and length>1 and (bar+pos)%3==0:
                note(lead,tone(int(token,16)-1),bar,pos,.15,.133,.18,-.063)
        # Mid-register colours are withheld on breath bars. Fingerpicked figures reverse on the bridge.
        if bar not in (3,15):
            for i,n in enumerate(chord[:3]):
                gain=.056 if name in ('menu','shop','jungle','versus') else .093
                if name=='volcano':gain=.122
                note(s.pad,n,bar,0,grid-.45,gain*(1 if phase else .72),(-.48,.12,.42)[i],.019*i)
        if bar!=11:
            for pos,c in enumerate(s.picking):
                if c=='.' or (turn and pos>=grid-2): continue
                if c=='*':
                    for i,n in enumerate(chord[:3]): note(s.backing,n,bar,pos,.85,.096,-.45,.013*i)
                else:
                    i=int(c)-1
                    if phase==2 and i!=0:i=3-i
                    note(s.backing,chord[i]+(12 if name in ('space','ice','jungle') else 0),bar,pos,1.35,.126,(-.43,.37,-.22,.3)[i])
        for pos,token in enumerate(s.bassline):
            if token in '.-' or (bar in (7,15) and pos>=grid-2):continue
            n=bassroot+chord[int(token)-1]-chord[0]
            if n>52:n-=12
            length=1
            while pos+length<grid and s.bassline[pos+length]=='-':length+=1
            note(s.bass,n,bar,pos,length*.87,.199 if s.bass in ('synth','sub') else .251,0)
        if turn and name not in ('temple','ice'):
            target=tone(chords[(bar+1)%16])-24
            if target>47:target-=12
            note(s.bass,target-2,bar,grid-1,.67,.151,0)
        for i,(kit,pattern) in enumerate(s.drums.items()):
            if kit=='gong' and bar not in (0,8,14): continue
            if (phase==0 and i>2) or (phase==2 and i==1 and bar<10) or (bar==15 and i>1):continue
            volume={'thud':.205,'deep':.304,'kick':.272,'hat':.104,'open':.105,'shaker':.122,'brush':.163,'snare':.184,'gong':.243,'taiko':.187,'clap':.175}.get(kit,.134)
            for pos,c in enumerate(pattern.lower()):
                if c=='.' or (turn and pos>grid-3): continue
                power={'X':1.12,'x':.88,'o':.55,'O':.65}[pattern[pos]]
                mix.add(time(bar,pos)+rng.uniform(-.004,.004),drum(kit,rng.randrange(3)),power*volume*rng.uniform(.87,1.1),(0,.28,-.29,.38,-.42)[i])
        if turn and name not in ('temple','ice','space'):
            fill={'ocean':'conga','meadow':'brush','desert':'tabla','jungle':'bongo','menu':'rim','shop':'stick'}.get(name,'tom')
            for i in ([0,2] if phase in (0,2) else [0,1,2,3]):
                mix.add(time(bar,grid-2+i*.5),drum(fill,3-i),.146*(1.05-.115*i),-.31+.19*i)
        if bar in (4,12) and name in ('versus','volcano','jungle','space'):
            mix.add(time(bar,0),drum('crash'),.118,.36)
    if name in ('ocean','desert','ice','space'):
        for i in range(4):
            t=clock(grid*unit*3.3); swell=np.sin(np.pi*t/t[-1])**2
            mix.add(time(i*4,2),noise(t,190,1320,np.random.default_rng(120+i))*swell,.017,(-1)**i*.62)
    mix.room(s.wet,1.36 if name in ('ice','temple','space') else .84,s.echo*unit*2)
    x=mix.master(-18.9,-2.7)
    info=export(OUT/'music'/(name+'.mp3'),x,True)
    voice.cache_clear()
    return dict(id=name,title=s.title,description=s.description,bpm=s.bpm,beatUnit='quarter',meter=s.meter,bars=16,key=s.tonic[:-1]+' '+s.mode,instruments=list(dict.fromkeys([s.lead,s.reply,s.backing,s.pad,s.bass,*s.drums.keys()])),**info)
