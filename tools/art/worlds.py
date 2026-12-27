"""Draw the six registered, self-contained SVG planes of each mining world.
Run: python -I tools/art/worlds.py [meadow ...]. No packages or source assets needed.
"""
from pathlib import Path
from math import sin, cos
from random import Random
from xml.etree import ElementTree
import sys

ROOT = Path(__file__).resolve().parents[2] / 'public/assets/svg/worlds'
W, H, CUT = 1920, 1080, 270
# Sky, distant/middle/near scenery, underground ramp, reflected light, rim, crevice.
PALETTES = {
    'meadow': ('309deb 76dcff fff5be','77c2c2 479a89 337740','bd6738 984728 76331f 4e231f 301825','ffb765','c3f548 70bd24 348327 21532c','461d1a'),
    'desert': ('3daddc b2e6e3 fff1af','e5af78 d67a49 9b463b','e39952 c36938 98422c 692d2f 442131','ffd890','fff0a4 ffc35d ed9240 b15c32','6c2a28'),
    'ice': ('3869cf 77dbf5 e5fffc','83c5ec 4786c7 2c497d','4d9ed2 366abc 334c95 27346d 1a1d4e','8cfafa','ffffff b7f8ff 72cef2 5076c0','192856'),
    'jungle': ('328883 92dfb0 fcf4ad','70b88c 337f66 134838','83613d 5c482e 423525 272925 0e2025','d5dc6b','c9ee41 66b526 238041 144735','15231c'),
    'ocean': ('2774c6 4dbfdb cefbe4','479dc1 296d9f 1e466c','399bae 226d8e 1b5078 17365d 151d44','72f6df','fff4bf e5cb89 a37b68 586285','112c4e'),
    'volcano': ('552658 c1494b ffa35b','b34649 802946 401d39','803e46 5c293c 42223a 2d1931 1d1227','ff7751','ffaf63 ae5853 64334c 351f39','200f28'),
    'temple': ('5f7bc6 f9baa1 ffe99e','be8786 805876 443854','987361 775253 553b4c 382840 201b33','ffbd82','ffe4a7 d99d68 996050 593945','281a33'),
    'space': ('0f1036 291956 663b8c','795ac2 4a3993 271e5c','68579e 4a3c82 392e6b 282053 161439','a595ff','ede5ff b3a5ef 756ac2 443f85','151438'),
}
PLANES = ('01-sky','02-horizon','03-landmarks','04-strata','05-geology','06-surface')
R = Random()
u, pick, ri = R.uniform, R.choice, R.randint


def mix(c, b, t):
    return ''.join(f'{round(int(c[i:i+2],16)*(1-t)+int(b[i:i+2],16)*t):02x}' for i in (0,2,4))


def num(x):
    return f'{x:.1f}'.removesuffix('.0')


def paint(c):
    if c == 'none': return c
    return f'url(#{prefix}{c[1:]})' if c.startswith('@') else '#'+c


def opacity(a):
    return '' if a == 1 else f' opacity="{a:.3f}"'


def grad(name, colors, xy=(0,0,0,1), radial=False):
    if isinstance(colors, str): colors = colors.split()
    typ = 'radialGradient' if radial else 'linearGradient'
    axis = '' if radial else ' '.join(f'{k}="{v}"' for k,v in zip(('x1','y1','x2','y2'),xy))
    defs.append(f'<{typ} id="{prefix}{name}" {axis}>')
    for i,c in enumerate(colors):
        col, a = c if isinstance(c,tuple) else (c,1)
        defs.append(f'<stop offset="{i/(len(colors)-1):.4f}" stop-color="#{col}" stop-opacity="{a}"/>')
    defs.append(f'</{typ}>')
    return '@'+name


def group(x=0,y=0,s=1,angle=0,sy=None,a=1):
    out.append(f'<g transform="translate({num(x)} {num(y)}) rotate({num(angle)}) scale({s:.3f} {s if sy is None else sy:.3f})"{opacity(a)}>')


def end(): out.append('</g>')


def path(d,c,st=None,w=1,a=1):
    edge = '' if not st else f' stroke="{paint(st)}" stroke-width="{w}"'
    out.append(f'<path d="{d}" fill="{paint(c)}"{edge}{opacity(a)}/>')


def line(d,c,w=1,a=1): path(d,'none',c,w,a)


def pts(points): return ' '.join(f'{num(x)},{num(y)}' for x,y in points)


def poly(points,c,a=1): path('M'+pts(points)+'Z',c,a=a)


def rect(x,y,w,h,c,a=1,r=0):
    out.append(f'<rect x="{num(x)}" y="{num(y)}" width="{num(w)}" height="{num(h)}" rx="{r}" fill="{paint(c)}"{opacity(a)}/>')


def oval(x,y,w,h,c,a=1):
    out.append(f'<ellipse cx="{num(x)}" cy="{num(y)}" rx="{num(w)}" ry="{num(h)}" fill="{paint(c)}"{opacity(a)}/>')


def glow(name,c): return grad(name,[c,(c,.4),(c,0)],radial=True)


def spline(points):
    # Nonuniform Catmull-style tangent offsets, for soft but uneven contours.
    d = 'M'+pts(points[:1])
    for i,(x,y) in enumerate(points[:-1]):
        a,b = points[max(0,i-1)]
        c,f = points[i+1]
        g,h = points[min(i+2,len(points)-1)]
        d += 'C'+pts([(x+(c-a)*.16,y+(f-b)*.16),(c-(g-x)*.16,f-(h-y)*.16),(c,f)])
    return d


def contour(y,amp,step=150,phase=0):
    x=-80
    points=[]
    while x < W+step+100:
        points.append((x,y+amp*(.66*sin(x*.006+phase)+.35*cos(x*.011+phase)+u(-.58,.58))))
        x += u(.48,1.35)*step
    return points


def spark(x,y,s,color='ffffff',a=1):
    group(x,y,s,a=a)
    path('M0 -10Q1 -1 7 0Q1 1 0 10Q-1 1 -7 0Q-1 -1 0 -10',color)
    end()


def cloud(x,y,s):
    group(x,y,s,a=u(.68,.97))
    path('M-154 2Q-142 -5 -115 -5Q-114 -19 -82 -15Q-66 -50 -32 -37C-19 -85 61 -86 66 -31Q91 -44 108 -13Q145 -13 162 1Q85 12 -154 2Z','@cloud')
    path('M-82 -15Q-69 -49 -32 -37C-21 -82 54 -90 66 -31Q43 -64 27 -47Q-11 -51 -18 -20Q-58 -35 -82 -15','fffef2',a=.86)
    path('M-184 9Q-144 3 -93 9Q-145 12 -184 9M69 16Q90 10 145 14Q129 18 69 16','fffbe2',a=.76)
    end()


def sky_plane():
    rect(0,0,W,CUT,grad('sky',sky))
    if key=='space':
        oval(1150,120,960,210,glow('nebula','8e4ede'),.45)
        oval(340,190,470,220,glow('blue','2687fe'),.6)
        for i in range(240):
            x,y,s=u(0,W),u(0,258),u(.4,1.6)
            if i%19: oval(x,y,s,s,'ebfdff',u(.3,.9))
            else: spark(x,y,u(.3,.85))
        return
    if key=='ocean':
        grad('ray',[('d6fff3',.53),('aeffee',0)])
        for i in range(22):
            x=u(-150,1800)
            poly([(x,0),(x+u(10,115),0),(x+u(140,370),270),(x+u(105,135),270)],'@ray',u(.18,.6))
        for i in range(45):
            oval(u(0,W),u(-5,30),u(15,120),u(1,7),'affcf5',u(.08,.22))
        return
    sx,sy=(1235,88) if key in ('temple','volcano') else (745,76)
    oval(sx,sy,500,390,glow('sun','fff6a2'),.67)
    oval(sx,sy,48,48,'fff5c1',.92)
    oval(sx,sy,42,42,'fffef3')
    if key=='ice':
        grad('aurora',[('4afcc1',0),('83ffe7',.6),('88fced',0)])
        path('M0 0H1750C1300 29 1320 180 820 81S510 215 0 116Z','@aurora')
        for i in range(60): spark(u(0,W),u(0,180),u(.12,.56),a=u(.35,.88))
    grad('cloud','fffef4 ffffee c6eeef' if key not in ('temple','volcano') else 'fff4bc ffc485 f48966')
    for x,y,s in [(93,119,1.24),(327,49,.57),(640,145,.84),(922,92,.53),(1204,159,1.17),(1428,66,.81),(1770,112,1.43)]:
        cloud(x+u(-55,55),y+u(-20,20),s)


def rock(x,y,w,h,base,a=1,tilt=0):
    # Asymmetric chipped stones with a recessed lower seam and a sunlit shoulder.
    group(x,y,1,tilt,a=a)
    v=[(-w*.54,h*.14),(-w*u(.27,.49),-h*u(.19,.4)),(-w*u(.03,.22),-h*.52),(w*u(.09,.32),-h*u(.31,.49)),(w*.5,-h*.04),(w*.38,h*.31),(w*.04,h*.46),(-w*.36,h*.39)]
    poly([(xx,yy+h*.10) for xx,yy in v],dark,.64)
    poly(v,base)
    m=(w*u(-.17,.21),-h*u(.04,.21))
    poly([*v[:4],m],light,.18)
    poly([m,*v[3:6]],dark,.33)
    poly([v[0],v[7],v[6],v[5],m,(-w*.15,h*.16)],dark,.17)
    line('M'+pts(v[1:4]),light,round(min(w*.055,2),1),.34)
    end()


def crack(x,y,s,angle=0,a=.55):
    group(x,y,s,angle,a=a)
    v=[(0,0),(15,32),(7,49),(28,81),(22,108),(32,123),(24,109),(33,80),(12,49),(20,30)]
    poly([(xx+2,yy+2) for xx,yy in v],light,.31)
    poly(v,dark)
    path('M11 43L-21 51L-41 76L-19 55L7 49M30 78L47 69L71 78L48 66L27 76',dark)
    end()


def strata():
    rect(0,CUT,W,H-CUT,grad('bed',ground))
    glow('pool',light)
    oval(570,445,870,480,'@pool',.18)
    oval(1520,765,660,540,'@pool',.10)
    # Slipping shelves and broken bedding planes rather than repeated horizontal bands.
    for i,(y,amp) in enumerate(((371,55),(505,99),(670,102),(812,120),(1014,123))):
        v=contour(y,amp,ri(150,260),u(1,7))
        d=spline(v) if key not in ('ice','volcano','space') else 'M'+pts(v)
        fill=grad('layer'+str(i),[(dark,.37),(dark,.14),(dark,0)])
        path(d+'V1220H-100Z',fill)
        line(d,light,2.5,.11)
        for j in range(0,len(v)-3,3):
            slab=v[j:j+ri(2,4)]
            for t in (1,-1):
                shifted=[(x,y+t*u(6,43)) for x,y in slab]
                sub=spline(shifted) if key not in ('ice','volcano','space') else 'M'+pts(shifted)
                if len(slab)>2:
                    back=[(x,y+t*u(6,19)) for x,y in reversed(shifted[1:-1])]
                    path(sub+'L'+pts(back)+'Z',light if t==-1 else dark,a=u(.04,.10))
    for i in range(56):
        x,y,s=u(-10,W),u(320,1100),u(.32,1.8)
        group(x,y,s,u(-26,25),u(.28,.88))
        path('M-87 8Q-44 6 -9 -8Q26 -22 100 -10Q43 -10 9 2Q-21 12 -87 8',pick([light,dark]),a=u(.042,.102))
        end()
    for i in range(670):
        x,y=u(0,W),u(291,H)
        w=u(.6,3.8)
        oval(x,y,w,w*u(.45,1),pick([dark,light,dark]),u(.05,.21))
    # Curved stone lenses catch the light mainly on their upper-left lips.
    grad('fold',[(light,.15),(light,.05),(dark,.2),(dark,0)],(.32,.13,.55,.94))
    grad('shade',[(ground[-1],.65),(dark,.32),(dark,0)])
    for x,y,s,rot in [(32,443,.98,-11),(449,654,.83,12),(1302,405,.69,-12),(1733,614,1.25,13),(928,791,.68,-9),(166,911,1.25,4),(1324,995,1.08,-9)]:
        group(x+u(-103,103),y+u(-38,38),s,rot+u(-7,7),s*u(.74,1.14),a=u(.44,.91))
        path('M-281 61C-157 63 -157 -36 -50 -34C61 -34 85 -1 236 -57Q165 54 63 37C-112 11 -112 101 -281 61','@shade')
        path('M-233 47C-139 13 -139 -52 -52 -57C42 -61 69 2 236 -57Q109 5 -24 -27Q-96 -46 -150 6Q-195 40 -233 47','@fold')
        path('M-191 28Q-117 -63 -52 -55Q6 -54 60 -36Q-67 -64 -108 -29Q-138 -12 -191 28M-86 -11Q-62 -25 -17 -20Q-58 -21 -86 -11M154 -14Q190 -27 222 -48Q186 -19 154 -14',light,a=.18)
        end()
    # Edge shade focuses the eye without covering the playfield.
    rect(0,CUT,W,H-CUT,grad('edge',[(dark,.42),(dark,0),(dark,0),(dark,0),(dark,.38)],(0,0,1,0)))


def root(x,y,s,flip=1):
    group(x,y,s*flip,u(-18,18),s)
    path('M-16 0C-21 33 9 37 4 65S-26 99 3 139Q-14 112 8 83C14 72 18 49 4 36Q-10 19 7 0M6 61Q20 56 30 69T63 89Q42 86 36 67T9 50M-7 41Q-12 32 -34 48T-66 53Q-45 64 -31 53T-2 47',dark,a=.92)
    path('M-10 0Q-14 22 3 41T6 78Q17 56 6 38T0 0M-4 96Q-12 108 -3 125Q-8 110 -4 96M14 54Q29 56 34 68Q33 55 14 54',light,a=.31)
    end()


def geology():
    for i in range(25):
        x,y=u(-20,W),u(339,1075)
        a=.68 if x<185 or x>1735 else .36
        crack(x,y,u(.27,.98),u(-79,68),a)
    for i in range(67):
        x,y=u(0,W),u(319,1080)
        k=min(1,max(0,(y-270)/810))
        c=mix(ground[int(k*4)],ground[int(k*4)+1],k*4%1)
        w=u(13,66)
        for j in range(ri(1,3)):
            rock(x,y,w,w*u(.53,.91),mix(c,pick([light,dark]),u(.06,.23)),u(.32,.58),u(-47,47))
            x+=w*u(.56,1.06)
            y+=w*u(-.6,.62)
            w*=.48
    local_geology()
    # Oblique cave openings and seams disappearing through the frame.
    for x,y,s,flip in [(0,565,1,1),(1920,792,1.15,-1),(0,1030,1.34,1),(1920,407,.64,-1)]:
        group(x,y,s*flip,0,s,a=.77)
        path('M-5 -158L54 -119Q65 -87 109 -72L159 -55L197 11L150 53L102 61L48 120L-5 135Z',dark,a=.48)
        path('M-5 -87L40 -71L72 -50L126 -34L165 7L84 65L-5 93Z',dark,a=.78)
        path('M0 -76L61 -43L124 -26L153 13L105 -13L49 -19L-2 19Z',ground[-1],a=.67)
        path('M163 7L110 44L56 52L0 86L0 99L52 59L119 46Z',light,a=.22)
        for xx,yy,w in [(10,-122,120),(70,-82,86),(139,-60,59),(179,-35,30),(5,91,106),(78,62,84),(146,42,61),(193,15,36),(221,0,18)]:
            rock(xx,yy,w,w*u(.56,.92),mix(ground[2],dark,u(.08,.6)),.95,u(-28,28))
        seam()
        end()
    if key in ('meadow','jungle','temple'):
        for x in (18,159,256,460,608,691,829,1113,1270,1420,1695,1810,1907):
            root(x+u(-45,45),305,u(.33,1.04)*(1.6 if key=='jungle' else 1),pick([1,-1]))
    rect(0,270,W,168,grad('under',[('130f1a',.59),('150f17',.12),('130e16',0)]))


def leafy(x,y,s,col,back=False):
    group(x,y,s)
    path('M-50 14Q-64 -3 -43 -18Q-45 -37 -22 -35C-8 -64 28 -53 30 -32Q54 -35 48 -10Q68 8 47 21Q34 36 9 28Q-5 42 -24 27Q-46 31 -50 14',col)
    if not back:
        path('M-49 15Q-27 21 -22 7Q-8 16 3 1Q24 13 25 -9Q43 0 48 -10Q67 9 47 21Q34 36 9 28Q-5 42 -24 27Q-47 30 -49 15','073b38',a=.4)
        path('M-43 -18Q-43 -38 -22 -35C-8 -64 28 -53 30 -32Q14 -42 7 -28Q-14 -32 -13 -20Q-27 -27 -43 -18','eeff77',a=.53)
        path('M-32 -1Q-26 -12 -18 -9Q-21 -3 -32 -1M-14 -12Q-8 -23 1 -17Q-5 -10 -14 -12M21 -20Q25 -28 35 -24Q33 -18 21 -20','eaff7f',a=.46)
    end()


def oak(x,y,s,far=False):
    group(x,y,s)
    path('M-32 5C1 -16 -21 -68 -54 -86L-42 -89L-10 -64L-18 -129L3 -120L5 -67Q29 -79 45 -114L54 -106Q47 -75 15 -52Q8 -17 31 2Z','345943' if far else '5c3630')
    if not far:
        path('M-18 1Q-2 -29 -17 -61L-8 -52L-11 -111L-1 -88Q-5 -40 2 -27L-1 -7L-6 -26Z','bc7140')
        path('M-5 -10Q1 -26 -4 -48M-21 -71L-42 -83L-11 -57M15 -59L40 -87','e99749',a=.65)
    for xx,yy,z,c in [(-47,-95,.92,'257749'),(54,-98,.83,'21804b'),(-9,-101,1.04,'358b31'),(20,-143,1.05,'56a72c'),(-34,-134,.85,'77bf24'),(-5,-159,.72,'8fcb23')]:
        leafy(xx,yy,z,'4f9e67' if far else c,far)
    end()


def meadow_horizon():
    grad('hill','b6ec74 5db76a 3b9871')
    path('M-10 139Q75 77 211 138T461 143Q582 85 743 168T1100 169Q1210 152 1289 99Q1386 32 1576 144T1930 108V270H-10Z','84cbbb')
    path('M0 186Q187 76 373 169C680 301 795 97 1036 180Q1241 225 1473 128Q1745 74 1920 198V270H0Z','@hill')
    path('M599 232Q892 121 1061 190C899 153 832 212 816 250Z','dafa7d',a=.7)
    for x in range(-10,1950,24):
        y=220+23*sin(x*.008)
        if x<460 or x>1050 or 670<x<790: leafy(x,y,u(.18,.55),'429974',True)
    path('M0 192C267 129 407 222 604 209S953 247 1101 208S1495 150 1920 213V270H0Z','79c43a')
    path('M0 194C268 133 387 228 604 209Q482 229 224 210Z M984 236C1231 166 1327 165 1615 188C1281 177 1234 221 1139 246Z','b9e64a')
    for x,y,s in [(295,208,.42),(233,203,.28),(1220,210,.34),(1265,207,.25),(1372,197,.35),(1790,206,.46)]: oak(x,y,s,True)
    for x,y,s in [(806,72,.7),(847,54,.95),(881,66,.53),(1120,120,.76)]:
        group(x,y,s)
        path('M-15 -4Q-4 -6 0 0Q6 -9 17 -7Q4 -4 1 5L-2 4Q-4 0 -15 -4','396a86')
        end()


def mine():
    group(485,261,1)
    grad('boards','d57c3b 9c4429 71312a',(.1,0,.3,1))
    grad('roof','ff9750 db482d 952a2b')
    # Timber headframe and cable sheave.
    line('M-380 -61Q-225 -68 -21 -195M-380 -55Q-210 -58 -18 -189','514342',2.6)
    for x in (-39,39):
        group(x,0,1,5 if x<0 else -5)
        rect(-8,-206,16,211,'55302a',r=2)
        rect(-6,-206,7,211,'ce783b',r=2)
        rect(-6,-206,2,211,'ffbd62')
        end()
    line('M-36 -20L27 -115L-20 -171M37 -22L-26 -115L22 -170','6c3926',10)
    line('M-36 -23L26 -115L-20 -172M37 -25L-26 -115L22 -171','d78e46',4)
    for y in (-168,-110,-57):
        rect(-48,y,96,11,'713321',r=2)
        rect(-48,y,96,4,'f9a94f',r=2)
        for x in (-32,32): oval(x,y+5,2.8,2.8,'484044')
    group(0,-191)
    oval(0,0,26,26,'403437')
    oval(0,0,21,21,'94bdad')
    oval(0,0,18,18,'4f4843')
    for a in (0,45,90,135):
        group(angle=a); rect(-2,-18,4,36,'af7850'); end()
    oval(0,0,7,7,'ed9147'); oval(-1,-1,4,4,'594035')
    end()
    path('M-47 -207L-49 -221L-7 -237L41 -226L48 -212L-3 -224Z','80312a')
    path('M-50 -218L-9 -240L40 -228L45 -219L-6 -229Z','@roof')
    line('M-50 -218L-9 -240L40 -228','ffd585',3)
    # Shed with offset gable, shadowed entrance, beams and a tin chimney.
    group(73,3,.98)
    rect(49,-139,22,75,'583c3d'); rect(52,-139,7,63,'af7561'); rect(44,-147,32,11,'554043',r=2)
    path('M-102 0V-76L-43 -131L104 -74V0Z','@boards','592e27',4)
    for y in range(-65,0,13):
        line(f'M-100 {y}H101','572929',2,.7)
        line(f'M-99 {y+2}H100','f69450',1,.63)
    path('M16 -72H105V-4H16Z','491e24',a=.32)
    path('M-58 -131L49 -125L125 -69L19 -64Z','@roof','6a2f26',4)
    for x in range(-44,47,17): line(f'M{x} -124l69 53','ffb663',2,.59)
    path('M-121 -62L-58 -139L25 -70L15 -58L-55 -114L-110 -52Z','7a3326','522c27',3)
    line('M-120 -66L-58 -138L26 -71L122 -74','ffae53',6)
    line('M-120 -68L-58 -140L24 -74','ffe498',2)
    rect(-94,-61,12,61,'69382c'); rect(9,-61,12,61,'69382c'); rect(98,-65,8,68,'5c312b')
    path('M-78 0V-38Q-49 -74 -21 -38V0Z','281f27','e99248',5)
    path('M-67 -1V-37L-55 -46L-67 -25V-1M-42 -13L-29 -33V-6','92532e')
    for x in (43,68):
        rect(x,-47,20,25,'ffd886',r=1); rect(x,-47,20,6,'ff9f4b'); rect(x+9,-47,3,25,'773626')
    rect(39,-23,53,5,'562824')
    oval(-53,-82,12,12,'58322b'); oval(-53,-82,8,8,'ffc573'); rect(-55,-91,4,18,'794432')
    end(); end()


def meadow_scene():
    path('M0 208Q149 166 363 227T720 250Q887 229 1040 244C1310 271 1510 140 1920 210V270H0Z',grad('pasture','92d627 398633'))
    oak(1698,238,.8); oak(1527,253,1.14); oak(83,251,.78)
    mine()
    for x,y,s in [(244,242,.83),(314,245,.96),(365,247,.55),(413,261,.41),(658,258,.49),(1325,236,.61),(1431,239,.75),(1628,245,.74),(1799,235,1.12),(1899,242,.82)]:
        leafy(x,y,s,pick(['448f2c','66ac26','70b42a']))
    for start,count,ang in [(90,6,4),(632,5,1),(1125,7,-4),(1640,6,-3)]:
        group(start,266 if ang<0 else 253,1,ang)
        for y in (-24,-12):
            rect(-4,y,count*40-30,7,'7b4929',r=2); rect(-4,y,count*40-30,3,'e39344',r=1)
        for i in range(count):
            group(40*i,0,1,u(-7,7))
            path('M-6 9V-34L0 -41L6 -34V9','9c572c','643524',1.6)
            path('M-5 5V-34L0 -40V5','ffc567'); oval(1,-21,2,2,'543327'); end()
        end()


def mesa(x,y,s,c):
    group(x,y,s)
    path('M-116 1L-72 -42L-66 -93L-49 -99L-45 -143L-38 -155L22 -157L33 -139L34 -94L64 -85L74 -29L108 0Z',c)
    path('M-45 -143L-38 -155L22 -157L5 -141L2 -85L-26 -77L-31 -43L-79 -24L-68 -61L-66 -93L-49 -99Z','ffe89e',a=.45)
    path('M25 -149L31 -135L35 -93L63 -85L72 -34L93 -13L51 -31L40 -68L12 -85Z','863952',a=.43)
    path('M-45 -122L33 -130L33 -115L-46 -112M-68 -68L65 -75L66 -65L-68 -63M-74 -37L-38 -42L18 -41L-84 -26','a84239',a=.41)
    path('M-40 -153L-6 -153L-21 -148L-32 -106L-33 -146M-63 -90L-27 -94L-54 -84L-61 -58','ffdea4')
    end()


def desert_horizon():
    path('M0 144L273 99L409 155L663 105L849 176L1248 138L1506 160L1771 103L1920 151V270H0Z','eebd8a')
    for x,y,s in [(148,214,.72),(254,179,.42),(447,214,1.06),(581,204,.74),(1222,223,.6),(1741,211,1.03),(1884,187,.58)]: mesa(x,y,s,'ce7751')
    path('M0 196Q175 118 427 183T832 195Q987 135 1197 185T1584 170T1920 158V270H0Z',grad('dunes','ffe49a f5ac56 e77541'))
    path('M0 197Q175 116 427 183T832 195C550 240 236 122 320 209ZM887 179Q1007 146 1174 180Q996 152 1067 218Z','fff2b1',a=.8)
    path('M111 232Q382 158 658 230T1110 196Q1190 193 1378 238L1666 195L1920 188V270H111Z','dc8138')


def cactus(x,y,s,flip=1):
    group(x,y,s*flip,0,s)
    d='M-13 4L-13 -46Q-52 -45 -52 -76L-52 -101Q-43 -120 -34 -103V-78Q-33 -66 -13 -69V-135Q0 -162 14 -135V-96Q37 -92 33 -119V-134Q44 -146 52 -134V-114Q52 -74 14 -75V3Z'
    path(d,'@cactus','693c34',3)
    line('M-6 -6V-130M-44 -98V-71Q-44 -55 -10 -57M13 -85Q43 -84 42 -110V-130','cce765',4,.93)
    line('M6 -123V-11','22583f',3)
    path('M-4 -144Q-22 -167 -7 -163L-4 -175Q6 -176 6 -162Q22 -172 6 -145Z','ff5f58','983234',2)
    for i in range(17):
        x,y=pick([-12,2,12]),u(-126,-8)
        path(f'M{x} {y:.1f}l-5 -6l6 3l4 -4l-2 7','fff1ad',a=.86)
    end()


def desert_scene():
    grad('cactus','bedd5c 529e58 1d594d',(0,0,.87,.21))
    # Red sandstone arch, carved through by the wind.
    group(1470,250,1.11)
    path('M-189 12L-137 -56L-118 -117L-84 -150L-76 -181L-6 -197L66 -174L101 -138L126 -73L182 12H64Q65 -29 52 -65Q24 -140 -28 -102Q-63 -78 -77 12Z',grad('sandstone','ffa659 df6339 9e3933 763034'),'8d3d33',3)
    path('M-97 7Q-84 -117 -23 -128Q52 -141 70 -51L79 10H64Q65 -29 52 -65Q24 -140 -28 -102Q-63 -78 -77 12Z','7c3232')
    path('M-187 9L-136 -56L-118 -117L-84 -150L-76 -181L-6 -197L66 -174L-22 -177L-50 -157L-51 -136L-90 -111L-90 -85L-109 -72L-131 -21Z','ffaf54')
    path('M66 -173L102 -135L115 -94L73 -106L37 -158M86 -91L120 -81L147 -26L112 -38L99 -65','b54532')
    path('M-112 -121L-72 -147L43 -154L84 -138L-57 -136M-127 -73L-76 -79L-84 -65L-140 -53M65 -83L118 -78L123 -69L72 -72','ffbe6e',a=.61)
    line('M-84 -152L-75 -180L-6 -197L55 -177','ffeeaa',4)
    end()
    path('M0 217Q215 170 439 230T977 242T1346 242Q1640 183 1920 228V277H0Z',grad('dust','ffe08a ffac50 e77938'))
    for x,y,s in [(67,239,.42),(249,235,1.09),(342,239,.47),(704,250,.3),(1677,231,.68),(1823,244,.94)]: cactus(x,y,s,pick([-1,1]))
    for i in range(46):
        x=pick([u(0,406),u(1330,W)])
        rock(x,u(231,269),u(14,87),u(16,46),pick(['bf4f30','e98d49','d8693e']),tilt=u(-24,24))


def peaks(centers,c,shade,snow=None):
    for x,y,w in centers:
        group(x,y,w/200,0,(268-y)/224)
        path('M-267 230L-103 111L-71 94L-37 39L-17 33L0 0L48 43L74 89L92 99L117 147L213 230Z',c)
        path('M0 0L48 43L74 89L92 99L117 147L213 230H84L55 136L30 128L19 78L-3 70Z',shade)
        path('M-236 217L-99 112L-71 94L-38 42L-86 134L-51 120L-149 205L-101 150M-55 169L-5 73L-11 120L10 150L2 199','ffffff',a=.23)
        if snow:
            path('M-99 110L-69 90L-37 39L-17 33L0 0L48 43L74 89L92 99L102 120L64 98L51 110L19 78L-1 97L-15 68L-48 106L-42 78Z',snow)
            path('M0 0L48 43L74 89L92 99L102 120L64 98L51 110L19 78L33 81L10 32','a4eaf9')
        end()


def ice_horizon():
    peaks([(72,44,247),(415,68,309),(705,102,258),(1187,80,340),(1460,25,265),(1760,92,370)],'92d9f3','549dd9','edffff')
    peaks([(217,29,244),(495,112,240),(918,152,365),(1370,109,318),(1754,63,295)],'679edb','3d69ad','ffffff')
    path('M0 172Q190 149 496 195T1114 196T1721 172L1920 197V270H0Z',grad('lake','edffff 72dff6 579fe8'))
    for i in range(42): oval(u(0,W),u(194,261),u(7,108),u(.5,2.1),'ffffff',u(.3,.8))


def fir(x,y,s):
    group(x,y,s)
    rect(-7,-90,14,94,'463c54')
    for i in range(4):
        group(0,-34*i,.99-i*.16)
        path('M-68 -8Q-34 -23 0 -101Q26 -42 62 -14L43 -12L57 -2L9 -9L0 2L-20 -9L-60 1L-38 -13Z','21447e')
        path('M-61 -16Q-29 -42 -1 -106Q30 -47 60 -24Q59 -7 33 -19Q36 -4 13 -18Q-1 -1 -11 -17Q-21 -6 -34 -19Q-50 -4 -61 -16','b0f2fc')
        path('M-62 -16Q-25 -54 -1 -106L13 -78L7 -52L24 -31L-3 -41Q-14 -23 -21 -33L-46 -20Q-47 -8 -62 -16','ffffff')
        end()
    end()


def ice_scene():
    for x in list(range(0,706,37))+list(range(1190,1950,42)):
        fir(x,u(213,242),u(.19,.47))
    path('M0 212Q147 166 534 225T1033 238Q1347 163 1920 200V270H0Z',grad('snow','edfefe b2faff 61c9f0'))
    # Dome of individually fitted blue ice blocks.
    group(478,226,1.05)
    path('M-117 0Q-110 -126 0 -124Q110 -124 118 0Z',grad('dome','ffffff b5f5ff 64aff1 3e75c8',(0,.2,.82,.76)),'3375b6',4)
    for y,w in [(-92,78),(-60,100),(-27,113)]:
        line(f'M{-w} {y}q{w} 12 {2*w} 0','448cca',3)
        line(f'M{-w+1} {y+3}q{w} 12 {2*w-2} 0','ffffff',2,.7)
    line('M-24 -120L-44 -88M31 -119L46 -88M-68 -90L-79 -58M0 -86L1 -54M76 -90L84 -57M-43 -55L-48 -22M38 -54L41 -22M-84 -24L-87 0M-9 -21V0','508abe',3)
    path('M37 1Q36 -68 87 -67H114Q165 -68 163 4Z','78bff4','3772b9',3)
    path('M66 2Q65 -66 114 -67Q153 -66 164 3Z','d7fdff')
    path('M80 5Q81 -51 114 -51Q147 -51 149 5Z','263770')
    line('M81 -44L94 -36M114 -67V-51M147 -48L136 -35','69a5e0',3)
    end()
    for x,y,s in [(47,250,1.13),(202,238,.87),(286,241,.5),(1361,228,.6),(1496,232,1.25),(1617,230,.79),(1863,244,1.05)]: fir(x,y,s)
    path('M0 243Q290 204 631 240T1230 242Q1501 207 1920 233V270H0Z','f7ffff')
    for i in range(92):
        x,y,r=u(0,W),u(0,242),u(1,3.8)
        oval(x,y,r,r,'ffffff',u(.4,.87))


def palm_leaf(x,y,s,angle,color,flip=1):
    group(x,y,s*flip,angle,s)
    path('M0 0C12 -55 70 -106 133 -79Q107 -78 95 -62L84 -63L91 -56L68 -40L47 -46L60 -34L36 -19L26 -26L31 -16Z',color)
    path('M0 0Q30 -93 133 -79Q47 -71 0 0','cefc51',a=.54)
    line('M5 -5Q56 -76 121 -78','e2ff80',2,.43)
    end()


def jungle_horizon():
    for x,y,s in [(57,185,1.11),(348,209,.77),(655,247,.69),(1150,223,.5),(1539,245,1),(1852,203,1.06)]:
        group(x,y,s)
        path('M-208 96V-28L-164 -40L-140 -129Q-122 -200 -32 -177L-26 -139L42 -132L85 -59L142 -54L196 124Z','549e80')
        path('M-141 -129L-116 -164L-64 -171L-81 -72L-110 -91L-121 -55L-147 -19Z','9bcd84')
        for j in range(10): leafy(u(-142,49),u(-154,-115),u(.3,.65),'6ebf66',True)
        end()
    for x in range(0,2000,37): leafy(x,202+35*sin(x/145),u(.43,.98),'2a8267',True)
    # Double falls and stepped basalt cliff.
    group(515,247,1)
    path('M-278 29V-145L-199 -183L2 -175L83 -141L105 -47L203 -31V30Z','235653')
    path('M-206 -164L-91 -180L-115 -126L-178 -121L-181 -86L-222 -60M35 -148L71 -143L100 -56L57 -78Z','40896d')
    grad('falls','ecffec 77e8d4 39bdcf b4fce5')
    path('M-153 -173Q-130 -158 -150 2L-22 2Q-21 -163 -58 -175M-33 -171Q6 -168 3 12H45Q44 -158 -9 -169','@falls')
    for x in (-144,-124,-101,-80,-70,-32,-17):
        path(f'M{x} -166q32 29 21 155q19 -122 -11 -155','f0fff8',a=u(.4,.94))
    for i in range(15): oval(u(-188,50),u(-18,3),u(14,47),u(9,24),'c2ffed',.62)
    end()
    for x in range(0,1950,28):
        if x<342 or x>560: leafy(x,229+20*cos(x/170),u(.4,.82),'1e7155',True)
    path('M0 251Q565 203 1920 251V270H0Z','7ace97')


def jungle_scene():
    # Giant buttress roots framing the falls, lianas with hanging leaves.
    for x,s in [(108,1),(1747,-1)]:
        group(x,268,s,0,1)
        path('M-162 7Q-11 -66 -52 -160L-101 -221L-52 -280L20 -160Q45 -200 95 -271L143 -268Q33 -154 48 -109C56 -52 109 -25 240 6Z','563431','173c31',5)
        path('M-157 4Q-16 -55 -48 -164L-91 -222L-74 -254L-19 -134L-12 -167Q8 -46 -84 -19L-24 -47L-43 3M24 -143L91 -242L55 -175','a56135')
        path('M14 -127Q-24 -35 88 3L40 -48L147 -6Q60 -50 14 -127','3c2c29')
        line('M-44 -195Q6 -105 -68 -45M-40 -37Q10 -83 4 -142','c3833f',5)
        for i in range(4):
            xx=125+i*44; yy=u(-192,-90)
            line(f'M{xx} -290Q{xx-36} {yy+42:.1f} {xx+24} {yy:.1f}T{xx+96} -294','164735',round(u(4,8),1))
            for j in range(3): palm_leaf(xx+7,yy-j*22,.22,u(66,106),'408e2a',pick([-1,1]))
        for xx in range(-134,350,48): leafy(xx,-253-u(0,47),u(.81,1.6),pick(['246c32','34852b','55a622']))
        end()
    for x in [15,112,225,313,603,727,1284,1438,1582,1812,1896]:
        for _ in range(7): palm_leaf(x,263,u(.31,.9),u(-54,48),pick(['1e7636','55a929','8abf21']),pick([-1,1]))
    for x,y in [(214,187),(241,209),(1401,223),(1674,189),(1798,168)]:
        group(x,y,u(.72,1.12))
        for ang in range(0,360,72):
            group(angle=ang); path('M0 0Q-26 -21 -9 -30Q16 -37 9 -14Z','ff5855','a12940',2); path('M0 0L-6 -26L6 -12','ff9b52'); end()
        oval(0,0,8,8,'ffd781'); end()


def coral(x,y,s,c):
    group(x,y,s)
    d='M-8 4Q-4 -31 -30 -44L-48 -47Q-79 -53 -72 -82Q-63 -90 -59 -78L-52 -64L-36 -60Q-47 -84 -41 -100Q-33 -111 -27 -96L-21 -69L-4 -52Q6 -77 -6 -102L-15 -119Q-18 -132 -6 -129L10 -113Q17 -142 30 -132Q36 -128 22 -97L20 -74Q42 -73 47 -100Q58 -113 61 -98Q59 -66 37 -62L15 -51L11 -27Q32 -26 48 -43L62 -60Q77 -61 73 -46L51 -23L18 -10L16 3Z'
    path(d,c,'193d64',3)
    line('M-4 -12Q-6 -45 -37 -50L-56 -54M-6 -59L-24 -75L-32 -97M11 -57Q24 -73 44 -77M8 -82L-7 -118M20 -17L48 -29','fff6dd',3,.49)
    end()


def ocean_horizon():
    for i,c in enumerate(['409ab0','296e93']):
        v=contour(165+i*50,53,145,i*3)
        path(spline(v)+'V285H-90Z',c)
        for x,y in v:
            if 100<x<1900:
                for j in range(3):
                    group(x+u(-24,24),y+19,u(.35,.96),u(-23,23))
                    path('M-15 18Q-25 0 0 -35Q26 -54 -11 -95Q45 -70 20 -26Q-5 -5 13 22Z',c); end()
    # Sunken sailing ship, tilted masts and torn canvas.
    group(553,214,1.08,-11)
    path('M-193 -76L-153 -67Q-86 -32 70 -48L84 -80L151 -72L121 6L-115 20Q-161 -11 -193 -76Z','264569')
    path('M-180 -67Q-98 -25 71 -47L86 -78L144 -71L142 -63L96 -68L81 -34Q-98 -12 -180 -61Z','63abb3')
    for x in range(-112,119,35): oval(x,-16,8,8,'0e3553'); oval(x+1,-14,6,6,'397c9b')
    line('M-23 -29L-36 -180M65 -43L94 -148M-187 -66L-223 -88M-102 -145L33 -156M52 -116L146 -103','23486b',8)
    line('M-202 -73Q-55 -77 -38 -177Q22 -105 98 -146M-29 -164Q-70 -57 -137 -54','37698a',2)
    path('M-95 -145Q-126 -82 -86 -67L-73 -80L-62 -67L-49 -110L-45 -84L-17 -72L-12 -92L0 -72L31 -75Q10 -121 32 -154Z','82cbcb')
    path('M-96 -143L32 -154Q-69 -138 -86 -89L-90 -75Q-112 -100 -96 -143M56 -115L141 -103L114 -64L101 -77L86 -61L90 -86L80 -64L48 -71Z','ade3d8')
    path('M-37 -182Q-76 -198 -104 -172L-70 -168L-89 -154L-35 -161Z','eb7772')
    end()


def ocean_scene():
    path('M0 184Q180 167 469 219T923 232Q1290 246 1572 191Q1690 163 1920 205V270H0Z',grad('reef','3789a0 17517b 192e5d'))
    for x in (30,136,256,353,681,799,1201,1411,1521,1743,1830,1904):
        for i in range(6):
            group(x+u(-38,38),254,u(.41,1.24),u(-26,26))
            path('M-12 0C-46 -49 27 -68 -11 -123Q38 -108 9 -49Q-6 -21 18 -2Z',pick(['036377','1eb1a4','107885']))
            path('M-9 -4C-21 -48 20 -68 -7 -120Q30 -74 1 -39Z','78ebc4',a=.43); end()
    for x,s,c in [(70,1.28,'ab69bc'),(208,.82,'f47778'),(378,.51,'ff9675'),(679,.62,'b769b9'),(1348,.75,'bf6bb5'),(1510,1.49,'fe666e'),(1630,.93,'f79961'),(1810,.78,'bd68bd')]: coral(x,239,s,c)
    for i in range(71):
        x,y,r=u(0,W),u(0,227),u(2,10)
        group(x,y,r/10,a=u(.31,.82))
        oval(0,0,10,10,'bafff5',.28)
        line('M-8 5Q-14 -6 -3 -10Q8 -12 10 0Q10 8 1 10','dafff9',1.4)
        oval(-4,-5,3,2,'ffffff'); end()
    path('M0 230Q238 218 602 247Q1081 265 1298 242T1920 226V270H0Z',grad('beach','fff4ca 9ccbba 68a6a5'))


def volcano_horizon():
    peaks([(67,71,310),(318,139,390),(801,103,280),(1128,124,405),(1447,83,275),(1811,44,340)],'aa4050','792544')
    oval(485,85,412,243,glow('flame','ff9339'),.88)
    for i in range(17):
        x=487+u(-80,122); y=u(-18,65)
        r=100-y
        oval(x,y,r,r*.64,'692741',.47)
    path('M61 266Q311 202 394 82L429 66L473 79L524 64L556 75L571 100L603 111Q694 205 931 255Z',grad('cone','6c2031 933144 49203e'))
    path('M557 83L647 164L788 231L587 181L545 119L499 79M442 78L356 190L217 235L345 170Z','511e39')
    d='M327 201Q409 155 423 99L386 122L421 68L475 75L526 61L561 73L599 119L562 106L607 160L684 216L562 157L519 94L491 122L506 167L469 219L481 160L464 104L444 109L416 159Z'
    path(d,grad('eruption','ffffb6 ffa142 ff4b25 c82633'),'ff5322',5)
    line('M368 171L418 136L437 86L469 88L500 77L543 78L560 94M482 163L475 121L484 96M534 97L563 147L611 174','fff286',4)
    for i in range(58):
        group(u(307,655),u(-14,82),u(.15,.85),u(-58,58))
        path('M0 18Q-11 -3 -1 -10Q8 -9 0 18',pick(['ff7a36','ffe484','fb4535'])); end()
    peaks([(5,100,318),(923,183,326),(1361,145,370),(1627,111,270),(1871,86,226)],'5f2641','411d36')


def volcano_scene():
    rect(0,213,W,57,grad('lake','fb5932 ffbc4c ffe488'))
    for i in range(55): oval(u(0,W),u(214,270),u(15,148),u(.6,4),'ff532c',u(.18,.73))
    for x in list(range(-12,349,47))+list(range(1260,1958,45)):
        h=u(44,119)+105*max(0,cos((x-1589)*.019))
        group(x,272,1,u(-13,13),h/157)
        path('M-35 10V-134L-19 -156L16 -151L37 -139L32 9Z','452038','301c36',4)
        path('M-35 -134L0 -120L37 -139L16 -151L-19 -156Z','a34c50')
        path('M-34 -134L0 -120L-1 -16L-26 -3Z','703143')
        path('M-36 -133L0 -120L-23 -121L-29 -88L-31 -114M-35 -136L-16 -157L10 -152L-13 -150Z','ff8c45')
        path('M0 -123L34 -138L30 -85L15 -77L18 -55L-2 -48Z','27182f',a=.68)
        end()
    for i in range(42):
        x=pick([u(-9,710),u(1147,1930)])
        rock(x,u(248,265),u(38,129),u(21,61),'663045',tilt=u(-34,34))
    for i in range(76):
        x,y,r=u(0,W),u(0,262),u(1,4)
        oval(x,y,r,r*1.36,'ffa152',.75)


def temple_horizon():
    path('M0 91Q184 144 329 56Q461 6 603 114T851 151Q993 69 1137 155Q1324 214 1475 88Q1659 3 1920 130V270H0Z','bd7c85')
    for x in range(-20,1980,54):
        y=173+39*sin(x*.006)
        group(x,y,u(.45,1.05))
        path('M-41 140V-21L-6 -27L4 -57L16 -27L41 -21V140Z','825775')
        rect(-48,-26,91,9,'85576d'); end()
    path('M0 177Q342 119 775 212Q1017 234 1327 182Q1751 143 1920 210V270H0Z','5f4265')
    rect(0,222,W,48,grad('lake','ffd09a e28c79'))
    for i in range(32): oval(u(0,W),u(223,268),u(9,85),u(.3,2),'ffe6be',.65)


def pillar(x,y,s,angle):
    group(x,y,s,angle)
    path('M-33 3L-25 -148L24 -148L31 3Z','@column','553448',3)
    line('M-18 -9L-14 -144M-4 -9V-144M11 -9V-144','a35a50',5,.82)
    line('M-20 -9L-16 -144M-6 -9V-144M9 -9V-144','ffce86',2)
    for y,w in [(-17,37),(-8,44),(-151,37),(-162,42),(-174,49)]:
        rect(-w,y,w*2,12,'9a5955',r=2); rect(-w,y,w*2,4,'ffc780',r=1)
    for i in range(-36,44,12): path(f'M{i} -167l6 5l6 -5l-6 -4Z','593a4f')
    for i in range(3):
        xx=u(-40,31)
        line(f'M{xx:.1f} -176q-25 47 1 {ri(54,109)}','40623a',4)
        for j in range(4):
            group(xx-11,-163+12*j,.45,70*(-1)**j)
            path('M0 0Q-11 -11 4 -31Q14 -18 0 0',pick(['639c46','86aa46'])); end()
    end()


def temple_scene():
    grad('column','ffcf8e e29362 a95d53 6d3c4d',(0,0,1,0))
    grad('block','f4a769 b96b56 794452')
    group(532,262,1.03)
    # Broken ceremonial stair and stone gateway, with a turquoise sun disk.
    for i in range(5):
        w=214-28*i; y=-27*i-28
        path(f'M{-w} {y+27}l14 -27h{2*w-28}l14 27Z','@block','61334a',2)
        rect(-w+7,y,2*w-14,6,'ffcd86',r=1)
        for xx in range(-w+25,w-12,46): rect(xx,y+5,2,18,'743544',.52)
    path('M-83 0L-51 -134H52L82 0Z','59334a','fcba74',4)
    for i in range(15):
        w=74-2*i
        rect(-w,-8-9*i,w*2,7,'d8845c'); rect(-w,-8-9*i,w*2,3,'ffc682')
    rect(-75,-196,150,61,'64354a')
    rect(-39,-189,78,54,'331f3b')
    for x in (-59,59):
        rect(x-18,-200,36,66,'@column'); rect(x-21,-145,42,11,'b76c58')
        path(f'M{x} -188l13 17l-13 17l-13 -17Z','77d0ac','733f44',3)
    for y,w in [(-205,96),(-219,76),(-229,39)]:
        rect(-w,y,w*2,15,'@block',r=2); rect(-w,y,w*2,4,'ffdd9f')
    oval(0,-204,30,30,'813e42'); oval(0,-205,26,26,'ffd887'); oval(0,-205,20,20,'285154')
    path('M0 -222L12 -205L0 -188L-12 -205Z','64f6df'); path('M0 -222L-1 -202L-12 -205Z','e6fff9')
    end()
    for x,s,a in [(64,1.21,-9),(234,.69,6),(1280,.6,-4),(1455,1.14,5),(1708,1.29,-4),(1890,.56,9)]: pillar(x,248,s,a)
    path('M1413 43L1509 36L1527 14L1658 8L1786 18L1773 40L1550 37L1513 56L1419 61Z','@block','653d4c',3)
    for i in range(61):
        x=pick([u(0,362),u(692,809),u(1170,W)])
        if i%2: leafy(x,u(230,264),u(.27,.63),'487447')
        else: rock(x,250,u(23,102),u(25,62),'a65e53',tilt=u(-35,35))


def space_horizon():
    oval(476,121,291,228,glow('aura','957eff'),.74)
    group(466,132,1,-15)
    path('M-105 -37C-321 -11 -311 52 8 48S308 -22 85 -36L84 -30C273 -9 258 28 2 25S-257 -9 -103 -24Z','eab1fd')
    oval(0,0,112,112,grad('gas','fff1d6 f8a993 da6cac 823d9f 3c2b85',(.2,0,.72,.89)))
    path('M-100 -51Q-21 -35 82 -76Q-2 -31 -100 -39ZM-109 -26Q-31 -6 96 -57Q-6 1 -112 -6ZM-111 6Q0 11 107 -31L110 -18Q27 21 -106 30Z','fff0c7',a=.55)
    path('M-93 61Q-40 89 105 13Q12 84 -77 78ZM-103 39Q-4 57 112 -3Q7 66 -99 52Z','78358e',a=.69)
    path('M-111 -13Q-100 -105 -8 -112Q-86 -91 -111 -13','ffffff')
    path('M-241 -10C-253 28 267 38 235 -12Q290 20 160 49Q21 82 -175 45Q-284 16 -241 -10Z',grad('rings','fff8be ffc5a1 de72cf'))
    line('M-247 -12C-313 68 217 98 245 -3','fff1bf',3)
    line('M-270 -7C-290 83 257 95 266 0','eee6ff',1.4)
    end()
    oval(1316,93,72,72,glow('moonlight','6bedff'),.71)
    oval(1316,93,40,40,grad('moon','f0ffff 5dcfff 4b68c5 2a2467',(.2,.1,.87,.54)))
    for x,y,w in [(1300,83,9),(1324,72,5),(1309,109,6),(1332,92,8)]: oval(x,y,w,w*.86,'3059aa',.36)
    for x,y,s in [(124,69,.51),(841,136,.89),(1590,29,.4),(1788,103,1.08)]:
        group(x,y,s,157)
        path('M0 0L149 -1L0 5',grad('shoot'+str(x),['d1f6ff',('dbfcff',0)],(0,0,1,0)))
        spark(0,1,.9); end()
    peaks([(7,118,270),(563,193,282),(881,178,250),(1220,165,265),(1723,146,411)],'6148ab','362778')


def space_scene():
    path('M0 175L137 196L281 188L396 222L526 204L914 248L1274 219L1600 173L1790 195L1920 165V270H0Z',grad('plain','808adc 473989 201e59'))
    grad('metal','d1fbff 7898da 3a397e 222054',(.15,0,.72,.8))
    # Deep-space listening array with dish, feed truss, domed observatory.
    group(1502,237,1)
    path('M-72 0L-36 -106L32 -106L73 0Z','@metal','191843',5)
    path('M-39 -7L-14 -81H6L22 -7Z','242159')
    rect(-69,-14,138,12,'799bec',r=4); rect(-75,-9,150,12,'323679',r=4)
    group(0,-130,1,-24)
    path('M-120 -18Q-5 144 123 -18Z','@metal','0d1949',5)
    path('M-117 -14Q6 25 120 -17Q85 22 71 20Q-48 45 -117 -14','3a338a')
    oval(0,-21,124,34,'8bb8ff'); oval(0,-25,116,28,'232865')
    oval(0,-22,77,17,'354391')
    line('M-96 -13L-3 -98L86 -19M-4 -98V-3','bceffd',4)
    rect(-13,-114,23,31,'535aad',r=4); rect(-15,-111,27,8,'8ffffb',r=2)
    oval(0,-110,34,34,glow('feed','49faff'),.7); end()
    oval(0,-92,20,20,'1c1e52'); oval(-1,-92,13,13,'7088e7'); oval(-2,-93,6,6,'4ff5fb')
    end()
    for x,s in [(1710,.94),(1838,.54),(274,.44)]:
        group(x,238,s)
        path('M-113 0Q-115 -111 0 -111T115 0Z','@metal','25275b',5)
        path('M-91 -32Q-94 -84 -29 -93Q-62 -74 -51 -34ZM-38 -33Q-52 -86 -11 -93Q14 -92 22 -34ZM33 -34Q24 -84 4 -93Q62 -92 87 -38Z','293b83')
        path('M-87 -44Q-75 -90 -29 -93Q-61 -70 -87 -44M-38 -66Q-37 -90 -11 -93Q-26 -86 -38 -66','5ddffb')
        rect(-122,-26,245,36,'302971',r=9); rect(-114,-23,228,8,'5cdcff',r=4); end()
    for i in range(40):
        x=pick([u(0,680),u(1240,W)])
        rock(x,u(234,275),u(47,150),u(23,79),'4d478b',tilt=u(-34,34))
    for x,y,s in [(106,84,.94),(212,138,.4),(744,97,.34),(1131,74,.24),(1831,59,.71)]:
        group(x,y,s,u(-38,38)); rock(0,0,117,83,'59528e'); oval(-14,-10,13,8,'44306a',.66); oval(18,7,6,5,'27205f',.56); end()


def seam():
    if key in ('meadow','desert','jungle','temple'):
        path('M-6 7Q15 11 33 -2T89 6L118 3L88 11Q51 -7 37 6T-4 18Z',light,a=.19)
        for i in range(14):
            x=u(-4,111); y=5+8*cos(x*.074)+u(-8,7)
            rock(x,y,u(3,14),u(4,11),mix(ground[1],dark,.45),.7)
    else:
        for x,y,s in [(28,69,1.05),(53,67,.72),(80,51,.49),(112,43,.27)]:
            group(x,y,s,u(-6,39))
            path('M-17 0L-15 -50L-5 -83L14 -54L18 -6L0 3Z',ground[1])
            path('M-17 0L-15 -50L-5 -83L-3 -46L-5 0Z',light,a=.65)
            path('M-3 -46L-5 -83L14 -54Z',light,a=.46)
            path('M-3 -46L14 -54L18 -6Z',dark,a=.35)
            end()


def local_geology():
    if key=='meadow':
        # Half-buried whorls and loose sediment lenses near the outer shelves.
        for x,y,s in [(305,818,.83),(1566,516,.55),(1330,1032,.72)]:
            group(x,y,s,u(-40,40),a=.22)
            path('M59 21C25 73 -57 63 -62 4S-7 -71 38 -48Q78 -25 59 21',dark)
            line('M61 20C17 84 -73 39 -48 -22C-31 -64 54 -61 48 -10C42 31 -20 40 -20 -2C-20 -27 18 -28 18 -7Q17 7 5 4',light,9)
            for ang in range(8,240,24):
                group(angle=ang); path('M45 1L64 8L46 5Z',light); end()
            end()
    elif key=='desert':
        for x,y,s in [(463,534,1.24),(1284,802,1.34),(583,932,.68),(1682,434,.74)]:
            group(x,y,s,u(-19,19),a=.25)
            for j in range(7):
                group(u(-21,21),j*10,u(.72,1.24),u(-2,2))
                path('M-229 0Q-135 -23 -36 -5T159 8L245 2Q127 28 -40 0Q-139 -18 -229 0',light if j%3 else dark)
                end()
            end()
        for x,y,s in [(237,682,.85),(1710,917,1.2)]:
            group(x,y,s,-21,a=.3)
            path('M-22 -24Q-21 -47 -47 -49Q-58 -20 -45 -8Q-68 -8 -71 18Q-44 36 -25 20L41 19Q51 42 91 24Q93 7 73 -4Q96 -26 72 -41Q49 -41 41 -21Z',light)
            path('M-46 -6L-36 7L39 4L62 20L-29 15L-51 20L-61 15Z',ground[2])
            end()
    elif key=='ice':
        for i in range(32):
            group(u(-80,1850),u(330,1040),u(.4,1.6),u(-68,70),a=u(.06,.2))
            path('M-57 -6L46 -54L163 -42L109 -16L74 59L-71 32L-1 18Z',dark)
            path('M-57 -6L46 -54L109 -16L163 -42L75 58L-14 1L-31 11Z',light)
            path('M46 -54L109 -16L163 -42L106 -10Z','d4ffff')
            line('M-57 -6L46 -54L163 -42M-5 3L74 59L109 -16','cfffee',2.5); end()
        for _ in range(19):
            x,y=u(0,W),u(365,1050)
            for i in range(ri(2,6)):
                r=u(1,7); oval(x+u(-21,19),y+u(-19,21),r,r,'bbfcff',u(.06,.22))
    elif key=='jungle':
        for x,y,s,rot in [(-60,405,2.97,-39),(1942,444,2.59,41),(84,610,2.4,-17),(1841,777,2.19,21)]:
            group(x,y,s,rot,a=.64)
            path('M-71 -62C27 -31 -34 21 68 60Q-11 40 -23 0C-11 31 5 70 64 94Q-38 71 -43 34Q-70 71 -38 122Q-80 82 -61 17L-78 -4Z',dark)
            line('M-48 -29C-6 -19 -48 30 35 80M-37 -34Q-16 24 7 31',light,2,.24)
            end()
        for i in range(30):
            x=pick([u(0,365),u(1580,W)])
            palm_leaf(x,u(321,H),u(.21,.65),u(-165,144),'3e6034',pick([1,-1]))
    elif key=='ocean':
        grad('shaft',[(light,.16),(light,0)])
        for x in (-163,282,319,793,1037,1440,1628):
            w=u(36,165)
            poly([(x,273),(x+w,273),(x+w*2+286,912),(x+183,899)],'@shaft')
        for x,y,s in [(315,503,.68),(433,891,1.12),(1496,737,.7),(1637,996,.92),(1166,431,.39)]:
            group(x,y,s,u(-34,34),a=.24)
            path('M0 42L-66 -10Q-80 -35 -51 -38Q-51 -64 -24 -56Q-8 -74 9 -58Q35 -64 39 -45Q65 -46 67 -21L11 40Z',light)
            for ang in [-44,-27,-9,9,27,44]:
                group(0,36,1,ang); path('M0 0L-8 -88L1 -90Z',ground[2]); end()
            end()
        for i in range(50):
            x=pick([u(0,350),u(1450,W)])
            y=u(352,H); r=u(2,14)
            oval(x,y,r,r,light,.06); oval(x-r*.31,y-r*.5,r*.27,r*.18,light,.33)
    elif key=='volcano':
        glow('magma','ff521b')
        for x,y,s,a in [(-46,604,1.42,-29),(1930,626,1.49,156),(-16,1032,1.8,-19),(1764,350,.95,14),(637,850,.74,-28),(1278,530,.64,-53)]:
            group(x,y,s,a,a=.7 if x<170 or x>1600 else .28)
            oval(132,6,249,85,'@magma',.52)
            d='M-3 -14L59 -6L98 -31L166 -9L227 -21L288 13L223 -12L166 3L98 -16L59 14L-5 8Z'
            path(d,'eb4927',dark,9)
            path('M-3 -7L60 0L98 -25L166 -3L226 -18L259 -2L220 -15L167 0L98 -22L57 8L-3 3Z','ffb03a')
            path('M59 0L73 49L121 72L81 46L69 -5M162 0L190 34L221 42L193 30L175 -3','e84e32')
            end()
    elif key=='temple':
        for i in range(9):
            x=pick([u(-50,176),u(1680,1937)])
            group(x,u(370,1040),u(.7,1.27),u(-26,24),a=.57)
            for j in range(3):
                w=u(93,167); dx=u(-54,24)
                rect(dx,54*j,w,51,ground[2],r=8)
                rect(dx,54*j,w,8,light,.34,r=4)
                rect(dx,54*j+42,w,11,dark,.48,r=5)
                if j==1:
                    for ix in range(3):
                        group(dx+20+30*ix,54*j+24,.65)
                        path('M-21 0L0 -19L20 0L0 21ZM-11 0L0 12L11 0L0 -10Z',light,a=.44); end()
            end()
        for x,y,s in [(360,732,.67),(1416,923,1.07),(1555,460,.59)]:
            group(x,y,s,u(-39,39),a=.24)
            oval(0,0,92,92,dark); oval(0,0,81,81,ground[1]); oval(0,0,54,54,dark)
            for ang in range(0,360,24):
                group(angle=ang); path('M-9 -69L0 -78L10 -69L1 -57Z',light); end()
            path('M-39 0L0 -41L39 0L0 43ZM-21 0L0 23L20 0L0 -22Z',light); end()
    elif key=='space':
        for i in range(36):
            group(u(0,W),u(330,1080),u(.24,1.23),u(-34,34),u(.17,.63),a=u(.16,.33))
            oval(0,0,82,65,light); oval(2,-5,80,66,ground[2]); oval(0,-5,66,51,dark)
            path('M-58 15Q-20 -44 61 -22Q80 37 6 42Q-26 49 -58 15',ground[2]); end()
        for i in range(24):
            group(u(0,W),u(290,990),u(.49,1.24),u(-70,70),a=.18)
            path('M-35 11L-11 -20L54 -10L81 22L110 14L83 31L51 -4L-3 -11Z','5caeff')
            path('M-11 -20L54 -10L58 -3Z','efacff'); end()


def grass():
    grad('turf',rim)
    for i in range(90):
        x=u(0,W); s=u(.3,.94)
        if 780<x<1140: s*=.3
        group(x,269,s,u(-14,14))
        path('M-23 7Q-20 -11 -35 -20Q-17 -17 -12 -7Q-20 -24 -10 -40Q-10 -23 -2 -19Q7 -39 22 -37Q6 -29 10 -10Q12 -21 32 -19Q20 -11 20 9Z',pick(rim[1:3]))
        path('M-4 -6Q-10 -19 -8 -29Q-4 -17 1 -13Q1 -28 17 -34Q2 -24 5 -7','e4fd61',a=.75)
        end()
    for i in range(22):
        x=u(5,W-5)
        if 700<x<1200: continue
        group(x,u(230,253),u(.42,.84),u(-24,24))
        line('M0 0Q-10 24 4 55',rim[2],4)
        path('M-4 39Q-16 17 -29 22Q-25 36 -4 39M-5 31Q-1 13 16 14Q11 27 -5 31',rim[1])
        c=pick(['fff5dc','ff9169','ffe8ed'])
        for ang in range(0,360,72):
            group(angle=ang); oval(0,-7,5,7,c); end()
        oval(0,0,5,5,'ffac4e'); end()
    edge=[(-12,305)]
    while edge[-1][0]<W+5: edge.append((edge[-1][0]+u(13,57),u(285,314)))
    for dy,col,alpha in [(15,dark,.64),(6,rim[-1],1),(0,'@turf',1)]:
        group(y=dy)
        path(spline(edge)+'L1990 265H-12Z',col,a=alpha); end()
    path('M0 264H1920V275Q1880 279 1810 274T1600 278T1420 272T1240 278T1080 275T810 279T490 277T180 275T0 276Z',rim[0])
    x=0
    while x<W:
        group(x,ri(265,277),u(.45,1.22),u(-12,12))
        path('M-16 0Q3 2 9 16L4 4Q16 4 25 10Q13 -5 4 -2Q0 -10 -9 -13L-5 -5Q-14 -10 -23 -7Z',pick([rim[0],rim[1],'a6df31']))
        end(); x+=u(6,26)
    for i in range(50):
        group(u(0,W),u(280,298),u(.34,.8),u(-35,35))
        path('M-18 -8Q-8 -16 4 -6T18 19Q9 10 -2 8Q7 15 1 33Q-2 14 -14 8Q-18 4 -18 -8Z',rim[2])
        path('M-15 -7Q-2 -7 2 6Q-2 -2 -15 -7',rim[0]); end()


def surface():
    if key in ('meadow','jungle'): grass()
    elif key=='temple':
        grad('top',rim)
        rect(0,268,W,54,dark)
        x=-19
        while x<W:
            w=u(80,196)
            h=u(42,73)
            group(x,267)
            path('M0 0H'+num(w)+'V'+num(h-12)+'l-15 12H14L0 32Z','@top',dark,3)
            path('M0 2H'+num(w)+'l-9 8H8Z',rim[0])
            rect(12,15,w-22,5,rim[3],.7,r=2)
            rect(12,21,w-22,2,rim[0],.57,r=1)
            for j in range(22,int(w)-16,23):
                group(j,31,.56)
                path('M-17 0L0 -13L16 0L0 14Z',rim[3]); path('M-17 0L0 14L16 0L0 8Z',rim[1]); end()
            if ri(0,3)==0: crack(w*.41,3,.37,19)
            end(); x+=w
        for i in range(21):
            x=pick([u(0,790),u(1170,W)])
            leafy(x,u(264,281),u(.1,.37),'537f39')
    elif key in ('desert','ocean','ice'):
        grad('top',rim)
        edge=contour(311,17,62)
        d=spline(edge)+'V268H-90Z'
        group(y=8); path(d,dark,a=.74); end()
        if key=='ice':
            for i in range(125):
                x=u(-5,W); w=u(9,39); h=u(41,110)
                poly([(x-w,280),(x,280+h),(x+w,280)],'97dcff')
                poly([(x-w*.66,280),(x,280+h),(x+w,280)],'4e85d1')
                poly([(x-w*.54,280),(x,280+h*.87),(x+w*.43,280)],'7de4ff')
        path(d,'@top')
        path(spline(contour(284,7,66))+'V266H-90Z',rim[0])
        path(spline(contour(270,3,41))+'V264H-90Z','ffffff',a=.61)
        for i in range(152):
            x,y,r=u(1,W),u(277,310),u(1,6)
            oval(x,y,r,r*.63,pick([rim[0],rim[3]]),u(.23,.59))
        for i in range(42):
            x=u(-5,W)
            if not 812<x<1108:
                if key=='ice':
                    oval(x,268,u(10,60),u(3,15),'ffffff')
                    spark(x,ri(257,281),u(.35,.85))
                elif key=='ocean' and i%3==0:
                    group(x,262,u(.46,.92),u(-34,34))
                    path('M-28 -14Q-12 -15 -4 -8Q-3 -17 5 -28L11 -10Q26 -10 30 -4L13 4L14 22L-2 11L-22 20L-15 1Z','e97960')
                    path('M-27 -14L1 1L5 -26L7 -1L28 -4L5 4L13 21L-3 6L-21 19L-6 2Z','ffbf89'); end()
                else: rock(x,262,u(9,44),u(10,25),rim[2],tilt=u(-24,24))
    else:
        grad('top',rim)
        rect(0,267,W,37,dark)
        x=-63
        while x<W:
            w=u(48,142); h=u(31,74)
            group(x,268)
            p=[(0,0),(w,0),(w*.97,h*.61),(w*.67,h*.95),(w*.32,h),(w*.05,h*.72)]
            poly(p,'@top'); poly([(0,0),(w,0),(w*.81,h*.24),(w*.37,h*.17)],rim[0],.77)
            poly([p[1],p[2],p[3],(w*.76,h*.27)],rim[3],.7)
            poly([p[0],(w*.37,h*.17),p[4],p[5]],rim[2],.68)
            line('M'+pts([p[0],(w*.37,h*.17),(w*.81,h*.24)]),rim[0],2.4)
            if key=='volcano' and ri(0,2):
                path('M0 0L8 23L2 46L27 77L6 46L12 23L10 0Z','fc632b')
                path('M0 0L7 22L3 45L9 23L4 0Z','ffcb57')
            end(); x+=w-2
        for i in range(80):
            x=u(0,W); w=u(5,27)
            rock(x,u(268,282),w,w*.7,rim[2],tilt=u(-18,18))


def build(world):
    global key,sky,hills,ground,light,rim,dark,prefix,out,defs
    key=world
    sky,hills,ground,light,rim,dark=PALETTES[key]
    ground=ground.split(); hills=hills.split(); rim=rim.split()
    target=ROOT/key
    target.mkdir(parents=True,exist_ok=True)
    funcs=(sky_plane,globals()[key+'_horizon'],globals()[key+'_scene'],strata,geology,surface)
    for name,draw in zip(PLANES,funcs):
        R.seed(key+'/'+name)
        prefix=key+name[:2]+'-'
        out=[]; defs=[]
        # Only the final decorative lip straddles the cut. Clip glows too, so
        # parallax of an upper layer never tints the underground or vice versa.
        if draw is not surface:
            y,h=(CUT,H-CUT) if draw in (strata,geology) else (0,CUT)
            defs.append(f'<clipPath id="{prefix}crop"><rect x="0" y="{y}" width="1920" height="{h}"/></clipPath>')
            out.append(f'<g clip-path="url(#{prefix}crop)">')
        draw()
        if draw is not surface: end()
        svg='\n'.join(['<svg xmlns="http://www.w3.org/2000/svg" data-anchor="0,0" width="1920" height="1080" viewBox="0 0 1920 1080" stroke-linejoin="round" stroke-linecap="round">','<defs>',*defs,'</defs>',*out,'</svg>',''])
        ElementTree.fromstring(svg)
        (target/(name+'.svg')).write_text(svg,encoding='utf-8',newline='\n')
    print(f'{world}: {len(funcs)} layers')


if __name__=='__main__':
    for world in sys.argv[1:] or PALETTES: build(world)
