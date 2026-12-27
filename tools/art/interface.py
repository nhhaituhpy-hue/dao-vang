"""Wood, enamel, brass and painted lettering for the desktop and touch interface."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parent))
from treasure import *

def ui(n,b,w=200,h=200):save(n,b,w,h,'ui')
def fx(n,b):save(n,b,folder='fx')
def bolt(x,y,t=1):return tr(dot(0,0,10,'brass',3)+line('M-4 3L4 -3','7c3520',3)+line('M-6 -4L-2 -7','ffe995',2),x,y,t)
def planks(w,h):
    b=r(7,13,w-14,h-18,30,'dark',9)+r(7,5,w-14,h-22,28,'leather',8)+r(17,15,w-34,h-43,21,'wood',4,'ffc170')
    for y in range(75,h-44,66):
        b+=line(f'M20 {y}q{w//3} 5 {w-40} 0','562136',6)+line(f'M20 {y+4}q{w//3} 5 {w-40} 0','ed945a',3,.63)
    for y in range(29,h-54,66):
        for x in range(37,w-210,243):
            b+=tr(line('M1 3Q34 -4 62 3T186 2M27 29Q58 32 104 23T171 24','ffd883',3,.22)+line('M91 12C47 8 52 24 92 18Q112 14 156 17','481635',3,.42),x,y)
    for x in (33,w-33):
        for y in (30,h-44):b+=bolt(x,y,.92)
    return b

def controls():
    ui('hud-board',planks(460,152)+r(48,24,364,92,16,'dark',4,'642435')+line('M58 116H398','f4ad56',3),460,152)
    ui('panel',planks(840,600)+r(42,40,756,501,27,'paper',6,'572032')+r(54,52,732,477,21,'',3,'c47343'),840,600)
    ui('sign',planks(620,162),620,162)
    ui('speech',p('M47 9H379Q421 9 421 51V97Q421 140 375 140H137L67 187 75 140H47Q8 140 8 98V52Q8 9 47 9Z','paper',8)+line('M26 58Q23 22 58 22H343','fff',7),430,200)
    ui('progress-track',r(4,5,392,46,23,'brass',6)+r(11,12,378,31,16,'dark',3),400,56)
    ui('progress-fill',r(0,0,378,31,15,'jade')+r(11,4,354,7,4,'fff',o=.6)+''.join(p(f'M{x} 28l18 -25h13l-18 25Z','fff',o=.22) for x in range(14,342,34)),378,31)
    for name,f in [('honey','gold'),('berry','red'),('mint','jade'),('slate','iron'),('violet','purple')]:
        b=r(7,17,426,105,37,'dark',8)+r(7,6,426,103,36,'brass',8)+r(16,13,408,86,29,f,4,'8a3c2c')+line('M36 49Q35 26 63 26H377Q398 26 402 39','fffad7',7,.78)+line('M49 88Q181 94 383 87','842935',5,.26)+e(42,36,12,5,'fff',o=.79)
        ui('button-'+name,b,440,130)
        ui('round-'+name,dot(100,106,88,'dark',7)+dot(100,95,88,'brass',8)+dot(100,94,76,f,5,'763133')+line('M40 67Q69 11 134 39','fffbd3',8,.75)+line('M58 143Q100 174 141 143','5b2436',6,.3))
    for n,paint in [('star','gold'),('star-empty','iron')]:
        ui(n,p('M91 18Q100 2 109 18L131 64 180 72Q196 75 184 87L150 123 158 174Q159 190 144 182L100 159 56 182Q40 191 42 173L51 123 15 87Q4 74 20 72L70 64Z',paint,9)+p('M100 24V104L26 81 76 71ZM100 104L175 80 141 119 148 172Z','fff8d6',o=.5)+line('M61 135L62 121 25 84M81 60L99 23','fff9dd',5)+star(77,78,.63))
    ui('heart',p('M100 178C80 157 13 118 12 70C10 20 70 3 100 46C135 2 192 24 188 73Q184 122 100 178Z','red',9)+line('M31 70Q33 34 64 39','ffe3cd',10)+line('M157 100Q139 130 102 155','ff9c6c',5))
    icons={
      'play':'M62 41Q62 29 75 37L163 92Q174 99 163 108L75 163Q62 171 62 159Z',
      'pause':'M52 43H86V157H52ZM114 43H148V157H114Z',
      'next':'M39 42L125 100 39 158ZM138 43H164V157H138Z',
      'home':'M19 89L100 24 180 89 162 110 148 98V168H117V122H82V168H50V98L36 110Z',
      'back':'M90 28L18 100 90 169V128Q148 121 173 166Q183 79 90 74Z',
      'sound':'M22 78H51L97 35V165L51 123H22ZM120 74Q147 100 120 126L133 140Q171 100 133 60ZM146 46Q201 100 146 154L159 168Q226 100 159 32Z',
      'mute':'M22 78H51L97 35V165L51 123H22ZM114 76L129 60 150 83 171 60 186 76 165 99 186 122 171 138 150 115 129 138 114 122 135 99Z',
      'music':'M63 64V128C35 120 15 147 32 163C47 180 85 171 86 145V78L151 63V113C121 106 103 130 116 147C129 164 174 159 174 130V24L63 47Z',
      'full':'M28 28H86V48H48V86H28ZM114 28H172V86H152V48H114ZM28 114H48V152H86V172H28ZM152 114H172V172H114V152H152Z',
      'close':'M36 58L58 36 100 78 142 36 164 58 122 100 164 142 142 164 100 122 58 164 36 142 78 100Z',
      'check':'M14 103L37 80 79 121 164 36 187 59 79 165Z',
      'restart':'M55 49A68 68 0 1 1 32 111L60 109A40 40 0 1 0 76 70L99 92H29V23Z',
      'plus':'M85 30H115V85H170V115H115V170H85V115H30V85H85Z',
      'minus':'M30 85H170V115H30Z',
      'map':'M17 54L70 29 131 54 183 29V146L131 171 70 146 17 171ZM70 35L70 143ZM131 57L131 166Z',
      'bolt':'M98 12L37 111H91L77 189 166 79H111L142 12Z',
      'bag':'M29 65H171L183 170H17ZM62 65V54C62 6 138 6 138 54V65H117V54C117 34 83 34 83 54V65Z',
      'help':'M43 73C38 7 165 4 156 71C153 106 114 98 114 128H84C78 82 126 88 124 66C123 45 70 50 74 73ZM84 144H115V174H84Z',
      'puzzle':'M33 33H80A23 23 0 1 1 120 33H166V81A22 22 0 1 1 166 119V166H119A23 23 0 1 0 81 166H33V119A23 23 0 1 0 33 81Z',
      'profile':'M100 22A35 35 0 1 1 99 22ZM27 170Q27 107 100 107Q173 107 173 170Z'}
    for n,d in icons.items():
        symbol=p(d,'bone',8)+p(d,'fff9da')
        ui('icon-'+n,tr(symbol,8,12,.9) if n=='puzzle' else symbol)
    gear=''.join(rot(r(83,11,34,61,8,'bone',7),i*45) for i in range(8))+dot(100,100,67,'bone',6)+''.join(rot(r(86,16,28,60,6,'fff3c2'),i*45) for i in range(8))+dot(100,100,54,'bone')+dot(100,100,27,'wood',8)
    ui('icon-settings',gear)
    ui('icon-lock',line('M58 100V72C58 5 142 5 142 72V100',INK,33)+line('M58 100V72C58 5 142 5 142 72V100','iron',19)+r(35,82,130,98,19,'gold',8)+dot(100,120,15,INK)+line('M100 132V151',INK,14)+line('M55 115Q55 97 78 97','fffad0',6))
    cup=line('M61 53H19Q19 112 78 113M139 53H181Q181 112 122 113',INK,25)+line('M61 53H19Q19 112 78 113M139 53H181Q181 112 122 113','brass',12)+p('M48 29H152Q155 117 113 126V143L145 153V173H55V153L87 143V126Q45 115 48 29Z','gold',8)+r(38,21,124,21,8,'brass',6)+line('M65 55Q65 89 78 99','fff6ac',8)+star(106,74,1.13)
    ui('trophy',cup)
    ui('pin',p('M100 191Q35 117 35 76A65 65 0 0 1 165 76Q165 117 100 191Z','red',8)+dot(100,76,36,'bone',6)+line('M55 57Q66 31 97 29','fff0c1',6))
    ui('ribbon',p('M92 54L12 34 39 83 12 124 101 135H399L487 124 460 83 487 34 408 54Z','red',8)+p('M66 103L101 135V80H399V135L434 103Z','831639',6)+p('M65 104V24Q250 0 435 24V104Q250 80 65 104Z','red',8)+line('M79 34Q250 13 421 34M79 90Q250 68 421 90','ffb349',4),500,150)

def wordmark():
    letters={'Đ':'M10 0H52Q106 0 106 72T52 144H10V84H-3V58H10ZM44 30V58H62V84H44V114H52Q72 114 72 72T52 30Z',
    'A':'M-3 144L27 0H79L110 144H74L70 116H36L32 144ZM41 86H65L53 25Z',
    'O':'M52 -3Q105 -3 105 72T52 147Q-1 147 -1 72T52 -3ZM52 29Q34 29 34 72T52 115Q70 115 70 72T52 29Z',
    'V':'M-1 0H34L52 109 71 0H106L79 144H25Z',
    'N':'M2 0H40L73 84 68 0H103V144H68L33 59 37 144H2Z',
    'G':'M104 49H68Q68 28 53 28Q34 28 34 74Q34 116 54 116Q70 116 70 91H51V63H105V140H82L79 127Q70 148 46 147Q-1 147 -1 73Q-1 -3 54 -3Q104 -3 104 49Z'}
    b='';seq=[]
    for i,ch in enumerate('ĐAOVANG'):
        x=51+i*115+(31 if i>=3 else 0);y=80+int((i-3)**2*2.4);d=letters[ch]+('M13 -46L53 -44 72 -15H42Z' if ch=='A' else '')
        seq.append((x,y,d,i))
    for dy,w,col,fill in [(19,28,INK,INK),(10,25,INK,'wood'),(3,18,'a04017','brass'),(0,11,'fff3b7','gold'),(0,5,'7d301e','gold')]:
        for x,y,d,i in seq:b+=tr(f'<path fill-rule="evenodd" d="{d}" stroke-width="{w}" stroke="{c(col)}" fill="{c(fill)}"/>',x,y+dy,1,(i-3)*1.85)
    ui('wordmark-vi',b+star(70,97,1.6)+star(535,179,.91)+star(845,115,1.5),930,314)

def effects():
    fx('sparkle',star(100,100,4.1));fx('cross',star(100,100,3.6,'fff59a')+rot(star(100,100,2.2),45)+dot(100,100,16,'fff'))
    fx('glow','<defs><radialGradient id="bloom"><stop stop-color="#fff"/><stop offset=".34" stop-color="#fff" stop-opacity=".5"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><circle fill="url(#bloom)" cx="100" cy="100" r="100"/>')
    fx('shockwave',dot(100,100,89,'',8,'fff')+dot(100,100,76,'',2,'fff',.6))
    fx('burst',''.join(rot(p('M96 72L88 7 114 7 104 72Z','fff',o=.87),i*30) for i in range(12)))
    fx('smoke',e(81,126,58,43,'fff',o=.46)+dot(124,103,57,'fff',o=.64)+dot(82,79,56,'fff',o=.54)+dot(125,75,38,'fff',o=.44))
    fx('bubble',dot(100,100,85,'fff',o=.19)+dot(100,100,85,'',6,'c8ffff',.84)+line('M39 79Q51 41 94 39','fff',12)+dot(45,101,7,'fff')+line('M164 115Q157 149 127 159','9effff',7))
    fx('sweat',p('M118 12C106 66 184 123 142 166C103 206 43 175 46 127Q47 84 118 12Z','ice',7)+line('M63 131Q67 106 85 90','fff',9))
    fx('shard',p('M32 65L165 12 125 188 52 133Z','fff')+p('M32 65L165 12 84 80Z','aaa8bc')+p('M84 80L125 188 52 133Z','cecbdb'))
    fx('confetti',p('M44 12L142 28Q104 119 155 166L69 187Q19 109 44 12Z','fff')+p('M36 71L127 62 127 118 41 134Z','cecbdb'))
    fx('spark-trail',p('M3 104L161 86Q194 83 194 101Q194 119 164 116Z','fff'))
    fx('flame',p('M92 6Q150 66 135 98Q156 93 161 55Q203 183 101 191Q21 191 32 102Q58 122 63 89Q90 99 92 6Z','red',6)+p('M76 102Q103 112 104 64C111 102 147 107 138 149Q125 189 87 178Q50 164 76 102Z','gold')+star(101,147,1.24))
    fx('frost-shell',p('M10 66L54 13 144 8 193 71 179 157 128 194 39 179 6 126Z','a7ffff',6,'baffff',.42)+line('M11 68L66 87 54 16M149 19L142 61 190 72M10 125L47 113 106 159 178 158M66 88L43 114M106 159L128 192','efffff',5,.8)+star(53,44,1.2))
    for i in range(6):
        b=''
        for n,k,col in [(11,1,'b83231'),(9,.86,'ff8222'),(7,.59,'fff082'),(6,.4,'fff')]:
            radius=[.28,.59,.9,1,.91,.82][i];pts=[]
            for j in range(2*n):
                a=j*pi/n+i*.12;d=radius*k*((87+9*sin(j*1.7)) if j%2 else (48+9*cos(j*1.7)))
                pts.append(f'{100+d*cos(a):.1f} {100+d*sin(a):.1f}')
            b+=p('M'+' '.join(pts)+'Z',col,o=[1,1,1,1,.69,.31][i])
        fx('blast-'+str(i+1),b)

def badges():
    # Each badge is standalone: import the paths and only the gradients it uses.
    badges=['items/coin','items/bullion','items/crown','items/diamond','items/gold-02','ui/icon-check','items/gold-bag','items/tnt','items/timepiece','items/mystery-bag','ui/icon-map','ui/star','ui/heart','items/golden-egg','items/mole-gem-1','items/fossil','items/pearl','items/meteor','items/idol','ui/trophy']
    for i,s in enumerate(badges):
        body=(OUT/(s+'.svg')).read_text(encoding='utf8').split('\n')[1]
        body=re.sub('<defs>.*?</defs>','',body)
        ribbon=p('M54 118L28 188 61 176 76 194 101 133 128 194 142 175 175 189 146 117Z','red',6)+line('M72 137L55 174M130 137L146 174','ffa14d',5)
        b=ribbon+dot(100,88,79,'brass',7)+dot(100,88,65,['teal','purple','red','jade'][i%4],4,'ffec8b')+tr(body,37,25,.63)+star(42,43,.64)
        save(f'{i+1:02}-'+s.split('/')[-1],b,folder='badges')

if __name__=='__main__':controls();wordmark();effects();badges()
