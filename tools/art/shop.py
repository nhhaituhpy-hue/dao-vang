"""Original vector artwork for the mining supply shop. Run with python -I."""
from pathlib import Path
import math
import random

ROOT = Path(__file__).resolve().parents[2] / 'public/assets/svg'
INK = '#382033'
WHITE = '#fffcec'
PALETTE = {
    'gold': 'fff394 ffc637 f58218 b74324', 'brass': 'ffde72 e18b37 a4482c 702936',
    'red': 'ffae55 ff5143 d62544 881c42', 'coral': 'ffecd3 ff9284 ef4b6b b41d56',
    'purple': 'edabff b270ef 7340b2 432165', 'navy': '8ba1c6 4a5477 2e2d50 211c36',
    'steel': 'fafffd b2d9e5 7795b1 494774', 'blue': '8df9ff 32c7fa 2583dd 433690',
    'glass': 'f0ffff 9cffff 4adad8 1682bb', 'teal': '8afdde 21cdaf 08929e 204d7a',
    'green': 'e4ff69 7ce739 23bc50 097469', 'pine': '81e940 29c15a 108466 175065',
    'cream': 'fffed3 ffe29b eca75d b95d3c', 'leather': 'ffb966 c76839 944131 592736',
    'skin': 'ffdf94 ffad5b f67847 ba3f42', 'rock': 'dfedfc a3acbf 766889 4a3964',
    'pink': 'ffb6da ff4c99 dc246d 8f174c', 'lime': 'ffffb3 ffe837 fda319 e05720',
}
DEFS = {}


def gradient(name, colors, axis='x1="25%" y1="0%" x2="56%" y2="100%"', radial=False):
    stops = colors.split()
    kind = 'radialGradient' if radial else 'linearGradient'
    body = ''
    for i, entry in enumerate(stops):
        color, _, opacity = entry.partition('/')
        body += f'<stop offset="{i/(len(stops)-1):.3f}" stop-color="#{color}" stop-opacity="{opacity or 1}"/>'
    DEFS[name] = f'<{kind} id="{name}" {axis}>{body}</{kind}>'


for key, value in PALETTE.items():
    gradient(key, value)
    gradient(key + 'H', value, 'x1="0%" x2="100%" y1="0%" y2="0%"')
    gradient(key + 'R', value, 'cx="30%" cy="22%" r="79%"', True)


def paint(color):
    return f'url(#{color})' if color in DEFS else color


def shape(tag, attrs, fill, w, stroke, opacity):
    edge = f' stroke="{paint(stroke)}" stroke-width="{w}"' if w else ''
    alpha = f' opacity="{opacity}"' if opacity != 1 else ''
    return f'<{tag} {attrs} fill="{paint(fill)}"{edge}{alpha}/>'


def p(d, c, w=0, s=INK, a=1):
    return shape('path', f'd="{d}"', c, w, s, a)


def l(d, c=INK, w=3, a=1):
    return p(d, 'none', w, c, a)


def e(x, y, u, v, c, w=0, s=INK, a=1):
    return shape('ellipse', f'cx="{x}" cy="{y}" rx="{u}" ry="{v}"', c, w, s, a)


def r(x, y, u, v, radius, c, w=0, s=INK, a=1):
    return shape('rect', f'x="{x}" y="{y}" width="{u}" height="{v}" rx="{radius}"', c, w, s, a)


def g(tr, body, a=1):
    return f'<g transform="{tr}" opacity="{a}">{body}</g>'


def at(x, y, scale, body, angle=0):
    return g(f'translate({x} {y}) rotate({angle}) scale({scale})', body)


def star(x, y, size, c=WHITE, w=0):
    return at(x, y, size/10, p('M0 -10 Q1 -2 9 0 Q1 2 0 10 Q-2 2 -9 0 Q-2 -2 0 -10Z', c, w))


def bolt(x, y, scale=1):
    return at(x, y, scale, e(0, 0, 5, 5, 'steel', 2.3) + e(-1.5, -1.5, 1.7, 1.4, WHITE))


def wire(d, color, w, edge=4):
    return l(d, INK, w+edge*2) + l(d, color, w)


def save(name, body, scene=False):
    folder = ROOT / ('interiors' if scene else 'shop')
    folder.mkdir(parents=True, exist_ok=True)
    width, height = (1920, 1080) if scene else (128, 128)
    defs = ''.join(value for key, value in DEFS.items() if f'url(#{key})' in body)
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
           f'viewBox="0 0 {width} {height}" stroke-linecap="round" stroke-linejoin="round">\n'
           f'<defs>{defs}</defs>\n{body}\n</svg>\n')
    (folder / (name + '.svg')).write_text(svg, encoding='utf-8')


def spark(x, y, scale=1):
    return at(x, y, scale,
              p('M-6 4 L-17 -3 L-7 -6 L-9 -18 L1 -10 L10 -17 L9 -6 L20 -4 L10 3 L16 13 L4 10 L-2 19 L-5 10 L-16 12 Z', 'gold', 4)
              + star(1, 0, 9))


def dynamite():
    sticks = ''
    for x, y in [(44,36),(84,36),(64,31)]:
        sticks += (r(x-13, y, 26, 81, 11, 'redH', 4.5) + e(x, y+6, 13, 6, 'coral', 3.5)
                   + l(f'M{x-7} {y+17}v50', '#ffbb79', 3.5) + l(f'M{x+7} {y+16}v52', '#982443', 3, .75))
    for y in [53,87]:
        sticks += g(f'translate(0 {y})', p('M29 0Q63 8 99 0L99 13Q65 21 29 13Z', 'navyH', 4)
                    + l('M34 5Q55 9 73 8', '#adcee1', 3) + r(70, 3, 13, 13, 3, 'gold', 3))
    return (g('rotate(24 64 67) translate(0 0) translate(64 67) scale(.94) translate(-64 -67)', sticks
             + e(64,37,6,3,INK)) + wire('M76 39Q71 19 92 21', '#efa958', 5, 3.5) + spark(98,21,.95))


def clover():
    leaf = (p('M0 1C-8 -9 -33 -18 -27 -38C-24 -52 -9 -54 0 -44C11 -57 30 -49 28 -33C27 -18 9 -9 0 1Z', 'green', 4.5)
            + p('M0 -41Q-3 -21 0 -2C7 -11 25 -18 25 -35Q22 -22 8 -20Z', 'pine')
            + l('M-20 -32Q-21 -44 -10 -42', '#f9ffae', 5) + e(-17,-25,2,2,WHITE))
    return (wire('M60 60Q68 95 102 115', 'pine', 9) + l('M66 79Q78 101 101 113', '#b0f651', 3)
            + at(61,57,1.03,''.join(g(f'rotate({a})', leaf) for a in [-12,78,168,258])
                 + e(0,0,9,9,'goldR',3) + star(-2,-2,5)) + star(106,21,11,'lime',2.5))


def gem():
    return (p('M-31 -8L-18 -22H18L31 -8L0 23Z', 'blue', 4)
            + p('M-28 -8L-17 -20L-11 -8L0 -20L11 -8L17 -20L28 -8Z', '#cffffa')
            + p('M-11 -8H11L0 19Z', 'glass') + l('M-27 -8H27M-18 -19L-11 -8L0 18L11 -8L18 -19', '#066bb9', 2)
            + star(-13,-12,9))


def polish():
    bottle = (r(42,12,44,28,5,'purpleH',4.5) + l('M49 18V30 M56 18V30 M64 18V30', '#ffe5ff', 3)
              + p('M46 37H82V45C85 54 105 51 106 74L105 99Q103 115 89 116H39Q24 115 23 100L22 74C23 51 43 54 46 45Z', 'glass', 5)
              + p('M29 71Q47 60 68 69T99 67L98 98Q97 109 85 109H42Q29 109 29 98Z', 'purple')
              + r(39,32,50,13,6,'gold',4) + l('M32 68Q34 62 46 58M46 37H61', WHITE, 4)
              + at(64,86,1.06,gem()) + e(89,61,3,3,WHITE))
    return g('rotate(-12 64 65)', bottle) + star(101,29,17,'lime',2.7) + star(116,48,7,'glass',3)


def strength():
    can = (r(32,98,64,21,9,'steelH',4.5)
           + p('M34 17H94L102 31V103Q101 114 64 114Q26 114 26 103V31Z','redH',5)
           + p('M29 60L99 32V51L29 84Z M29 94L99 63V68L29 100Z','#b72451')
           + l('M35 68V35L40 27M35 82V90M45 108H60','#ffbe78',4)
           + r(30,10,68,14,6,'steelH',4.5)+ e(64,12,33,7,'steel',3.5)+e(73,12,9,3,INK)
           + l('M40 12H54',WHITE,3)
           + p('M62 30H87L70 56H90L47 104L56 72H39Z','lime',4.5)+l('M67 36L52 59','#fffced',4))
    return g('rotate(16 64 64) translate(64 64) scale(.95) translate(-64 -64)',can)+star(23,34,12,'lime',3)


def nugget():
    return (p('M-30 6L-22 -12L-8 -14L-3 -21L17 -19L27 -10L31 10L20 19L-17 21Z','gold',4)
            + p('M-27 5L-20 -9L-9 -11L-13 3L-21 8Z M-6 -11L-2 -18H13L17 -13L8 -6Z','#fff585')
            + p('M11 -5L21 -11L28 8L17 13L8 9Z M-20 10L-10 8L6 12L14 17L-16 18Z','#d56516')
            + star(-8,-10,9))


def stone():
    return (p('M-30 6L-20 -15L1 -22L21 -13L31 9L13 21L-18 18Z','rock',4)
            + p('M-26 5L-18 -12L0 -19L-6 -8L-20 6Z','#eafaff') + p('M-3 -7L2 -18L18 -11L11 -5Z','#bfcde3')
            + p('M13 -3L20 -9L28 8L13 17Z M-17 15L-21 9L7 8L11 17Z','#5c5377') + l('M-10 0L-6 -2M-4 4L0 2','#726383',3))


def book(gold):
    cover, spine, trim = ('red','leather','gold') if gold else ('blue','navy','steel')
    body = (r(20,23,89,94,10,spine,5) + r(21,75,83,36,8,'cream',4) + l('M29 105H94','#b96b42',2)
            + p('M73 99V122L83 116L93 122V99Z','teal' if gold else 'red',3)
            + p('M20 101V24Q20 11 32 11H104Q110 11 110 17V89Q110 96 104 96H32Q22 96 20 101Z',cover,5)
            + p('M22 95V24Q22 14 34 13H39V93H32Z',spine) + l('M39 14V94',INK,3)
            + r(46,20,55,67,5,'none',2.7,'#ffdd80' if gold else '#9eeeff')
            + p('M90 13H108V32Z M90 94H108V75Z M21 27H39V38H21Z M21 71H39V82H21Z',trim,3)
            + l('M29 46V61M48 16H76',WHITE,2.6,.72) + at(73,54,.94,nugget() if gold else stone()))
    return g('rotate(-12 64 65) translate(2 0) scale(.98)',body)


def bomb():
    return (wire('M75 37Q68 10 97 22','#edb766',6,3.5) + e(56,73,46,46,'navyR',5)
            + p('M15 75Q30 126 79 103Q95 94 99 75Q97 113 55 116Q17 113 15 75','#211d38')
            + g('rotate(21 71 32)',r(55,22,31,18,4,'navyH',4) + r(52,32,37,10,5,'brass',3.5))
            + l('M23 66Q26 53 39 47','#d1eeff',6) + e(22,76,2.5,3,WHITE)
            + p('M42 91L52 72L42 71L63 50L62 65L83 56L74 74L90 80L70 83L69 102L58 86Z','gold',3.5)
            + star(61,76,10) + spark(101,23))


def magnet():
    body = (p('M21 17Q21 12 26 12H46Q51 12 51 17V75C51 95 77 95 77 75V17Q77 12 82 12H102Q107 12 107 17V75C107 132 21 132 21 75Z','red',5)
            + p('M24 77C31 112 96 117 104 69V76C103 127 25 129 24 77','#a52146')
            + l('M29 52V75Q30 88 40 96M85 51V72','#ffad7b',5))
    for x in (21,77):
        body += r(x,12,30,31,4,'steelH',4.5) + l(f'M{x+6} 34V19H{x+15}',WHITE,3)
    return g('rotate(32 64 64) scale(.94) translate(5 5)',body + p('M68 11L54 39H64L59 62L75 32H66Z','lime',3.2))


def hourglass():
    body = (p('M28 19H100C100 54 74 56 74 64C74 72 100 74 100 109H28C28 74 54 72 54 64C54 56 28 54 28 19Z','glass',5)
            + p('M38 36Q61 30 90 36C85 48 66 55 65 66Q62 58 53 52Z','gold',2.3,'#bc5928')
            + p('M34 105Q38 94 64 83Q86 90 94 105Z','gold',2.3,'#bc5928')
            + l('M65 61L64 83','#f8971b',4) + l('M41 42L51 51M41 87L51 78',WHITE,4.5)
            + l('M52 39L66 40M48 97L61 91','#fffab9',3))
    for tr in ['translate(0 0)','translate(0 128) scale(1 -1)']:
        body += g(tr,r(23,13,82,13,5,'brass',4) + r(17,7,94,14,7,'gold',4.5) + l('M25 12H57',WHITE,3))
    return g('rotate(15 64 64) translate(64 64) scale(.92) translate(-64 -64)',body)


def glasses():
    lens = (p('M-50 -20Q-37 -25 -11 -20Q1 -18 -3 1C-6 19 -21 29 -38 25Q-51 23 -55 6Q-61 -15 -50 -20Z','purple',5)
            + p('M-45 -13Q-34 -17 -15 -13Q-8 -11 -12 1Q-18 20 -37 17Q-48 16 -48 -4Q-49 -11 -45 -13Z','blueR',3.5)
            + p('M-46 -4Q-46 -11 -42 -11L-30 -13L-45 7Z M-41 12L-24 -12L-19 -11L-37 14Z','#b7ffff',a=.65)
            + l('M-47 -18Q-38 -21 -24 -19',WHITE,2.6))
    return g('translate(64 71) rotate(-10)',
             wire('M-52 -2L-40 -34Q-35 -43 -26 -40M52 -2L40 -34Q35 -43 26 -40','navy',9,3.5)
             + r(-17,-12,34,17,8,'gold',4) + lens + g('scale(-1 1)', lens)
             + at(29,1,.78,p('M-12 -3C-25 -1 -22 -15 -14 -12C-10 -21 1 -15 -5 -7L11 3C23 0 24 14 14 12C10 20 0 15 6 7Z','#f2ffed',2,'#116498'))
             + star(-31,-7,11) + l('M-49 36L-52 44M-39 37V48M-29 35L-26 43','#14d8fa',4))


def hook():
    half = (p('M-3 43L-31 67Q-37 88 -18 100L-11 89L-7 117Q-40 116 -50 79Q-56 64 -46 55L-13 29Z','steel',4.5)
            + p('M-47 72Q-37 107 -11 111L-10 115Q-42 111 -47 72','#48446d')
            + l('M-44 65Q-43 59 -37 56L-20 42',WHITE,4.5)
            + bolt(-39,67,1.2) + l('M-38 84L-34 91','#bde7f3',3))
    return g('translate(64 0)',e(0,21,16,16,'gold',4.5)+ e(0,21,7,7,'navy',3)+ half + g('scale(-1 1)',half)
             + p('M-17 24H17L23 42L12 56H-12L-23 42Z','gold',4.5) + bolt(0,40,1.6) + l('M-13 30H-6',WHITE,3))


def oil():
    return (wire('M48 61L44 44Q42 35 23 39Q3 41 11 66L21 81H33','brass',8,3)
            + p('M74 64Q96 54 106 23L116 26Q109 75 84 90Z','gold',4.5)
            + g('rotate(17 110 24)',r(100,19,21,11,4,'steel',3.5))
            + r(43,35,24,22,4,'navy',4) + r(36,27,38,12,4,'steel',4)
            + p('M20 103L23 72Q24 54 48 51H62Q85 54 88 72L91 103Z','red',5)
            + r(16,98,79,14,6,'brass',4.5) + l('M32 75Q32 64 45 61M24 103H49','#ffefab',4)
            + p('M57 62C51 73 43 78 43 85C43 101 71 100 70 84C70 78 61 71 57 62Z','navyR',3.5)
            + l('M49 85L52 80',WHITE,3.5) + p('M113 54C113 54 102 69 102 75C102 88 124 87 123 75Q123 69 113 54Z','navyR',3.5) + e(109,74,2,3,WHITE))


def shield(blast):
    body = (p('M64 6Q89 21 115 22L111 68Q103 105 64 122Q23 105 17 68L13 22Q40 21 64 6Z','steel' if blast else 'gold',5)
            + p('M64 19Q82 30 102 32L99 66Q94 92 64 108Q34 92 29 66L26 32Q46 30 64 19Z','red' if blast else 'teal',3.7)
            + p('M64 22V104Q36 89 31 65L28 34Q49 30 64 22','#ffffb8',a=.24)
            + l('M20 37V28L35 25M44 23L57 17',WHITE,3) + bolt(64,114,.65))
    if blast:
        body += (p('M65 28L72 49L90 40L84 59L96 67L77 71L78 87L64 77L50 90L51 72L33 67L45 57L38 39L57 48Z','lime',3.6)
                 + star(64,60,17) + bolt(22,32,.73)+bolt(106,32,.73))
    else:
        body += (p('M34 58L46 46L59 60L83 35L96 48L59 87Z','cream',4) + l('M41 58L46 53L57 64M68 59L84 43',WHITE,3.5))
    return body


def snail():
    flask = (p('M48 9H80L76 31H52Z','leather',4.5) + l('M55 14H66','#ffea9d',3)
             + p('M48 28H80V40C131 62 112 120 64 120C16 120 -3 62 48 40Z','glass',5)
             + r(40,22,48,13,6,'gold',4.5) + l('M47 27H60',WHITE,3)
             + p('M27 68Q48 56 67 65T102 60C122 126 6 131 27 68Z','purpleR',2.5,'#683185')
             + e(53,81,13,13,'lime',3) + l('M57 86Q47 91 46 81Q47 74 54 75Q60 76 56 81',INK,2.6)
             + wire('M43 96H69Q82 96 79 80','#ffec7f',7,2.5) + e(79,79,8,7,'lime',2)
             + l('M75 72L73 66M82 73L85 67',INK,3) + e(37,78,2.5,3,WHITE)
             + l('M28 61Q32 54 44 49',WHITE,4.5) + e(61,53,4,4,WHITE))
    return g('rotate(-13 64 64)',flask) + e(98,37,7,7,'purple',3)+e(86,20,4,4,'purple',2)


def detector():
    return (g('rotate(-11 51 98)',e(51,100,43,18,'navy',5) + e(51,96,42,16,'steel',4) + e(51,97,28,8,'navy',4))
            + wire('M49 96L95 24','steel',11) + l('M49 89L88 27',WHITE,3)
            + wire('M86 29L107 39L119 19','navy',9,3) + bolt(49,94,1.6)
            + g('rotate(16 68 39)',r(39,17,59,43,8,'gold',4.5) + r(46,23,44,23,5,'navy',3)
                + l('M51 38L59 38L64 29L72 41L78 33H85','#87ff87',3.7)+e(79,53,3,3,INK)+e(88,53,3,3,INK)+l('M49 52H60',WHITE,3))
            + l('M25 40Q16 48 23 58M14 31Q-1 46 10 65','#1e6596',6) + l('M25 40Q16 48 23 58M14 31Q-1 46 10 65','#7bffff',3))


def revival():
    wing = (p('M-15 57C-34 60 -43 51 -57 39Q-62 62 -50 67Q-51 79 -42 81Q-44 95 -22 97Z','steel',4)
            + l('M-51 51Q-45 59 -36 61M-45 68L-35 71',WHITE,3) + l('M-50 67L-41 70M-42 81L-35 82',INK,3))
    return (g('translate(64 0)',wing + g('scale(-1 1)',wing))
            + e(64,24,32,12,'gold',4)+ e(64,22,20,5,'brass',2.5)+l('M41 21Q45 17 55 17',WHITE,3)
            + p('M64 115Q22 89 22 65C22 41 48 35 64 54C81 34 107 43 106 65Q106 89 64 115Z','redR',4.5)
            + p('M58 62H70V73H81V85H70V96H58V85H47V73H58Z',WHITE,2.6,'#aa2542') + l('M32 64Q34 53 45 53','#ffdfbd',5) + star(93,24,10))


def fog():
    return (p('M29 86C1 84 0 49 27 47C34 15 78 12 89 40C112 34 133 68 107 84Z','steel',5)
            + p('M11 66Q24 77 38 62C49 68 65 67 71 55Q88 66 110 56L115 71L105 82H20Z','#898bbb')
            + l('M36 47Q42 31 58 32M90 49Q100 46 106 54',WHITE,5)
            + wire('M13 75H75M89 75H116M28 93H53M68 93H101','glass',9,3.5)
            + l('M18 73H66M34 91H46',WHITE,3) + l('M53 108H85','#8e96c8',5))


def slip():
    return (p('M25 78Q54 70 94 78C123 77 110 89 118 94C129 103 104 108 91 106C83 119 40 119 32 107C1 110 2 94 17 90Q10 83 25 78Z','navy',5)
            + l('M21 98Q31 94 40 98M55 106Q77 111 89 99M96 95H103','#8cc6fb',3.5)
            + p('M65 10C63 32 33 42 33 65C33 103 94 103 94 65C94 47 70 33 65 10Z','navyR',5)
            + p('M40 72Q58 92 88 62Q89 85 68 89Q50 91 40 72','#6b48ab')
            + l('M45 60Q46 53 55 45',WHITE,6)+e(45,69,3,3,WHITE)
            + p('M21 43Q13 57 22 66Q35 70 33 58Q31 53 21 43Z M111 49Q97 60 101 66Q113 75 111 49Z','navy',3.5) + star(85,41,9,'glass',2))


def heavy():
    return (p('M7 86L21 45L49 29L83 32L110 53L121 93L101 112L34 116L14 105Z','rock',5)
            + p('M11 85L24 47L49 32L41 52Z M43 53L51 32L82 35L95 52Z','#e1f6ff')
            + p('M16 103L29 93L98 98L103 59L118 91L99 109L36 113Z','#574966')
            + l('M16 78L29 51L42 42',WHITE,4)+l('M102 73L97 65M28 85L31 79','#615675',4)
            + l('M18 16L23 30M64 8V19M108 18L102 32','#80434c',5)
            + p('M54 58H74V77H88L64 101L40 77H54Z','gold',3.5)+ l('M60 64V77',WHITE,3))


def spring():
    cap = (r(23,12,82,18,8,'red',4.5)+e(64,13,40,8,'coral',4)+l('M33 13Q40 10 58 10',WHITE,3))
    body = g('translate(0 128) scale(1 -1)',cap)
    for i in range(3):
        y = 36 + i*24
        body += wire(f'M35 {y-7}L93 {y+12}','navy',11,3.5)
    for i in range(3):
        y = 37 + i*24
        body += wire(f'M33 {y+14}Q26 {y+5} 40 {y+3}L87 {y-6}Q101 {y-10} 96 {y+1}','steel',12,3.5)
        body += l(f'M34 {y+8}L50 {y+4}M58 {y+2}L82 {y-3}',WHITE,3.5)
    return g('rotate(16 64 64) translate(64 64) scale(.91) translate(-64 -64)',body+cap)


def icons():
    drawings = [dynamite, clover, polish, strength, lambda: book(True), lambda: book(False),
                bomb, magnet, hourglass, glasses, hook, oil, lambda: shield(True), snail,
                detector, revival, fog, slip, heavy, spring, lambda: shield(False)]
    names = ('dynamite clover diamond-polish strength gold-book stone-book mining-bomb magnet '
             'hourglass xray-glasses double-hook oil blast-shield slowdown detector revival fog slip heavy spring guard')
    for name, draw in zip(names.split(), drawings, strict=True):
        art = draw()
        if name in {'clover', 'detector', 'dynamite', 'gold-book', 'stone-book', 'hourglass', 'magnet', 'oil', 'xray-glasses'}:
            art = g('translate(64 64) scale(.95) translate(-64 -64)', art)
        save(name, art)


# Interior: all scene props are drawn in local space, resting on y=0 unless hanging.
for key, colors in {
    'wall':'482239 793a38 623035 381d35', 'panel':'7c4140 9b5042 733336 53253b',
    'oak':'eda153 b45432 843733 522337', 'beam':'be6b3c 92452f 693237 452339',
    'post':'713235 b95c35 8a3c32 502239', 'rack':'5a2d36 793a36 512139 321e36',
    'oakTop':'bd5930 e78d45 f7a656 cf6834', 'rim':'ffe78a ffbd56 d46931 913934',
    'iron':'a09796 776374 51425d 34273d', 'bronze':'eeac58 b95d32 7b3735 492538',
    'fire':'fffddc fffd9b ffd23e ff7a21', 'canvas':'ffe2a1 e3a05d b7603e 753235',
    'pineBottle':'80b786 25948a 166572 233957', 'wine':'fe8a5f c94241 8d2442 562043',
    'rope':'ffc865 ca7b39 a44427 693038', 'bucket':'b2734d 8b4d3c 69373a 4c2538'
}.items():
    gradient(key, colors, 'x1="0%" y1="0%" x2="100%" y2="0%"' if key in ('post','bucket') else 'x1="0%" y1="0%" x2="0%" y2="100%"')
for key, colors in {
    'lanternGlow':'fffca5/.96 ffdb53/.68 ff921c/.30 ff6a19/.11 ff5514/0',
    'warmPool':'ffd57c/.82 ffb549/.43 f88224/.13 fb7420/0',
    'shade':'371125/.58 39132b/.36 301932/0',
    'dusk':'28132e/0 2c112b/0 39142d/.12 180d2c/.63'
}.items():
    gradient(key, colors, 'cx="50%" cy="50%" r="50%"', True)
gradient('cone', 'ffae33/.28 ffb541/.11 ffbb4e/0', 'x1="0%" y1="0%" x2="0%" y2="100%"')


def nail(x, y, rad=6):
    return e(x,y+3,rad+1,rad,'#ffb458',a=.42) + e(x,y,rad,rad,'iron',2.4) + e(x-1,y-2,rad*.45,rad*.29,'#eec28b')


def wood(length, h, color, seed, knots=1, edge=5):
    rng = random.Random(seed)
    core = (r(0,0,length,h,6,color,edge) + l(f'M6 6H{length-6}', '#ffce73', 4, .37)
            + l(f'M8 {h-6}H{length-9}', '#411c30', 5, .44))
    for i in range(max(3,round(length/110))):
        y = rng.randint(9, h-8)
        x = rng.randint(7, length-90)
        width = min(rng.randint(65,255),length-x-6)
        height = rng.choice([1,2,3,-3,-4])
        core += p(f'M{x} {y}q{width//4} {-height*2} {width} 0q{-width//4} {height} {-width} 0','#40182e' if i%3 else '#ffbe64',a=.27)
    for _ in range(knots):
        x, y = rng.randint(50,length-50), rng.randint(h//3, h*2//3)
        core += at(x,y,rng.choice([.75,1,1.24]),p('M-45 3Q-26 3 -10 -5Q-2 -10 10 -4Q17 0 43 -2Q22 2 9 4Q-14 11 -45 3','#481c2d',a=.46)
                   + e(0,0,7,2.6,'#f69e52',a=.41) + l('M-27 7Q-5 13 17 6','#ffce7d',2,.26))
    return core


def pickaxe():
    return (r(-13,-99,26,233,10,'post',5) + l('M-6 -74V103','#ffbf65',4,.72)
            + p('M-98 -46Q-77 -98 1 -98Q65 -98 100 -48Q55 -69 0 -67Q-60 -71 -98 -46Z','steel',6)
            + p('M-84 -57Q-11 -92 86 -57Q22 -72 -10 -70Q-68 -69 -84 -57','#535175')
            + l('M-74 -70Q-52 -85 -25 -86M26 -89Q48 -84 61 -76', WHITE,4)
            + r(-19,-102,38,45,6,'bronze',5) + nail(0,-80,7)
            + r(-16,61,32,69,6,'leather',4) + l('M-12 73L12 80M-12 88L12 95M-12 103L12 110M-12 118L12 125','#632637',4))


def hammer():
    return (r(-12,-85,24,208,8,'post',5) + r(-15,62,30,56,7,'rope',4)
            + l('M-10 68L10 76M-10 82L10 90M-10 96L10 104','#7e382c',4)
            + r(-70,-98,140,63,9,'iron',6) + r(-73,-102,27,71,6,'steel',5) + r(46,-102,27,71,6,'steel',5)
            + l('M-63 -94V-56M-36 -89H12M55 -94V-80','#ffefc0',5) + nail(0,-66,8))


def spade():
    return (r(-11,-100,22,200,7,'post',5)+l('M-4 -80V88','#ffbc70',4)
            + p('M-12 -40L-33 -75V-104H33V-75L12 -40Z','iron',5)+p('M-18 -84H18V-76L0 -54L-18 -76Z','#482537',4)
            + r(-37,-110,74,26,8,'oak',5)+ l('M-21 -103H19','#ffc05e',4)
            + p('M-53 32L-15 40V20H15V40L53 32L47 92Q44 115 0 137Q-44 115 -47 92Z','steel',6)
            + p('M0 128L0 49L46 41L40 90Q34 110 0 128','#685f81',a=.55)
            + l('M-43 45L-38 84Q-38 99 -14 114','#fff1c2',5) + r(-12,15,24,58,7,'iron',4) + nail(0,34))


def rope_coil():
    body = wire('M31 6Q75 62 37 132','rope',13,4) + l('M39 126L33 144M43 129V142M33 124L23 136','#d78a42',5)
    for x, y in [(-11,0),(0,3),(10,0),(4,-8)]:
        body += e(x,y,58,81,'none',21,INK) + e(x,y,58,81,'none',15,'rope') + e(x,y,54,78,'none',3,'#ffc264',.58)
    for x in [-53,63]:
        body += r(x-19,-20,38,37,6,'leather',4)+l(f'M{x-15} -8H{x+15}M{x-15} 4H{x+15}','#642831',3)
    return body + r(-19,-98,43,36,6,'bronze',4)+nail(2,-80)


def flask(color, shape_type):
    shape_data = ['M-15 -106H15V-85Q37 -75 37 -59V-12Q37 0 25 0H-25Q-37 0 -37 -12V-59Q-37 -75 -15 -85Z',
                  'M-15 -106H15V-78C64 -57 44 0 21 0H-21C-44 0 -64 -57 -15 -78Z',
                  'M-14 -105H14V-78L40 -16Q45 0 27 0H-27Q-45 0 -40 -16L-14 -78Z'][shape_type]
    return (r(-15,-124,30,28,5,'canvas',4)+p(shape_data,color,5) + r(-20,-110,40,16,5,'bronze',4)
            + l('M-12 -104H3M-8 -84V-79M-21 -53Q-16 -64 -10 -67','#fff3b7',5,.87)
            + e(-25,-42,3,4,'#fff5d6',a=.74) + p('M-16 -48L6 -55L18 -31L-6 -23Z','canvas',3)
            + e(1,-39,6,6,'wine'))


def books(row):
    body = ''
    for n,color in enumerate(row):
        h = [109,117,126,104,110,100][n%6]
        body += at(n*38,0,1,r(0,-h,38,h,6,color,5) + r(3,-h+16,32,12,2,'bronze',2)
                   + r(3,-26,32,12,2,'bronze',2)+l(f'M8 {-h+35}V-38','#ffcd83',3,.55)
                   + nail(21,-h//2,5), 12 if n==len(row)-1 else 0)
    return body


def keg():
    return (p('M-66 -157Q-88 -80 -66 -8Q0 10 66 -8Q88 -80 66 -157Z','bucket',6)
            + l('M-45 -145Q-60 -92 -43 -6M-14 -143Q-23 -80 -14 -3M19 -143Q24 -68 15 -3M49 -145Q62 -80 44 -6','#4b2332',5)
            + l('M-37 -141Q-52 -80 -38 -23M-9 -128V-53','#ffbe6f',3,.46)
            + e(0,-156,66,14,'oak',5) + e(0,-156,51,7,'#442233')
            + ''.join(at(0,y,1,p('M-73 -10Q0 9 73 -10V9Q0 26 -73 9Z','iron',4)+nail(-49,4,4)+nail(30,7,4)) for y in (-128,-36)))


def box():
    return (r(-106,-91,212,91,9,'rack',5) + at(-100,-78,1,wood(200,32,'beam',4,0,4))
            + at(-100,-43,1,wood(200,32,'oak',5,0,4)) + at(-86,-20,1,wood(175,24,'oak',9,0,4),-20)
            + ''.join(r(x,-92,25,93,4,'oak',4) + nail(x+12,-77)+nail(x+12,-15) for x in (-109,84)))


def crystal_cluster():
    shard = (p('M-24 -5L-23 -92L0 -127L24 -93L23 -7Z','teal',4.5)
             + p('M-19 -90L0 -122L-4 -81L-17 -28Z','#a6ffff') + p('M-4 -81L20 -93L12 -16L-4 -5Z','#1b6795')
             + l('M-16 -93L-7 -104','#eefffa',4))
    return at(-18,0,.89,shard,-21) + at(-6,0,1.1,shard,6) + at(23,0,.7,shard,29) + star(10,-108,11)


def lamp():
    chain = ''.join(r(-9,y,18,33,9,'none',9,INK) + r(-9,y,18,33,9,'none',4,'#ad6341') for y in range(-227,-94,24))
    return (chain + e(0,8,340,340,'lanternGlow',a=.77) + e(0,25,163,219,'lanternGlow')
            + e(0,-90,18,22,'none',10,INK)+e(0,-90,18,22,'none',5,'bronze')
            + p('M-52 -48L-48 61Q0 84 48 61L52 -48Z','fire',7)
            + p('M-37 -44H37V49Q8 69 -37 52Z','#fffdac')
            + p('M0 57Q-44 55 -18 4L-13 17Q1 15 1 -28Q42 37 0 57Z','#fffeec')
            + p('M-80 -33L-71 -49L-33 -68L-29 -81H29L33 -68L71 -49L80 -33Z','iron',6)
            + p('M-66 -45L-30 -64H-11L-29 -46Z','#ffb858',a=.8)
            + r(-80,-39,160,13,6,'bronze',5) + r(-38,-78,76,15,6,'bronze',4)
            + l('M-44 -23L-39 54M44 -23L39 54','#a94a25',8) + l('M-35 -19L-32 24','#fffeee',6)
            + p('M-56 55Q0 66 56 55L66 76Q0 95 -66 76Z','bronze',6) + l('M-46 63L-11 67','#ffcf59',4)
            + e(0,10,141,142,'lanternGlow',a=.47))


def shelving(right):
    # The frame is mirrored; the stock changes on each side.
    s = r(-55,80,562,736,12,'rack',8)
    for i in range(6):
        s += at(63+i*87,109,1,wood(689,87,'rack',i,1,3),90)
    for y in [331,543,756]:
        s += e(233,y-12,342,60,'shade') + p(f'M-20 {y}H504L472 {y+84}H-31Z','#27142c',a=.56)
    if right:
        s += (at(56,332,1.08,keg()) + at(208,332,1,keg()) + at(346,333,.81,crystal_cluster()) + at(344,329,.82,box()))
        s += at(100,545,1.19,crystal_cluster()) + at(89,544,.85,box())
        for x, y, angle in [(238,520,8),(311,502,-9),(385,516,16)]:
            s += at(x,y,.84,flask('wine',1),angle)
        s += at(308,543,.98,box())
        s += at(20,757,1.24,books(['iron','pineBottle','wine','bronze'])) + at(306,757,1.1,keg())
        s += at(400,757,.75,flask('pineBottle',2))
    else:
        s += at(17,333,1.02,books(['wine','iron','bronze','pineBottle','wine']))
        s += at(275,331,1.05,flask('pineBottle',0)) + at(359,331,.86,flask('wine',1))
        s += at(68,542,1.12,flask('wine',2))+at(149,544,.94,flask('pineBottle',0))
        s += at(217,544,1.27,flask('pineBottle',1))+at(302,544,.92,flask('wine',0)) + at(376,544,.8,flask('bronze',2))
        s += at(61,760,1.1,keg()) + at(213,758,.96,keg()) + at(348,756,.85,keg())
    for i,y in enumerate([331,543,756]):
        s += (p(f'M-50 {y-2}H489L470 {y+16}H-45Z','rim',4)
              + at(-45,y+11,1,wood(533,39,'oak',10+i,1)) + nail(37,y+31) + nail(412,y+31))
    s += at(536,78,1,wood(769,91,'post',11,2,7),90) + l('M455 125V743','#df7541',5,.53)
    for y in (365,590,722):
        s += r(437,y,106,46,5,'iron',6) + nail(455,y+22,8)+nail(520,y+22,8)
    return g('translate(1920 0) scale(-1 1)' if right else 'translate(0 0)',s)


def counter():
    parts = [r(-11,886,1941,217,0,'rack')]
    for i in range(15):
        parts.append(at(129*i+121,950,1,wood(220,129,'beam',i,1),90))
    parts.append(p('M-35 985Q969 1034 1954 985V1038Q963 1112 -35 1038Z','#30172b',a=.58))
    for x in [22,484,1344,1806]:
        parts += [r(x,970,90,170,11,'iron',6), nail(x+45,1042,12)]
    parts += [p('M-28 799H1948V989Q983 1051 -28 989Z','oak',8),
              l('M-12 980Q962 1045 1932 980','#6a2d34',7),
              p('M-28 795H1948V938Q982 1001 -28 938Z','oakTop',7)]
    for i,y in enumerate([813,860,913,943]):
        parts += [l(f'M-27 {y}Q975 {y+17*i} 1946 {y}','#8b3c2f',5), l(f'M-28 {y+5}Q972 {y+17*i+5} 1946 {y+5}','#ffe68c',4,.77)]
    rng = random.Random(218)
    for i in range(64):
        x = rng.randint(-69,1875)
        y = rng.randint(805,932)
        seg = rng.randint(50,296)
        parts += [at(x,y+rng.randint(1,11),1,p(f'M0 0q{seg//3} -6 {seg} 0q{-seg//2} 5 {-seg} 0','#763334' if i%3 else '#ffda79',a=.33))]
    for x in [493,1408]:
        parts.append(e(x,861,446,159,'warmPool',a=.9))
    parts += [e(92,889,298,60,'shade'), at(62,866,1.3,keg()), at(194,861,.78,flask('pineBottle',1))]
    for x,y,angle in [(276,875,-16),(219,893,8),(317,891,21),(265,901,0)]:
        parts.append(at(x,y,1.03,nugget(),angle))
    parts.append(star(253,857,14))
    parts += [e(1776,888,302,55,'shade'), at(1844,856,1.39,crystal_cluster()), at(1832,888,1.24,box())]
    for x,y in [(1625,881),(1682,886),(1652,854)]:
        parts += [at(x,y,1.02,gem(),-6)]
    parts += [l('M708 977Q974 985 1210 977','#ffdf7d',4,.66)]
    return ''.join(parts)


def interior():
    scene = [r(0,0,1920,1080,0,'wall')]
    for i in range(9):
        scene.append(at(380,44+i*92,1,wood(1160,92,'panel' if i%4==1 else 'wall',i+21,3)))
    scene += [e(948,518,822,498,'shade'), e(960,0,604,345,'warmPool',a=.69), shelving(False), shelving(True)]
    # Recessed tool rail, cast shadows, pegs and separate metal fixtures.
    scene += [r(545,372,830,96,10,INK,a=.52), at(545,357,1,wood(830,85,'beam',18,2,6))]
    for x,tool,scale,angle,dy in [(625,spade(),1.04,7,108),(786,hammer(),.97,-9,100),
                                  (959,rope_coil(),1.08,3,95),(1120,pickaxe(),.94,9,96),(1295,spade(),1.08,-8,96)]:
        scene += [e(x+17,516,142,187,'shade'), r(x-23,372,46,48,8,'iron',5), nail(x,388,8),
                  at(x,390+dy,scale,tool,angle), r(x-29,408,58,16,7,'bronze',4)]
    scene += [at(537,704,1,wood(857,44,'beam',2,1,6)),r(523,749,886,48,0,'#321831',a=.7)]
    # Heavy roof trusses and a hanging insignia, with no lettering.
    scene += [r(-24,-64,1962,191,12,'rack',6),at(-34,8,1,wood(1986,106,'beam',9,5,8))]
    for tr in ['translate(0 0)', 'translate(1920 0) scale(-1 1)']:
        scene += [g(tr,at(-108,-34,1,wood(609,116,'beam',7,2,7),16) + at(445,210,1,wood(535,86,'oak',26,2,7),-23)
                    + p('M404 75L560 104L527 167L540 227L460 268L423 191Z','iron',6)
                    + nail(446,113,11) + nail(516,130,10) + nail(481,218,10))]
    scene += [e(960,185,268,194,'shade'), e(960,139,153,150,'bronze',8),e(960,139,131,129,'rack',6)]
    for i in range(12):
        a = i*math.pi/6
        scene += [nail(round(960+142*math.sin(a)),round(139+140*math.cos(a)),6)]
    scene += [at(960,145,.99,pickaxe(),-45), at(960,145,.99,pickaxe(),45), at(960,145,1.32,nugget()), star(941,120,15)]
    for x in [478,1442]:
        scene += [e(x,442,556,605,'warmPool',a=.61),at(x,216,1,p('M-53 0L-380 652H380L53 0Z','cone'))]
    scene += [counter(), e(960,515,1183,916,'dusk')]
    rng = random.Random(71)
    for x in (478,1442):
        scene.append(at(x,222,1.06,lamp()))
        for _ in range(26):
            scene.append(e(x+rng.randint(-248,248),rng.randint(198,706),rng.choice([2,3,4]),3,'#ffde83',a=rng.choice([.29,.47,.7])))
    save('shop','\n'.join(scene),True)


if __name__ == '__main__':
    icons()
    interior()
