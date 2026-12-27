"""Draw the prospectors and cable rig. Run python -I tools/art/miner.py."""
from pathlib import Path
import re

OUT = Path(__file__).resolve().parents[2] / 'public/assets/svg'
INK = '#382033'
LIGHT = '#fff9cd'
PAL = {
    'skin':'#ffdf9d #ffb674 #eb7955', 'nose':'#ffbf80 #ff905f #df5746',
    'ear':'#cb5443 #f98b5c', 'cheek':'#ff6f51 #ff9461',
    'hair':'#ac5335 #783028 #421f2a', 'whisker':'#b75c35 #742d26 #481e29',
    'gold':'#fff378 #ffbc1d #ef7410', 'brass':'#ffc13a #da6515 #9d3522',
    'light':'#ffffff #fffbb0 #ffca30', 'steel':'#c9f1f2 #7899b1 #48506d',
    'iron':'#71819e #434764 #30273e', 'edge':'#ffffff #b6e3eb #789abb',
    'scarf':'#ff7d4f #f63632 #b61b36', 'knot':'#ff5341 #ce1a31 #81182c',
    'shirt':'#fffbd6 #ffe5a8 #efa362', 'denim':'#51d9ff #1686db #3144a5',
    'seam':'#158ce4 #3053b6 #2d316f', 'boot':'#c06a3e #8b3929 #582431',
    'leather':'#93472f #622839 #3c2032', 'glove':'#ffe179 #ffad35 #c7581e',
    'wood':'#ffc264 #d5742c #8e3826', 'wood-dark':'#ad5227 #7f3125 #502030',
    'rope':'#ffe594 #d9933a #a6542d', 'copper':'#ffcb6e #f38036 #a03925',
    'iris':'#331c32 #492232 #994122', 'tongue':'#ff9d92 #ff5166',
    'mint':'#7bffe8 #16c8af #167099','jade':'#16c9a0 #097d89 #184b73',
    'violet':'#db8bff #9852de #583297', 'berry':'#fd73a3 #dd336d #911c57',
    'auburn':'#ed8c42 #bc4423 #76202d', 'aqua':'#e4ffff #6feeff #1d94df',
}


def paint(c):
    return 'url(#'+c+')' if c in PAL else c


def shape(t, geom, color, w=0, edge=INK, extra=''):
    stroke = f' stroke="{paint(edge)}" stroke-width="{w}"' if w else ''
    return f'<{t} {geom} fill="{paint(color)}"{stroke}{extra}/>'


def p(d,c,w=0,edge=INK,extra=''):
    return shape('path',f'd="{d}"',c,w,edge,extra)


def l(d,c=INK,w=4):
    return p(d,'none',w,c)


def e(x,y,a,b,c,w=0,edge=INK,extra=''):
    return shape('ellipse',f'cx="{x}" cy="{y}" rx="{a}" ry="{b}"',c,w,edge,extra)


def o(x,y,r,c,w=0,edge=INK):
    return shape('circle',f'cx="{x}" cy="{y}" r="{r}"',c,w,edge)


def rect(x,y,a,b,r,c,w=0,edge=INK):
    return shape('rect',f'x="{x}" y="{y}" width="{a}" height="{b}" rx="{r}"',c,w,edge)


def g(transform,body):
    return f'<g transform="{transform}">{body}</g>'


def at(x,y,body,angle=0,scale=1):
    return g(f'translate({x} {y}) rotate({angle}) scale({scale})',body)


def mirror(x,body):
    return g(f'translate({x*2} 0) scale(-1 1)',body)


def emit(name,body,folder='miner',width=320,height=384,anchor='0.5,1',palette=None):
    defs = []
    for tag in sorted(set(re.findall(r'url\(#([\w-]+)\)',body))):
        cols = (palette or {}).get(tag,PAL[tag]).split()
        stops = ''.join(f'<stop offset="{round(i/(len(cols)-1),3)}" stop-color="{col}"/>' for i,col in enumerate(cols))
        defs.append(f'<linearGradient id="{name}-{tag}" x1="35%" y1="0%" x2="57%" y2="100%">{stops}</linearGradient>')
    body = body.replace('url(#',f'url(#{name}-')
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}" data-anchor="{anchor}" stroke-linecap="round" stroke-linejoin="round">\n<defs>\n'+ '\n'.join(defs) + '\n</defs>\n' + body.replace('><','>\n<') + '\n</svg>\n'
    dst = OUT / folder / (name+'.svg')
    dst.parent.mkdir(exist_ok=True,parents=True)
    dst.write_text(svg,encoding='utf-8')


def glint(x,y,size=1):
    return at(x,y,p('M0 -19 Q2 -3 13 0 Q2 2 0 19 Q-2 2 -13 0 Q-2 -3 0 -19Z','#fffce0',3,'#ffa612'),scale=size)


def rivet(x,y,r=6,c='gold'):
    return o(x,y,r,c,2.5)+o(x-r*.25,y-r*.32,r*.34,LIGHT)


def boots():
    boot = p('M95 323 L153 325 L150 371 Q144 378 117 378 L68 378 Q53 373 59 358 Q63 345 87 344Z','boot',7)
    boot += p('M59 360 Q79 369 150 358 L150 371 Q148 379 134 379 H71 Q54 377 59 360Z','leather',5)
    boot += l('M72 354 Q78 349 90 350','#ffbc67',4)+l('M107 341 L115 348 M118 340 L126 346','#e08c50',3)
    boot += p('M86 306 L151 305 L151 342 Q130 347 86 337Z','seam',6)
    boot += p('M85 324 Q111 331 151 329 L151 341 Q129 346 85 337Z','denim',4)
    return e(162,373,118,10,INK,extra=' opacity=".22"') + mirror(164,boot) + boot


def torso(shop=False):
    b = boots()
    b += p('M112 207 Q67 226 77 299 L85 317 Q112 335 162 323 Q195 330 232 320 Q263 246 216 213 Q162 195 112 207Z','shirt',7)
    b += p('M83 259 Q107 269 119 250 L207 249 Q229 266 243 254 L249 292 Q235 312 164 314 Q94 313 77 299Z','denim',6)
    b += p('M75 290 Q155 306 246 285 Q255 293 245 311 Q186 331 76 312 Q69 300 75 290Z','leather',6)
    b += l('M87 298 L132 304 M218 299 L233 296','#d8793d',3)
    b += rect(151,295,48,28,7,'gold',5)+rect(162,303,26,12,3,'leather',3)+l('M186 308 H195','#ffda56',4)
    b += p('M109 213 Q124 208 130 212 L145 258 Q134 267 119 263Z M216 210 Q225 209 233 220 L220 264 L199 264Z','denim',5)
    b += l('M117 223 L125 248 M223 224 L216 247','#8aeaf7',3)
    b += p('M119 253 Q168 258 218 250 L220 286 Q175 306 116 287Z','denim',5)
    b += p('M144 264 Q169 267 193 263 L192 278 L171 286 L146 279Z','seam',3)
    b += l('M149 269 Q171 272 187 268','#77c9f6',2.5)
    b += rivet(130,258,7)+rivet(208,256,7)
    if shop:
        b += p('M96 299 Q164 314 234 297 L249 345 Q182 364 82 345Z','shirt',6)
        b += p('M134 317 Q165 323 204 315 Q207 343 172 341 Q135 342 134 317Z','mint',4)
        b += l('M97 339 Q168 351 236 339','#ce693e',3)
    return b


def scarf():
    b = p('M118 216 Q84 189 35 220 L55 225 L34 244 Q88 247 118 216Z','scarf',6)
    b += p('M113 219 Q83 220 62 263 L84 254 L86 270 Q107 256 113 219Z','knot',5)
    b += l('M54 232 Q80 217 106 220','#b9262c',4)+l('M52 216 Q78 206 91 212','#ffba61',4)
    b += p('M104 202 Q153 196 224 205 Q241 222 213 235 L172 254 Q162 254 138 236 Q93 233 104 202Z','scarf',6)
    b += p('M114 217 Q159 234 220 213 Q201 238 155 233Z','#b81836')
    b += l('M126 228 Q161 248 197 231','#ff8961',4)
    return b + p('M101 208 Q78 219 96 234 Q122 242 124 223 Q116 208 101 208Z','scarf',5)


def hand(thumb=False):
    # Local wrist points up. Finger seams stay visible at small sprite sizes.
    b = p('M-23 -13 L-17 -24 Q1 -30 20 -22 L24 -10 L22 11 Q23 26 8 29 L-13 26 Q-25 23 -26 10Z','glove',6)
    b += p('M-25 -2 Q-14 -15 8 -9 Q31 -4 20 18 Q17 29 6 26 Q-5 31 -12 24 Q-23 27 -26 16Z','glove',4)
    b += l('M-13 22 L-13 11 M5 26 L5 13','#8c4224',3.7)
    if thumb:
        b += p('M16 12 Q32 6 26 -9 Q21 -16 28 -30 Q35 -43 22 -44 Q8 -42 4 -16 L-1 -7 Q-6 6 16 12Z','glove',5)
        b += l('M14 -24 Q18 -36 22 -36',LIGHT,4)
    else:
        b += p('M17 -14 Q36 -8 28 9 Q24 16 17 10 L10 4 Q0 0 3 -8 Q5 -15 17 -14Z','glove',4.5)
    b += l('M-19 3 Q-17 -2 -10 -2',LIGHT,4)
    return b


def arm(x,y,degrees,length,flipped=False,thumb=False):
    sleeve = p(f'M-23 4 C-27 -19 14 -26 23 -4 L22 {length-11} L-22 {length-11}Z','shirt',6)
    sleeve += l('M-12 5 L-12 15','#fffce7',5)
    sleeve += at(0,length-23,rect(-26,-10,52,20,6,'boot',5)+l('M-17 -3 L3 -3','#ffb253',3)+rivet(15,0,4.5))
    if thumb:
        sleeve += at(0,length,hand(True),degrees)
    else:
        sleeve += at(0,length,hand())
    return at(x,y,mirror(0,sleeve) if flipped else sleeve,degrees)


def helmet(style='classic'):
    # Crown, raised central rib, leather light strap, visor and Fresnel lens.
    b = p('M55 108 C49 59 89 20 144 20 Q241 13 258 98 L239 119 L68 125Z','gold',7)
    b += p('M62 101 Q88 66 101 52 Q94 75 101 95 Q75 100 62 101Z','brass')
    b += l('M78 69 Q91 45 119 37','#fffcac',7)+l('M131 34 L142 32',LIGHT,5)
    b += p('M119 97 Q114 44 151 18 Q165 13 182 19 Q156 38 153 92Z','gold',5)
    b += l('M128 72 Q132 39 155 25',LIGHT,5)
    b += p('M55 84 Q130 91 255 69 L261 96 Q156 123 54 109Z','leather',6)
    b += l('M62 92 Q107 96 169 87','#d57739',4)
    b += rect(93,85,26,24,5,'brass',4)+rect(100,92,12,10,2,'leather',2)
    b += p('M49 100 Q144 110 251 86 Q276 82 282 93 Q291 109 217 113 L85 130 Q37 126 42 109 Q42 104 49 100Z','brass',6)
    b += p('M47 99 Q123 106 244 85 Q277 78 282 93 Q246 102 187 110 Q71 124 43 113 Q40 102 47 99Z','gold',5)
    b += l('M56 106 Q109 112 156 104','#fffca8',4.5)+l('M245 91 L263 89',LIGHT,4)
    b += e(201,61,38,40,'iron',5)+e(210,59,36,38,'steel',6)
    b += e(212,59,27,29,'brass',4)+e(214,58,23,25,'light',3,'#a05924')
    b += p('M196 56 Q201 34 222 39 L207 62Z','#ffffff')+o(202,66,4,'#ffffff')
    b += l('M188 36 Q195 27 209 27','#eaffff',4)
    if style=='royal':
        b += p('M78 87 L63 44 L91 62 L109 31 L121 61 L148 44 L135 86Z','gold',5)
        b += p('M94 67 L107 50 L119 68 L106 80Z','berry',4)
    if style=='jade':
        b += p('M89 82 Q51 74 36 32 Q68 33 87 54 Q80 25 117 18 Q110 64 89 82Z','mint',5)
        b += l('M54 46 L88 79 L104 37','#136865',4)
    return b


SUITS = {
    'cowboy': {'denim':PAL['wood'],'seam':PAL['boot'],'shirt':'#fff6cd #ffcb7d #d76b30'},
    'explorer': {'denim':'#cee476 #77ac49 #357048','seam':'#719f4c #32614c','scarf':PAL['mint'],'knot':PAL['jade']},
    'arctic': {'denim':'#ddffff #69bbf3 #535ed7','seam':PAL['steel'],'shirt':PAL['edge'],'glove':PAL['denim'],'boot':PAL['iron']},
    'diver': {'denim':PAL['jade'],'seam':PAL['iron'],'shirt':PAL['steel'],'glove':PAL['copper'],'scarf':PAL['gold'],'knot':PAL['copper']},
    'astronaut': {'denim':PAL['edge'],'seam':PAL['iron'],'shirt':PAL['edge'],'scarf':PAL['denim'],'knot':PAL['steel'],'glove':PAL['edge'],'boot':PAL['denim']},
    'golden': {'denim':PAL['gold'],'seam':PAL['brass'],'shirt':'#ffe673 #eb9334 #ae4a28','steel':PAL['gold'],'glove':PAL['gold'],'boot':PAL['brass'],'scarf':PAL['berry'],'knot':'#cc285d #771a39'},
}


def marshal_star(x,y,s=1):
    b = p('M0 -22 L6 -10 L20 -11 L13 0 L20 12 L6 10 L0 22 L-6 10 L-20 12 L-13 0 L-20 -11 L-6 -10Z','gold',4)
    b += rivet(0,0,7,'brass')+l('M-7 -6 L-1 -11',LIGHT,3)
    return at(x,y,b,scale=s)


def space_shell(style):
    # Domes are split between an opaque shell behind the head and the rim above it.
    brass = style=='diver'
    outer = 'copper' if brass else 'edge'
    rim = 'gold' if brass else 'denim'
    b = rect(46,208,228,94,23,'iron',6)+rect(52,218,216,65,17,outer,5)
    b += e(160,130,132,122,outer,7)+e(163,134,122,109,'iron',6)
    b += e(162,136,115,101,'jade' if brass else 'denim',6)
    b += l('M61 62 Q100 17 163 20',LIGHT if brass else '#fff',6)
    b += rect(12,100,45,72,17,rim,6)+rect(22,110,25,50,10,'iron',4)
    b += rect(271,102,35,66,14,rim,6)+rect(281,114,15,42,6,'iron',4)
    for y in (120,134,148): b += l(f'M27 {y} h14 M285 {y} h6','#97e8fd' if not brass else '#ffbc41',4)
    if brass:
        for xy in [(56,72),(82,47),(115,29),(156,21),(198,25),(231,41),(261,70),(48,182),(70,210),(246,212),(274,182)]:
            b += rivet(*xy,5)
    else:
        b += l('M33 109 L28 44',INK,8)+l('M33 109 L28 44','#a5e3ff',3)+o(28,39,11,'scarf',4)+o(25,36,4,'#fff')
    return b


def hat(style):
    if style=='cowboy':
        b = p('M68 103 Q71 50 94 22 Q107 6 141 22 Q160 32 178 22 Q212 5 228 27 Q243 54 247 96Z','wood',7)
        b += p('M104 30 Q111 18 143 32 Q161 41 188 29 Q202 22 219 32 Q207 46 179 44 Q137 51 104 30Z','boot')
        b += l('M82 64 Q89 39 101 31','#ffdd84',6)+l('M191 54 Q214 50 228 61','#a94b25',5)
        b += p('M72 68 Q144 88 244 63 L249 95 L66 101Z','leather',5)
        b += p('M81 89 Q52 88 28 63 Q13 52 13 72 Q14 107 68 119 Q98 122 153 111 Q207 99 243 108 Q302 100 304 58 Q305 37 286 56 Q253 85 213 82 Q132 95 81 89Z','wood',7)
        b += p('M21 68 Q47 103 130 98 Q70 122 41 102 Q21 89 21 68Z M234 94 Q289 73 296 58 Q285 98 234 94Z','boot')
        b += l('M30 71 Q62 104 122 94 M220 89 Q258 86 281 69','#ffdb85',5)
        return b + marshal_star(180,83,1.16)
    if style=='explorer':
        b = rect(128,12,44,25,11,'boot',5)
        b += p('M57 98 Q70 20 155 21 Q236 18 256 91Z','shirt',7)
        b += l('M109 90 Q112 38 150 23 Q175 27 189 81 M215 80 Q206 43 175 29','#c27c46',4)
        b += l('M83 62 Q98 41 123 35','#fffdec',6)
        b += p('M58 78 Q143 86 251 68 L258 95 L55 100Z','boot',5)
        b += p('M34 95 Q82 79 151 91 Q263 73 287 85 Q303 96 278 102 Q211 96 151 108 Q77 121 35 113 Q15 105 34 95Z','shirt',6)
        b += l('M43 101 Q102 96 149 99 M218 91 L266 88','#fff',5)
        b += p('M76 92 Q41 90 36 41 Q62 45 76 64 Q76 38 105 31 Q98 78 76 92Z','mint',5)+l('M49 56 L76 87 L94 46','#0f8263',3)
        return b + rect(177,71,35,22,5,'gold',4)+rect(184,77,21,10,2,'leather',2)
    if style=='arctic':
        b = p('M47 105 Q49 16 144 18 Q248 5 266 99 L228 87 Q182 84 47 105Z','denim',7)
        b += l('M80 66 Q105 32 147 32','#fff',6)
        b += p('M70 60 L102 41 L133 57 L164 34 L195 48 L221 34 L234 49 L199 70 L165 56 L134 76 L103 62 L78 78Z','scarf',3)
        b += p('M38 111 Q25 88 46 83 Q48 65 68 69 Q83 55 98 69 Q118 59 132 68 Q154 56 168 66 Q186 54 201 63 Q219 50 234 62 Q254 52 262 70 Q284 71 278 91 Q261 112 243 100 Q225 111 210 101 Q191 111 172 104 Q159 119 137 110 Q117 122 101 114 Q76 129 68 116 Q47 126 38 111Z','edge',6)
        b += l('M49 95 Q51 82 64 85 Q75 74 88 84 M201 76 Q212 65 225 74','#fff',6)
        b += o(168,87,24,'seam',4)+o(168,87,18,'denim',3)
        return b+l('M168 75 V99 M158 81 L178 93 M158 93 L178 81','#fff',4)
    if style in ('astronaut','diver'):
        b = p('M59 125 Q48 74 101 49 Q169 11 240 68 Q260 81 260 117 Q233 88 188 95 L125 101 L82 142Z','hair',5)
        b += p('M66 104 Q95 62 88 77 Q109 52 132 56 Q146 39 185 57 Q226 45 249 88 Q201 74 177 82 Q137 107 103 116 L95 101Z','whisker',5)
        b += l('M100 81 Q123 60 140 64 M165 59 Q177 59 188 65','#e99045',5)
        return b
    b = g('translate(0 1.5) scale(1 .93)',helmet(style))
    if style=='golden':
        b += p('M106 91 Q55 97 36 50 Q55 57 68 56 Q55 40 56 15 Q81 37 103 44 Q93 26 102 13 Q130 32 129 75Z','gold',5)
        b += l('M52 63 L102 79 L75 43 L112 67',LIGHT,4)
        b += p('M95 76 L118 49 L140 72 L119 99Z','brass',4)+p('M104 75 L118 60 L131 73 L119 89Z','berry',3)
        b += glint(69,42,.83)+glint(251,26,.76)+glint(273,69,.5)
    return b


def gear(style):
    if style=='cowboy': return marshal_star(174,270,.92)
    if style=='explorer':
        b = p('M115 234 L129 241 L215 302 L199 307 L107 251Z','boot',4)
        b += o(172,273,22,'gold',4)+o(172,273,16,'light',3)
        return b + p('M182 261 L176 277 L162 285 L165 270Z','scarf',2.5)+o(172,273,3,INK)
    if style=='arctic':
        return p('M98 216 Q84 210 82 228 Q82 244 98 244 Q107 260 121 251 Q134 266 151 258 Q159 273 176 261 Q198 267 206 248 Q228 255 226 235 Q242 228 229 214 Q173 253 98 216Z','edge',5)
    if style in ('diver','astronaut'):
        lens = e(164,137,113,99,'#b6fcff',extra=' opacity=".09"')
        lens += p('M62 114 Q104 35 180 48 Q111 79 98 129 Q76 121 62 114Z','#efffff',extra=' opacity=".33"')
        lens += l('M72 104 Q84 79 111 66 M125 59 L134 56','#edffff',5)
        lens += l('M246 203 Q260 190 269 169','#bcfaff',4)
    if style=='diver':
        b = lens + l('M72 195 Q26 280 153 270 M255 196 Q286 268 190 272',INK,23)+l('M72 195 Q26 280 153 270 M255 196 Q286 268 190 272','copper',13)
        b += o(171,270,27,'copper',5)+o(171,270,19,'iron',4)
        return b + l('M162 260 V280 M171 258 V282 M180 260 V280','#ffc568',4)
    if style=='astronaut':
        b = lens + rect(128,248,88,42,10,'steel',5)+rect(136,255,50,26,5,'iron',3)
        b += l('M142 271 L152 271 L158 263 L164 275 L170 267 L180 267','#48ffe0',3)
        return b + rivet(200,261,6,'berry')+rivet(200,277,6,'mint')
    if style=='golden':
        return p('M137 262 L156 268 L170 252 L184 268 L203 262 L193 285 L147 285Z','gold',4)+p('M160 274 L170 262 L180 274 L170 283Z','berry',3)+glint(205,289,.78)
    return ''


def baseface(shop):
    hair = 'auburn' if shop else 'hair'
    b = p('M69 99 Q46 128 61 153 Q45 170 71 185 L62 194 Q81 213 119 200 L243 170 L258 111 Q191 46 69 99Z',hair,7)
    b += e(246,151,22,27,'skin',6)
    b += p('M82 117 Q99 74 192 78 Q248 80 251 132 Q253 149 259 163 Q270 189 236 205 Q216 226 175 225 Q123 225 94 197 Q70 176 82 117Z','skin',6.5)
    b += p('M92 120 Q114 129 251 107 L249 125 Q164 123 102 144Z','#d06742',extra=' opacity=".52"')
    b += p('M69 121 Q96 115 110 124 Q96 137 105 159 L97 178 L85 163 Q64 160 69 121Z',hair,5)
    b += p('M92 154 C59 125 40 156 59 180 Q71 195 94 186','skin',6)
    b += p('M67 170 Q65 148 87 166 Q82 181 77 174Z','ear')+l('M67 169 Q67 154 83 165','#92322f',4)
    b += l('M61 158 Q62 152 71 152',LIGHT,3)
    b += e(121,170,20,13,'cheek',extra=' opacity=".82"')+e(240,164,15,11,'cheek',extra=' opacity=".8"')
    for x,y in ((112,166),(119,171),(127,165),(239,161),(246,164)):
        b += o(x,y,2,'#bd533a')
    return b


def eye(x,y,s,mode,side,look=(3,2),shop=False):
    if mode in ('blink','sleep'):
        b = l('M-16 -2 Q-2 10 15 -3',INK,6)
    elif mode in ('joy','strain'):
        b = l('M-16 5 Q-2 -14 15 4' if mode=='joy' else 'M-13 -10 L12 1 L-13 10',INK,6)
        if mode=='strain' and side==1: b = mirror(0,b)
    elif mode=='dizzy':
        b = l('M-16 7 C-28 -12 3 -27 15 -11 C29 11 2 25 -9 10 C-17 -4 3 -12 6 -1 Q8 5 1 4',INK,5)
    elif mode=='star':
        b = p('M0 -23 L7 -9 L23 -8 L11 3 L15 19 L0 11 L-15 19 L-11 3 L-23 -8 L-7 -9Z','gold',5)+o(-4,-5,4,LIGHT)
    else:
        radius = 21 if mode=='wide' else 18
        r = 7 if mode=='wide' else 12
        dx,dy = look
        b = e(0,0,radius,21,'#fff9dc',4.5)
        b += e(dx,dy,r,r+3,'iris',2.5)+o(dx-3,dy-6,4.2,'#fff')
        if mode!='wide': b += o(dx+4,dy+4,1.8,'#ffffe8')
        if mode=='squint':
            b += p('M-20 0 Q-20 -28 1 -23 Q19 -22 19 -2Z','skin',4)
        if shop:
            b += l('M-19 -6 Q-2 -36 19 -5',INK,5)+l('M-14 -14 L-24 -18' if side==-1 else 'M16 -12 L24 -17',INK,4)
    return at(x,y,b,scale=s)


def brow(x,y,s,side,angle,shop):
    b = p('M-22 3 Q-5 -15 19 -8 Q26 -4 20 4 Q-1 1 -18 9Z','auburn' if shop else 'hair',3.5)
    if side==1: b=mirror(0,b)
    return at(x,y,b,angle,s*(.86 if shop else 1))


def mouth(kind):
    if kind=='smile':
        return l('M-23 -4 Q-3 17 22 -6',INK,5.5)+l('M-7 10 L3 10','#f38a5c',3)
    if kind=='frown': return l('M-20 7 Q-1 -10 18 6',INK,5)
    if kind=='flat': return l('M-16 4 Q2 -1 18 1',INK,5)
    if kind=='o': return e(0,2,11,13,'#5c2136',4)+e(-1,8,6,4,'tongue')
    if kind=='wobble': return l('M-20 5 Q-12 -6 -3 2 T17 1',INK,5)
    if kind=='grit':
        return p('M-24 6 Q-28 -12 -10 -11 L14 -12 Q26 -12 24 6 Q5 11 -24 6Z','#fff8df',4)+l('M-21 -1 L21 -3 M-10 -9 L-9 6 M8 -9 L8 6','#bc7762',2.4)
    b = p('M-29 -10 Q-1 -4 27 -13 C28 15 5 20 -8 16 Q-26 13 -29 -10Z','#612039',5)
    b += p('M-26 -8 Q0 -3 24 -11 Q24 -5 16 -2 Q-1 2 -20 0Z','#fffce7')
    b += p('M-14 10 Q-4 1 11 11 Q3 16 -8 13Z','tongue')
    return b


def whiskers():
    # Two swooping handlebar halves leave a gap for the mouth.
    b = p('M183 170 C154 142 140 192 102 169 Q94 165 97 178 Q102 202 126 206 L120 211 Q144 220 159 205 Q175 197 188 183 C200 201 224 212 242 200 L236 196 Q262 199 273 173 Q274 163 266 168 C233 184 218 142 183 170Z','whisker',6)
    b += p('M105 181 Q133 202 168 181 Q138 207 120 196Z M213 180 Q238 194 264 176 Q250 195 226 191Z','#62212b')
    b += l('M122 181 Q133 185 151 174 M225 172 L239 178','#d8783f',4)
    return b


def sweat(x,y,s):
    return at(x,y,p('M-2 -22 Q-16 -5 -13 5 C-8 24 15 15 11 1 Q5 -13 -2 -22Z','aqua',4)+l('M-6 -3 L-7 3','#fff',4),-18,s)


# left eye, right eye, brows (angle + rise), gaze, mouth, head tilt, head shift, arms
MOODS = {
    'idle':('open','open',-4,-1,(4,3),'smile',0,0,'rest'),
    'blink':('blink','blink',-4,-1,(0,0),'smile',0,0,'rest'),
    'wink':('joy','open',-16,-3,(2,1),'smile',-5,-2,'good'),
    'aim':('squint','open',16,3,(5,5),'flat',4,3,'ready'),
    'throw':('open','open',17,3,(6,5),'o',7,0,'cast'),
    'pull':('open','open',21,4,(4,6),'grit',-5,1,'tug'),
    'strain':('strain','strain',22,5,(0,0),'grit',-8,4,'tug'),
    'hurt':('strain','joy',-12,0,(0,0),'o',9,4,'shrug'),
    'surprised':('wide','wide',-9,-6,(4,2),'o',-3,-4,'shrug'),
    'happy':('joy','joy',-7,-2,(0,0),'smile',-3,-2,'good'),
    'laugh':('joy','joy',-12,-5,(0,0),'laugh',-6,-4,'rest'),
    'victory':('joy','joy',-7,-4,(0,0),'laugh',-2,-4,'up'),
    'nervous':('open','wide',-20,-1,(-3,3),'wobble',-3,3,'ready'),
    'angry':('open','open',29,6,(2,1),'frown',3,4,'ready'),
    'sad':('open','open',-28,2,(0,6),'frown',5,6,'down'),
    'sleepy':('sleep','sleep',-6,2,(0,0),'o',8,7,'down'),
    'dizzy':('dizzy','dizzy',-17,-2,(0,0),'wobble',-8,4,'down'),
    'excited':('star','star',-9,-5,(0,0),'laugh',-3,-4,'ready'),
    'scared':('wide','wide',-23,-3,(-3,1),'grit',-6,2,'shrug'),
    'proud':('blink','blink',11,1,(0,0),'smile',-5,-5,'good'),
    'puzzled':('open','squint',-19,0,(-4,-3),'flat',7,1,'shrug'),
    'treasure':('open','open',-11,-3,(-4,-1),'laugh',-5,-4,'gold'),
}


def face(mood,style='classic',shop=False):
    a,b,angle,rise,look,lip,tilt,dy,_ = MOODS[mood]
    h = baseface(shop)
    if not shop: h += hat(style)
    else: h += shop_hat()
    h += eye(149,144,1,a,-1,look,shop)+eye(218,141,.91,b,1,look,shop)
    h += brow(146,119+rise,1,-1,angle,shop)+brow(219,115+rise+(-6 if mood=='puzzled' else 0),.89,1,-angle,shop)
    h += at(186,187 if shop else 199,mouth(lip),-4,1.08 if shop else 1)
    if not shop:
        h += whiskers()
        h += e(188,165,27,19,'nose',5)+e(180,158,9,4.5,'#ffe7a5')+o(193,158,2.5,'#fff6cc')
    else:
        h += e(185,162,12,8,'nose',3.5)+e(181,159,4,2,'#fff3c6')
        h += o(80,186,10,'gold',4)+o(77,183,3,LIGHT)
    if mood in ('strain','hurt','nervous','scared'): h += sweat(103,148,1)
    if mood=='sad': h += sweat(134,170,.71)
    if mood=='angry': h += l('M108 134 Q116 135 115 128 M120 128 Q118 135 124 135 M114 145 Q116 138 109 139 M120 145 Q119 139 124 139','#b42a2d',3.7)
    if mood in ('excited','victory','treasure'):
        h += glint(53,55,.93)+glint(276,43,.7)+glint(261,29,.43)
    if mood=='dizzy': h += glint(47,83,.83)+glint(271,39,.98)
    if mood=='surprised': h += l('M42 74 L22 52 M53 60 L43 33 M34 91 L12 85','#e87414',9)+l('M42 74 L22 52 M53 60 L43 33 M34 91 L12 85','#fff07b',4)
    return g(f'translate(0 {dy}) rotate({tilt} 165 187)',h)


def arms(pose):
    # Angle and distance of the glove relative to each shoulder, in pixels.
    a,d,b,f = {
        'rest':(24,60,-26,58),'ready':(66,48,-64,51),'down':(10,68,-13,66),
        'tug':(-43,58,36,53),'cast':(-37,51,-73,57),'good':(26,57,-126,56),
        'up':(126,67,-135,72),'shrug':(97,54,-94,52),'gold':(110,54,-23,58),
    }[pose]
    return arm(92,241,a,d)+arm(230,240,b,f,True,pose=='good')


def coin(x,y):
    return at(x,y,o(0,0,26,'brass',5)+o(-2,-3,24,'gold',3)+o(-2,-3,18,'brass',2.5,'#bf5b15')+p('M-2 -18 L10 -4 L-2 12 L-14 -4Z','gold',2.5,'#863520')+glint(-19,-20,.58),-13)


def miner(mood='idle',style='classic'):
    pose=MOODS[mood][-1]
    b = space_shell(style) if style in ('diver','astronaut') else ''
    if style=='arctic': b += e(157,140,136,126,'seam',7)+e(157,141,126,114,'edge',6)
    b += torso()+scarf()
    if pose=='up': b += arms(pose)
    b += face(mood,style)+gear(style)
    if pose!='up': b += arms(pose)
    if pose=='gold': b += coin(40,175)
    if pose=='up': b += glint(20,136,.75)+glint(285,141,.98)
    return b


def shop_hat():
    b = p('M61 128 Q35 51 100 29 C154 -6 243 31 257 100 L242 121 Q211 88 157 114 Q108 139 61 128Z','mint',7)
    b += p('M83 86 Q109 21 199 34 Q145 36 114 92Z','#90fae1')
    b += p('M73 113 C114 58 224 42 255 101 Q271 142 222 113 Q187 103 172 86 Q135 145 72 150Z','auburn',6)
    b += l('M99 128 Q133 117 144 100 M205 88 Q215 104 240 107','#ffac59',5)
    b += p('M46 115 Q102 42 243 70 Q262 77 258 94 Q156 62 62 142Z','jade',6)
    b += l('M61 115 Q134 49 250 82','#ffe17a',5)
    b += p('M75 102 Q29 130 20 80 Q50 67 75 102 Q50 52 92 33 Q115 63 75 102Z','berry',6)
    b += l('M41 87 L69 102 M86 56 L78 90','#ffb486',4)+rivet(76,103,14)
    return b


def merchant():
    b = p('M72 89 Q17 139 58 191 Q31 221 54 246 Q29 283 63 295 Q83 315 58 327 Q120 333 113 276 L200 194 Q253 204 268 180 Q296 131 242 85Z','auburn',7)
    b += torso(True)+scarf()+face('treasure',shop=True)
    b += arm(92,241,21,57)+arm(230,240,-109,54,True)+coin(279,176)
    return b


def draw_people():
    for mood in MOODS: emit('miner-'+mood,miner(mood))
    for style,colors in SUITS.items(): emit('miner-'+style,miner(style=style),palette=colors)
    emit('miner-jade',miner(style='jade'),palette={'gold':PAL['mint'],'brass':PAL['jade'],'denim':PAL['jade'],'seam':PAL['mint'],'scarf':PAL['gold'],'knot':PAL['brass']})
    emit('miner-royal',miner(style='royal'),palette={'denim':PAL['violet'],'seam':PAL['berry'],'shirt':PAL['mint']})
    emit('shopkeeper',merchant(),palette={'denim':PAL['mint'],'seam':PAL['jade'],'scarf':PAL['berry'],'shirt':'#fff7dc #ffd8b6 #f79376'})


def bolt(x,y,r=8):
    return o(x,y,r,'steel',3)+l(f'M{x-r*.46} {y-r*.32} l{r*.71} {-r*.1}','#e5ffff',2.3)+l(f'M{x-r*.3} {y+r*.24} l{r*.7} {-r*.22}',INK,2.5)


def winch_base():
    # Wide timber feet with a cast-steel triangular bearing frame.
    b = e(160,180,156,10,INK,extra=' opacity=".24"')
    b += p('M18 147 L36 130 H284 L302 147 L285 165 H32Z','wood',6)
    b += rect(12,146,296,37,8,'wood',7)
    b += l('M22 153 H294','#ffde88',5)+l('M20 177 H297','#8d3b24',5)
    b += p('M87 157 Q108 155 157 161 T235 159 Q201 172 152 166Z M77 173 Q114 164 152 173Z','#ae4f21')
    b += rect(124,149,72,32,5,'iron',5)+rect(137,154,46,24,7,'brass',3)+rect(148,161,24,15,6,INK)
    foot = rect(32,146,39,38,5,'steel',5)+l('M37 153 H65','#c6f7fb',3)+bolt(51,166,8)
    frame = p('M40 140 L63 68 Q70 55 83 71 L119 139 L109 149 L48 149Z','iron',6)
    frame += p('M48 139 L69 83 L80 139Z','steel',4)+l('M54 134 L70 91','#adf4ff',3)
    frame += rect(23,136,86,18,6,'steel',5)+l('M31 142 H91','#e6ffff',3)
    b += frame+mirror(160,frame)+foot+mirror(160,foot)
    b += rect(15,78,290,34,10,'iron',6)
    b += rect(32,44,256,94,18,'wood-dark',6)
    for i in range(15):
        x = 52+i*15
        b += at(x,91,p('M-12 -44 Q-3 -52 7 -45 Q12 1 12 41 Q11 49 -5 46 Q-11 7 -12 -44Z','rope',3,'#80391e')+l('M-6 -34 L-3 -7','#ffdf85',4)+l('M-3 7 L-2 15','#ffbb54',3))
    b += p('M36 108 Q106 122 284 109 L266 139 L45 138Z','#6f252e',extra=' opacity=".31"')
    rim = rect(29,33,31,118,13,'brass',6)+rect(35,34,23,116,10,'gold',4)
    rim += l('M42 46 L42 68',LIGHT,5)+l('M44 122 L44 133','#fc9e23',4)
    rim += p('M9 80 Q7 72 32 71 Q44 71 45 82 L45 105 Q44 116 36 116 L12 115 Q5 106 9 80Z','steel',5)
    rim += l('M16 81 L35 79','#f0ffff',4)+l('M16 108 L36 106','#525675',4)
    rim += rect(16,86,16,15,4,'iron',3)+o(22,92,3,'#d6f6ff')
    b += rim + mirror(160,rim)
    b += p('M83 146 L119 73 Q162 43 201 73 L237 146Z','iron',6)
    b += o(160,96,63,'iron',6)+o(160,96,45,'steel',5)+o(160,96,27,'brass',5)
    return b


def wheel():
    # Cast iron flywheel. Both the shaft and crank layers register at (80,80).
    b = o(80,80,74,'steel',6)+o(80,80,63,'iron',5)+o(80,80,57,'leather',4)
    b += o(80,80,51,'iron',4)
    for i in range(6):
        spoke = p('M72 14 L88 14 L92 63 L68 63Z','gold',4)+l('M77 23 L76 51',LIGHT,3.5)
        b += g(f'rotate({i*60} 80 80)',spoke)
    b += o(80,80,69,'none',12,'brass')+o(80,80,74,'none',4)+o(80,80,61,'none',4)
    b += l('M15 71 A65 65 0 0 1 88 15','#ffda4f',6)+l('M25 45 Q38 25 58 19',LIGHT,4)
    for i in range(6):
        b += g(f'rotate({i*60} 80 80)',rivet(80,12,5.3))
    b += o(80,80,29,'steel',5)+o(80,80,20,'gold',4)
    b += p('M66 79 L73 68 L87 68 L94 79 L87 92 L73 92Z','iron',3)
    b += l('M73 77 L85 75','#b6e8f7',3)
    return b


def crank():
    b = p('M65 71 L112 24 Q124 16 134 29 L139 42 L95 92 Q65 104 65 71Z','edge',5.5)
    b += l('M80 81 L124 37','#515878',8)+l('M81 67 L108 40','#fcffff',3)
    b += o(80,80,21,'brass',5)+bolt(80,80,12)
    b += o(126,35,21,'iron',5)+o(130,31,20,'boot',5)+o(131,30,13,'wood',3)
    b += l('M119 28 Q123 17 133 18','#ffdf8d',4)+o(131,30,5,'leather')
    return b


def rope():
    # Six identical rope lays; the first and last cross the crop to allow tiling.
    b = rect(1,-12,22,120,0,INK)
    for i in range(-1,7):
        seg = p('M4 -5 L7 -5 L20 1 L20 14 L17 14 L4 8Z','rope')
        seg += p('M6 -3 L16 2 L16 5 L6 0Z','#fff1a1')+p('M6 3 L10 5 L10 7 L6 5Z','#ffcb67')
        b += g(f'translate(0 {i*16})',seg)
    return b


def jaw():
    # Left tine in assembled 160x160 coordinates; the bearing is (52,51).
    b = p('M60 61 Q37 74 30 91 Q26 104 31 121 L34 133 Q34 139 28 135 C10 122 4 104 8 83 Q13 58 40 39 Q56 29 65 41 Q74 52 60 61Z','steel',6)
    b += p('M43 63 Q21 83 23 103 Q24 117 30 131 Q9 112 14 86 Q20 71 43 63Z','edge')
    b += p('M23 110 Q17 79 52 63 L43 69 Q30 82 27 95 Q26 109 32 128Z','#526996')
    b += l('M16 87 Q17 80 24 71 M15 97 L16 101','#fff',4)
    b += p('M19 58 L38 39 Q51 27 64 41 Q78 54 58 69 L42 79Z','brass',5)
    b += p('M18 57 L31 47 L52 70 L42 81Z','gold',4.5)
    b += l('M25 57 L30 54 L36 61',LIGHT,3.5)
    return b


def claw_cap():
    b = rect(72,-2,16,28,3,'rope',4)
    b += rect(62,6,36,28,6,'steel',5)+l('M69 12 H90','#edffff',4)+l('M69 24 H92','#525570',3)
    b += p('M37 46 L61 25 Q80 17 99 25 L123 46 L112 66 L48 66Z','iron',6)
    b += p('M43 43 L61 23 Q80 18 99 23 L116 43 L101 57 L59 57Z','gold',5)
    b += l('M58 34 L65 28 L88 27',LIGHT,4)
    b += p('M66 48 L80 33 L95 48 L80 64Z','brass',4)+p('M72 47 L80 39 L88 47 L80 55Z','gold')
    for x in (52,108):
        b += o(x,51,17,'steel',5)+bolt(x,51,9)
    return b


def draw_rig():
    def rig(name,body,w=160,h=160,anchor='0.5,0.5'):
        emit(name,body,'rig',w,h,anchor)
    rig('winch-base',winch_base(),320,192,'0.5,1')
    rig('winch',winch_base()+at(80,16,wheel()+crank()),320,192,'0.5,1')
    rig('wheel',wheel())
    rig('crank',crank())
    rig('rope',rope(),24,96,'0.5,0')
    for state,angle in [('open',0),('half',-17),('closed',-34)]:
        left = g(f'rotate({angle} 52 51)',jaw())
        rig('claw-'+state,left+mirror(80,left)+claw_cap(),anchor='0.5,0')
    rig('claw-cap',claw_cap(),anchor='0.5,0')
    tine = g('translate(0 -27)',jaw())
    rig('claw-left',tine,104,128,'0.5,0.1875')
    rig('claw-right',mirror(52,tine),104,128,'0.5,0.1875')


if __name__ == '__main__':
    draw_people()
    draw_rig()
