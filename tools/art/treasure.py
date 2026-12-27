"""Standalone SVG masters for the mine, HUD and particle atlas. No runtime dependencies."""
from pathlib import Path
from math import cos, sin, pi
import re
OUT=Path(__file__).resolve().parents[2]/'public/assets/svg'
INK='382033'
G={}
def grad(name, colors, direction='0 0 0 1'):
    x,y,a,b=direction.split(); colors=colors.split()
    stops=''.join(f'<stop offset="{i/(len(colors)-1):.3f}" stop-color="#{v}"/>' for i,v in enumerate(colors))
    G[name]=f'<linearGradient id="{name}" x1="{x}" y1="{y}" x2="{a}" y2="{b}">{stops}</linearGradient>'
for k,v in {'gold':'fffaa8 ffd423 ffa500 e56904','brass':'fff7ad ffc249 dc610d 93331d','rock':'c2c4ce 888ba7 494363','ice':'f7ffff 94faff 499fe3 5741b1','bone':'fffbd7 ffe3aa e6a165','leather':'ffcf68 c96b25 853720 502036','bag':'ffce78 dd8233 b94c21 74321c','wood':'dd8847 994623 703221 492032','red':'ff9c52 f44735 c4232d 831639','teal':'bcffe7 26dbc0 0c999f 214477','iron':'f5ffff a8bac8 69829c 364560','purple':'faabff b457fc 6820bb 3f1958','pearl':'ffffff fff8ff f7c6ed 958de3 76e1f7','fur':'a5776c 703d3a 462138','pink':'ffe0be ff9b89 da5363','jade':'adff95 3cdf82 14948b 163964','dark':'59324b 301e36 20132b','paper':'fff9d7 ffdc99 e89357'}.items(): grad(k,v,'0.2 0 0.4 1')
def c(v): return 'none' if not v else f'url(#{v})' if v in G else '#'+v
def shape(tag,attr,f,l=0,s=INK,o=1):
    return f'<{tag} {attr} fill="{c(f)}"'+(f' stroke="{c(s)}" stroke-width="{l}"' if l else '')+(f' opacity="{o}"' if o!=1 else '')+'/>'
def p(d,f='',l=0,s=INK,o=1):return shape('path',f'd="{d}"',f,l,s,o)
def e(x,y,a,b,f,l=0,s=INK,o=1):return shape('ellipse',f'cx="{x}" cy="{y}" rx="{a}" ry="{b}"',f,l,s,o)
def dot(x,y,a,f,l=0,s=INK,o=1):return e(x,y,a,a,f,l,s,o)
def r(x,y,w,h,t,f,l=0,s=INK,o=1):return shape('rect',f'x="{x}" y="{y}" width="{w}" height="{h}" rx="{t}"',f,l,s,o)
def line(d,col='fff',w=4,o=1):return p(d,'',w,col,o)
def group(body,transform):return f'<g transform="{transform}">{body}</g>'
def tr(body,x,y,k=1,a=0):return group(body,f'translate({x} {y}) rotate({a}) scale({k})')
def rot(body,a,x=100,y=100):return group(body,f'rotate({a} {x} {y})')
def star(x,y,k=1,color='fff'):
    return tr(p('M0 -23Q2 -3 18 0Q2 2 0 23Q-2 3 -18 0Q-2 -3 0 -23Z',color),x,y,k)
def save(name,body,w=200,h=200,folder='items',anchor='0.5,0.5'):
    used=set(re.findall(r'url\(#([^)]+)\)',body));defs=''.join(v for k,v in G.items() if k in used)
    svg=f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" data-anchor="{anchor}" stroke-linejoin="round" stroke-linecap="round">\n'+(f'<defs>{defs}</defs>\n' if defs else '')+body+'\n</svg>\n'
    (OUT/folder).mkdir(exist_ok=True,parents=True); (OUT/folder/f'{name}.svg').write_text(svg,encoding='utf8')

def treasure():
    # Irregular rims and individual facets; colors selected by plane, not random noise.
    forms=[[(12,112),(25,65),(60,55),(82,29),(131,35),(145,57),(169,67),(189,120),(160,154),(100,174),(38,156)],[(10,123),(23,92),(47,83),(55,50),(120,22),(150,37),(153,71),(181,92),(189,135),(146,170),(64,168)],[(16,134),(25,72),(58,38),(92,41),(110,22),(155,32),(180,74),(174,104),(191,131),(144,166),(57,178)],[(9,104),(47,54),(83,60),(111,26),(153,48),(161,86),(184,93),(188,129),(149,165),(73,175),(28,148)],[(14,131),(32,66),(70,29),(129,37),(137,66),(165,65),(187,105),(166,153),(120,176),(56,162),(43,142)]]
    def pts(a):return ' '.join(f'{x} {y}' for x,y in a)
    for typ,colors in [('gold','fff699 ffc612 ffffe2 ffe948 ffbd06 f38a00 ffaa00 c65012 ed7304 ff9900 ffe94a gold ffff8b ffb000 d95805'),('rock','ada5b2 85869e d4c9c1 c0b6be 9995a6 655d77 797588 3d344f 504565 635975 9692a6 rock d8d1cb 76748e 463853')]:
        pal=colors.split()
        for i,A in enumerate(forms):
            B=[(round(x*.64+35),round(y*.61+29)) for x,y in A]; rim='M'+pts(A)+'Z'
            b=p(rim,pal[11],10)+p('M'+pts(B)+'Z',pal[11]);
            for j in range(len(A)):
                n=(j+1)%len(A); b+=p('M'+pts([A[j],A[n],B[n],B[j]])+'Z',pal[j],1,pal[j]);
            b+=p('M'+pts(B[:5]+[(90,83),B[0]])+'Z',pal[12],o=.6)+p('M'+pts(B[6:10]+[(110,124)])+'Z',pal[13])+p('M'+pts([A[8],A[9],B[8]])+'Z',pal[14])
            b+=line('M'+pts(B[1:4]),'fffde8',5,.88 if typ=='gold' else .4)+line(rim,INK,6)
            for x,y,d in [(64+3*i,114,8),(78+3*i,106,4),(135-i*2,87,6),(128-i*2,95,3)]:
                b+=p(f'M{x-d} {y}l{d} {-d*.7} {d} {d*.4} {-d*.7} {d}Z',pal[14],o=.72)+line(f'M{x-d+2} {y+2}l{d} {d*.5}',pal[12],2)
            if typ=='gold':b+=star(62+i*5,64,.8)+star(149,123,.45,'fffac1')
            else:b+=line('M'+pts([A[3],B[3]])+'l-8 15 13 9 -9 20',pal[9],4)+line('M'+pts([A[8],B[8]])+'l-10 -13 -10 3',pal[8],4)
            save(f'{typ}-{i+1:02}',b)
    for typ,vals in {'diamond':'d9ffff 68fdff 00d9ff 0084ef 2b39be a7ffff ffffff','diamond-pink':'fff5ff ffb9ff ff5cd0 df31af 781478 ffcce6 ffffff','diamond-black':'cacbf9 746fac 464481 292251 161229 8d95ee edffff','emerald':'ddffc0 7cfba8 19e59b 008774 163866 b4ffb5 ffffff','ruby':'fff5b2 ffad9b ff4963 da144d 861343 ffc1a4 ffffff'}.items():
        z=vals.split(); d='M10 77L47 32 151 32 190 77 103 178Q100 181 97 178Z';b=p(d,z[3],10)
        for a,t in enumerate(['M10 77L47 32 65 77Z','M47 32H151L100 77Z','M151 32L190 77H134Z','M10 77H65L100 178Z','M134 77H190L100 178Z','M65 77L100 32 134 77 100 178Z','M47 32L100 32 65 77ZM100 32H151L134 77Z']):b+=p(t,z[a],.5,z[a])
        b+=p('M65 77H134L100 178Z',z[2])+p('M100 78H134L100 178Z',z[3])+p('M11 77H65L41 108Z',z[1])+p('M100 33L133 76H65Z',z[0])+p('M134 77H190L152 117Z',z[3])+line('M21 77H182M49 36L65 77 99 35 134 77 149 38M65 77L99 168','fff',3,.73)+line(d,INK,6)+star(55,51,1.05)+star(149,87,.55)
        save(typ,b)
    coin=dot(100,100,84,'brass',8)+dot(100,92,79,'gold',4,'91441d')+dot(100,92,63,'brass',5,'ffffa3')+dot(100,95,58,'gold')+p('M99 43L114 73 147 78 123 102 129 137 99 120 68 137 76 101 50 78 84 73Z','fff3a2',5,'d07110')+line('M36 67Q45 35 86 24','fffdd1',7)+star(49,46,.7)
    save('coin',coin)
    bar=p('M10 116L25 74 136 36 181 56 193 103 75 162Z','brass',8)+p('M25 74L136 36 181 56 82 100Z','fff370')+p('M25 74L82 100 75 157 14 114Z','gold')+p('M82 100L181 56 188 99 75 157Z','ec8007')+p('M119 88L143 77 113 135 90 146Z','ffc724')+line('M26 76L82 100 179 57M82 101L77 139','fffab0',5)+line('M46 74L131 44','fff',4)+star(56,89,.86)
    save('bullion',bar)
    egg=p('M100 12C147 12 183 104 160 150C137 201 56 198 37 146C19 100 57 12 100 12Z','gold',8)+line('M40 107Q100 143 159 107M44 142Q100 177 155 142','b94d0d',7)+line('M43 103Q100 139 157 103M47 138Q100 173 153 138','fff893',5)+line('M54 81Q61 52 82 37','fffde4',12)+star(123,72)+star(68,99,.48)
    save('golden-egg',egg)
    bag=p('M75 54Q62 45 53 23Q67 13 85 22Q102 1 116 21Q137 12 150 25L126 55Q180 88 177 143Q177 187 105 187C17 192 14 151 30 111Q41 78 75 54Z','bag',8)+p('M44 159Q158 186 151 88Q182 120 169 153Q149 197 57 177Z','672139',o=.46)+line('M40 123Q48 88 78 72M68 28L78 42M104 21L101 37','ffdb92',7)+line('M68 57Q94 63 131 55M127 58Q160 54 151 92M130 61Q126 73 139 80','532635',15)+line('M68 56Q94 62 131 54M127 58Q160 54 151 92M130 61Q126 73 139 80','ffce69',8)+line('M78 54l6 9m10 -9 6 9m10 -10 6 9','994526',3)
    save('gold-bag',bag+tr(coin,49,72,.52))
    question='M78 102C77 77 127 74 125 100Q124 110 109 116Q100 121 100 131'
    save('mystery-bag',bag+line(question,INK,21)+line(question,'ffed81',12)+dot(100,151,10,'ffed81',5)+star(144,130,.58))
    bone=p('M46 35C17 21 2 60 28 73Q19 107 54 100L69 85 117 134C103 152 115 181 140 165Q165 188 179 164Q189 148 171 136Q187 107 156 104L139 113 87 64C108 39 87 9 60 26Z','bone',8)+line('M40 46Q25 42 29 58M63 41Q76 29 83 44M79 66L133 120','fffde2',8)+line('M26 74L40 71M169 135L154 134','b86a41',5)
    save('bone',bone)
    skull=p('M49 131C10 119 11 54 48 31Q94 1 148 28C189 49 187 115 156 128L144 131 139 166 116 172 104 184 80 181 72 169 51 163Z','bone',8)+line('M35 72Q44 30 92 29','fffde8',10)+e(65,91,25,30,'dark',5,'b87e58')+e(135,86,23,27,'dark',5,'b87e58')+p('M97 112L85 135 99 130 110 133 103 113Z',INK)+line('M73 170L74 149M115 173L116 149M94 181V157M119 22L109 44 121 49 114 64','873e2b',5)
    save('skull',skull)
    save('fossil',p('M18 122L34 49 82 20 157 33 185 95 153 166 77 181Z','rock',8)+line('M113 150C45 174 17 86 76 55C144 21 181 111 127 125Q86 141 79 104C74 75 113 64 123 88Q129 109 110 105','633345',25)+line('M113 150C45 174 17 86 76 55C144 21 181 111 127 125Q86 141 79 104C74 75 113 64 123 88Q129 109 110 105','bone',16)+line('M60 130L46 136M53 81L34 76M94 58L89 40M140 77L156 66M132 118L138 130','c48e66',5))
    spark=star(145,23,.98,'ff8037')+star(145,23,.63,'fff58a')+line('M123 16L117 11M168 24L177 19M159 9L162 6','ff9f26',5)
    fuse=line('M98 60C75 30 125 14 144 23',INK,12)+line('M98 60C75 30 125 14 144 23','ffb540',4)
    keg=p('M39 56Q98 34 162 56Q183 118 159 175Q101 197 41 175Q18 120 39 56Z','red',9)+line('M59 58Q47 99 57 175M98 58V179M140 56Q152 99 140 175','881d38',4)+e(100,56,61,13,'leather',6)+fuse+spark
    for y in (64,148):keg+=tr(p('M-65 0Q0 17 65 0L68 16Q0 34 -68 16Z','iron',5)+dot(-53,12,4,INK)+dot(53,12,4,INK),100,y)
    keg+=r(41,90,118,56,9,'paper',5)+line('M56 103H80M68 103V133M90 133V103L109 133V103M120 103H144M132 103V133','aa1d26',8)
    save('tnt',keg)
    for name,color in [('ice-crystal','ice'),('sun-crystal','gold'),('obsidian','dark'),('amethyst','purple')]:
        rod=p('M0 5L-34 -19 -33 -119 0 -158 36 -117 33 -20Z',color,7)+p('M-31 -116L0 -153 4 -103Z','fff',o=.65)+p('M4 -103L32 -116 29 -20 1 0Z','21183c',o=.4)+line('M-22 -102V-51M-22 -39V-33','fff',6,.78)+line('M-32 -118L4 -103 33 -117M4 -103L0 -1','fff',3,.5)
        save(name,tr(rod,94,177,.72,-38)+tr(rod,107,170,.68,35)+tr(rod,92,180,1,5)+star(73,71,.9)+star(147,119,.48))
    save('meteor',p('M20 99L36 52 78 26 154 11 133 44 189 24 168 82 191 67 172 131 124 171Z','red',6)+p('M36 105L105 44 91 87 160 56 125 110 163 100 123 149Z','gold')+tr(p('M0 0L4 -43 46 -78 104 -62 128 -22 115 28 73 54 19 35Z','brass',8)+e(34,-19,19,21,'leather',5,'fff072')+dot(85,11,13,'leather',4,'ffce38')+dot(90,-38,9,'leather')+star(67,-51,.7),16,132))
    save('mushroom',p('M70 96Q80 121 61 153C42 193 141 201 139 160L123 94Z','bone',8)+e(101,104,80,22,'leather',6)+p('M15 103C10 53 58 13 102 16C158 15 186 62 185 103Q183 116 162 109Q105 90 33 111Q16 116 15 103Z','red',8)+e(53,71,18,21,'fff1ca')+e(103,40,21,13,'fff1ca')+dot(143,78,14,'fff1ca')+line('M83 136L79 156','fffed9',8))
    save('pearl',p('M20 116Q3 91 23 75Q19 47 44 46Q53 19 77 29Q101 8 120 28Q152 17 161 49Q186 53 179 78Q198 106 175 120L109 166Z','purple',7)+line('M21 77L94 141M46 47L91 129M76 28L101 120M121 29L107 130M159 51L113 147M180 80L112 148','ffb7ed',5)+dot(100,104,49,'pearl',6)+e(84,83,13,10,'fff')+star(126,77,.67)+p('M16 122Q106 171 184 122Q174 161 153 159Q139 182 117 174Q101 192 80 175Q57 183 47 163Q19 155 16 122Z','purple',7)+line('M44 145Q108 174 154 144','ffb0f6',5))
    gem=p('M0 -18L14 0 0 18 -14 0Z','teal',4)+line('M-5 -3L0 -10','fff',3)
    save('crown',p('M20 63L65 97 100 32 138 97 180 63 156 162Q100 178 44 162Z','gold',9)+p('M27 79L62 150 86 150 66 109M174 79L143 150H115L136 109','e3770c')+line('M44 143Q101 157 156 143','a74015',9)+line('M43 139Q100 152 157 139','fff590',6)+''.join(dot(x,y,13,'gold',6) for x,y in [(19,60),(100,32),(181,60)])+tr(gem,100,110,1.45)+star(90,88,.8))
    chest=r(17,44,166,130,18,'wood',9)+line('M22 91H178M24 124H176M24 148H176',INK,6)+p('M19 94Q15 40 44 37H153Q185 40 181 94Z','leather',6)+line('M41 52H159','fff6a1',6,.5)+r(17,86,166,17,4,'gold',5)+''.join(r(x,38,22,134,6,'brass',5)+dot(x+11,58,4,INK)+dot(x+11,154,4,INK) for x in (34,144))+r(78,82,44,50,9,'gold',6)+dot(100,101,8,INK)+line('M100 100V118',INK,8)+star(59,68)
    save('chest',chest)
    save('timepiece',dot(100,29,20,'gold',6)+dot(100,29,10,'dark')+r(84,34,32,20,6,'brass',5)+dot(100,111,76,'brass',8)+dot(100,107,62,'bone',5)+''.join(rot(line('M100 53V62','944029',5),i*30,100,107) for i in range(12))+line('M100 75V107L128 122',INK,8)+dot(100,107,7,'red',4)+star(50,57))
    idol=p('M51 48L20 27 23 85 38 106 47 145 34 177 167 177 151 142 168 85 180 29 146 49 101 16Z','gold',8)+p('M41 70L84 81 101 100 119 79 158 68 135 113 65 113Z','leather',5)+p('M54 86L84 92 77 102H63ZM146 86L116 92 123 102H137Z','teal')+tr(gem,100,55)+p('M100 90L84 119 117 119Z','gold',4)+r(67,129,66,25,7,'bone',5)+line('M84 130V152M102 130V152M120 130V152','b06114',4)+star(51,58,.66)
    save('idol',idol)
    for i in range(4):
        f=[-8,1,11,0][i]; bob=[0,-5,0,3][i]
        body=p('M30 124C20 49 141 25 165 107L173 141Q145 167 77 158Q25 158 30 124Z','fur',7)+e(94,132,43,24,'bone')+e(70,79,18,18,'pink',7)+p('M85 74L78 50 98 60 108 41 125 59 141 52 144 76Z','fur',6)+e(114,91,14,20,'fff6dc',4)+e(138,87,11,17,'fff6dc',4)+dot(119,96,8,INK)+dot(142,91,7,INK)+dot(120,92,3,'fff')+dot(143,88,3,'fff')+e(145,119,38,20,'bone',5)+e(169,108,21,14,'pink',5)+e(163,103,7,3,'fff')+line('M121 126L101 130M123 132L106 142','57273a',3)
        foot=p('M-22 -4Q0 -25 20 -4L23 7Q12 14 -21 8Z','pink',5)+line('M1 9L0 2M12 9L10 1','8f3744',3)
        b=tr(body,0,bob)+tr(foot,52+f,157-bob,.95,-f)+tr(foot,147-f,155+bob,.96,f)
        save('mole-'+str(i+1),b)
        diamond=(OUT/'items/diamond.svg').read_text().split('\n')[1];save('mole-gem-'+str(i+1),tr(diamond,13,6+bob,.43)+b)

if __name__=='__main__':treasure()
