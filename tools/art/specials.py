"""World-specific hazards, collectibles and map symbols."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).parent))
from interface import *

def get(key):
    svg=(OUT/(key+'.svg')).read_text(encoding='utf8').split('\n')[1]
    return re.sub('<defs>.*?</defs>','',svg)

def special():
    tooth=p('M-11 0L0 28 11 0Z','bone',5)
    head=p('M19 81Q4 26 44 21L90 17Q121 20 131 57L169 67Q191 74 186 100L181 117 118 117 100 109 63 118 34 108Z','bone',8)+p('M36 76Q28 40 62 37Q96 33 96 64Q94 82 72 88Q47 90 36 76Z','dark',5,'bb6d44')+p('M117 73L141 94 106 92Z','dark',4)+e(168,90,8,12,'dark')+line('M24 54Q26 26 59 29M132 64L160 72','fffde2',6)+line('M97 22L86 38 107 49 101 62','a0644c',4)
    jaw=p('M27 94L53 85 83 135 165 156Q179 166 159 179L57 158 30 134Z','bone',7)+dot(48,109,12,'paper',4)+line('M63 145L145 164','fffada',5)
    save('dino-skull',jaw+''.join(tr(tooth,x,110,.83 if x in [80,124,160] else 1.15,7) for x in [80,102,124,145,164])+head)
    save('ancient-gold',p('M41 60L103 15 168 61 177 135 106 184 28 142Z','brass',8)+dot(101,100,61,'gold',6,'914220')+''.join(rot(p('M90 63L100 17 111 63Z','gold',4,'9d4017'),i*45) for i in range(8))+dot(100,100,41,'leather',6,'ffde57')+tr(get('items/ruby'),61,62,.39)+star(48,66,.81))
    save('hot-gold',tr(get('items/gold-04'),1,1,.99).replace('#ffbd06','#ff633c').replace('#ff9900','#e33111').replace('#ffe94a','#ff8744')+line('M27 116L59 95 73 116 98 96 102 53M99 96L127 111 151 92 177 115M128 111L113 139 123 165','ff3a0c',12)+line('M27 116L59 95 73 116 98 96 102 53M99 96L127 111 151 92 177 115M128 111L113 139 123 165','fff892',5)+tr(get('fx/flame'),91,2,.35))
    save('spikes',r(15,127,170,37,9,'wood',7)+''.join(tr(p('M-21 0L0 -95 21 0Z','iron',7)+p('M0 -72V-6H-14Z','ecfeff')+p('M-8 -50L0 -90 9 -50Z','red'),x,130,k) for x,k in [(40,.8),(100,1.1),(160,.8)])+''.join(bolt(x,146) for x in [34,100,166]))
    save('star-shard',p('M97 9L171 54 145 146 84 187 27 126 59 75Z','purple',7)+p('M97 14L103 74 164 56Z','fffbaa')+p('M96 15L60 84 100 76Z','ffe5ff')+p('M37 124L105 77 85 177Z','823dea')+p('M105 77L142 143 165 57Z','5758d1')+line('M100 16L103 76 164 58M62 80L102 76 84 175','fff9dd',4)+star(78,61,.84)+star(131,100,1.32,'fffeaa'))
    save('opal',p('M14 103Q34 12 85 17L154 43Q206 65 171 136L116 179Q79 197 32 154Z','rock',7)+p('M36 94Q47 49 96 43Q170 45 148 105Q130 165 72 149Q36 139 36 94Z','teal',5,'c5fff5')+p('M53 88L75 51 86 99 136 59 112 107 142 118 75 145Z','pearl',o=.79)+p('M102 96L133 70 109 124 62 120Z','c9ff8f')+line('M52 89Q53 67 71 61','fff',7)+star(103,56,.86))
    save('sea-mine', ''.join(rot(p('M91 47L88 16 112 16 109 47Z','iron',6)+r(82,9,36,16,6,'red',5),i*45) for i in range(8))+dot(100,100,63,'iron',8)+dot(100,100,48,'dark',5)+tr(get('items/skull'),65,67,.35)+dot(143,60,6,'fff')+line('M60 64L65 59','fff',6))
    save('lotus',p('M99 186C63 174 16 179 7 100Q86 91 99 164Q120 83 192 100Q177 174 99 186Z','jade',7)+p('M99 164Q18 163 21 50Q79 47 99 104Q127 46 176 50Q173 163 99 164Z','purple',7)+p('M99 154Q36 80 100 11Q159 83 99 154Z','pink',7)+p('M100 173Q29 151 31 97Q82 108 100 137Q121 101 172 97Q166 151 100 173Z','pink',5)+tr(get('items/emerald'),55,65,.45)+star(77,89,.77))
    save('sea-coin',tr(get('items/coin'),0,0)+dot(100,93,55,'teal',4,'fff99e')+p('M90 63V114Q73 110 74 89L57 99Q62 131 100 140Q139 131 144 99L126 89Q128 110 110 114V63Z','bone',4)+dot(100,63,13,'bone',4)+dot(100,63,6,'teal'))
    pick=p('M84 84L68 171Q66 185 80 187L92 188Q105 189 108 176L122 70Z','leather',8)+line('M88 102L77 165','ffc362',5)+p('M15 89Q45 25 117 34Q170 39 188 98Q143 61 113 69L36 92Z','iron',8)+p('M31 81Q73 35 121 43L131 57Q77 41 31 81Z','fff')+r(83,26,42,58,7,'gold',7)+bolt(104,54)
    ui('pickaxe',pick)
    ui('crest',rot(pick,45)+rot(pick,-45)+tr(get('items/gold-02'),23,47,.77)+star(67,88,1.03))
    ui('app-icon',r(0,0,200,200,42,'dark')+r(6,6,188,188,38,'teal',5,'ffbc45')+tr(get('ui/crest'),1,0,.98))
    modes={'classic':pick,'versus':rot(pick,-44)+rot(pick,44),'puzzle':get('ui/icon-puzzle'),'zen':get('items/lotus'),'time-attack':get('items/timepiece'),'daily':get('ui/star')}
    for i,(n,s) in enumerate(modes.items()):ui('mode-'+n,dot(100,100,94,'brass',7)+dot(100,100,82,['teal','red','purple','jade','dark','teal'][i],5,'602339')+tr(s,19,19,.81)+star(40,39,.77))
    # Long tile: top can be moved vertically to indicate the rising hazard.
    body=r(0,54,1920,1026,0,'red')
    for x in range(0,1920,120):
        body+=tr(p('M0 45Q30 4 60 45T120 45V115H0Z','red')+p('M0 45Q30 4 60 45T120 45V67Q90 95 60 64T0 67Z','gold')+line('M0 45Q30 4 60 45T120 45','fff6af',6)+e(36,79,13,5,'ffb53c')+e(78,90,6,3,'ffca66'),x,0)
    save('lava-rise',body,1920,1080,'fx','0,0')
    fx('sand-wind',line('M9 73H142C201 73 161 17 143 46M32 102H164C194 102 197 68 178 68M72 130H136C169 130 161 166 139 160','ffecba',8,.77))
    for j in range(2,7):
        # Horizontal squash, with a brass edge visible even at the narrowest frame.
        k=[.75,.4,.15,.4,.75][j-2];edge=e(100,100,87*k+6,87,'brass',5)
        save('coin-spin-'+str(j),edge+group(get('items/coin'),f'translate({100-k*100} 0) scale({k} 1)'),'200','200','fx')

if __name__=='__main__':special()
