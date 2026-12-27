"""Procedural foley, mechanical beds, UI and award cues. All layers synthesized at source."""
from studio import *

class Effect(Mix):
    def __init__(self,name,category,event,description,duration,seed=0):
        super().__init__(duration,name.endswith('-loop'))
        self.data=dict(id=name,category=category,event=event,description=description)
        self.rng=np.random.default_rng(sum((i+1)*ord(c) for i,c in enumerate(name))+seed)
        self.duration=duration
    def hiss(self,at,dur,lo,hi,vol,pan=0,attack=.003,tau=.33):
        t=clock(dur)
        y=noise(t,lo,hi,self.rng)*exp(-t/(dur*tau))*fade(t,attack,dur*.22)
        self.add(at,y,vol,pan)
    def slide(self,at,dur,f0,f1,vol,pan=0,shape=.3,attack=.002,sustain=.4,grit=0):
        t=clock(dur);y=sweep(t,f0,f1,shape*dur)
        if grit: y+=grit*sweep(t,2.03*f0,2*f1,shape*dur)+.44*grit*sweep(t,3*f0,2.99*f1,shape*dur)
        self.add(at,y*exp(-t/(dur*sustain))*fade(t,attack,dur*.28),vol,pan)
    def strike(self,at,f,dur,vol,pan=0,material='metal'):
        # Distinct resonant modes; a short contact impulse excites each object.
        ratios,amps={
            'metal':((1,1.49,2.24,3.61,5.13),(.84,.65,.43,.28,.2)),
            'coin':((1,1.83,2.76,3.88,5.06),(.73,.51,.28,.13,.084)),
            'glass':((1,1.006,2.51,4.47,6.26),(.74,.37,.29,.17,.12)),
            'wood':((1,1.57,2.93,4.24),(.87,.5,.32,.28)),
            'stone':((1,1.24,1.71,2.03,3.85,5.16),(.78,.66,.42,.32,.22,.2))}[material]
        t=clock(dur); y=np.zeros_like(t)
        for i,(r,a) in enumerate(zip(ratios,amps)):
            if f*r<19200:y+=a*sin(TAU*f*r*t)*exp(-t*(3.3+i*.87)/dur)
        self.add(at,y*fade(t,.00063,.008),vol,pan)
        self.hiss(at,min(.043,dur*.38),max(180,f*.67),min(15000,f*7.8),vol*.45,pan,.00025,.18)
    def notes(self,inst,seq,step,vol=.5,length=.23,at=0,pan=.15):
        for i,key in enumerate(seq):
            if key is not None: self.add(at+i*step,voice(inst,midi(key),length),vol,pan*(-1)**i)
    def scatter(self,at,span,count,low,high,dur,vol,kind):
        for _ in range(count):
            u=self.rng.uniform(); p=self.rng.uniform(-.76,.76)
            self.strike(at+u*span,self.rng.uniform(low,high),dur*self.rng.uniform(.48,1),vol*(1-.75*u),p,kind)
    def bed(self,low,high,gain,cycles=3):
        t=clock(self.duration)
        for i in (-1,1):
            lfo=TAU*t/self.duration
            y=noise(t,low,high,self.rng)*(.66+.24*sin(lfo*cycles+i)+.1*sin(lfo*(cycles+2)+i))
            self.add(0,y,gain,i*.73)
    def save(self,wet=.092,rms=-17.8,peak=-3.4):
        if wet:self.room(wet,.51)
        return dict(**self.data,**export(OUT/'sfx'/(self.data['id']+'.wav'),self.master(rms,peak),self.loop))

def interface():
    c=Effect('ui-hover','ui','ui.hover','Lướt qua nút',.109)
    c.strike(.001,742,.085,.26,-.09,'wood'); c.slide(.004,.063,540,869,.28,.06)
    yield c.save(0,-24,-9)
    c=Effect('ui-select','ui','ui.confirm','Nhấn nút / xác nhận',.233)
    c.strike(0,517,.11,.55,.1,'wood'); c.slide(.007,.177,462,751,.66,-.06,.16,grit=.24)
    yield c.save(.055,-20,-6)
    c=Effect('ui-back','ui','ui.back','Trở về / đóng bảng',.253)
    c.slide(0,.115,795,462,.55,.1,grit=.18); c.strike(.077,394,.137,.52,-.12,'wood')
    yield c.save(.064,-20,-6)
    c=Effect('ui-open','ui','ui.open','Mở bảng thông tin',.43)
    c.hiss(0,.26,680,4290,.37,-.25,.085,.66);c.notes('marimba',[64,71,76],.05,.55,.17,.044)
    yield c.save(.085,-19,-5)
    c=Effect('ui-tab','ui','ui.tab','Chuyển thẻ cửa hàng',.168)
    c.hiss(0,.124,1160,6870,.26,.3,.027,.42);c.strike(.032,938,.078,.28,-.13)
    yield c.save(.045,-22,-7)
    for name,seq,desc in [('pause',[74,67],'Tạm dừng'),('resume',[67,74,79],'Tiếp tục')]:
        c=Effect('ui-'+name,'ui','ui.'+name,desc,.58)
        c.notes('ep',seq,.106,.48,.21); c.notes('pizz',[n-12 for n in seq],.106,.36,.17)
        yield c.save(.14,-18.5,-5)
    for i,f in enumerate((1355,1518,1711),1):
        c=Effect(f'coin-0{i}','economy','economy.coin','Thu xu, biến thể '+str(i),.395)
        c.strike(0,f*.74,.109,.51,-.21,'coin'); c.strike(.046+.009*i,f,.29,.46,.19,'coin')
        c.strike(.073+.011*i,f*1.49,.149,.22,.33,'glass')
        yield c.save(.09,-20.8,-5.7)
    c=Effect('coin-shower','economy','economy.payout','Rải thưởng nhiều xu',1.06)
    c.scatter(.019,.751,23,1090,2320,.28,.255,'coin');c.hiss(0,.51,660,4500,.098,.23,.082)
    yield c.save(.116,-19.6,-4.5)
    c=Effect('purchase','economy','shop.buy','Mua thành công, máy tính tiền bật mở',.856)
    c.strike(0,298,.127,.47,-.2,'wood');c.strike(.05,458,.161,.34,.23)
    c.scatter(.07,.154,5,960,2180,.15,.21,'coin');c.strike(.169,1174.66,.634,.5,.12,'glass')
    c.notes('marimba',[69,74],.091,.49,.265,.078)
    yield c.save(.126,-18.5)
    c=Effect('insufficient-funds','economy','shop.insufficient','Không đủ tiền',.54)
    for i,f in enumerate((226,171)):
        c.slide(i*.157,.267,f*1.13,f,.55,.16*(-1)**i,grit=.52,sustain=.87)
        c.strike(i*.157,2*f,.123,.28,0,'wood')
    yield c.save(.051,-18,-4.5)
    c=Effect('upgrade','economy','shop.upgrade','Nâng cấp trang bị',1.14)
    c.notes('banjo',[55,62,67,71,74,79],.074,.41,.256); c.notes('bell',[74,79],.15,.44,.399,.29)
    c.hiss(0,.49,4700,10500,.082,.34,.27,.72)
    yield c.save(.192)

def machinery():
    for i in (1,2):
        k=.92 if i==1 else 1.085
        c=Effect(f'claw-launch-0{i}','claw','claw.launch','Thả càng, nhả chốt và tuôn cáp',.643)
        c.strike(0,372*k,.152,.62,-.16); c.strike(.026,686*k,.191,.39,.18)
        c.hiss(.021,.481,470,4300,.28,.17,.042,.42); c.slide(.037,.44,812*k,119,.47,-.12,.314,grit=.24)
        for j in range(7): c.strike(.05+.017*j+.003*j*j,538*k-27*j,.048,.21-.015*j,.225,'wood')
        yield c.save(.104)
        c=Effect(f'claw-close-0{i}','claw','claw.close','Càng kẹp trúng vật',.319)
        c.hiss(0,.069,970,7400,.32,.15,.02); c.strike(.027,412*k,.256,.52,-.18)
        c.strike(.039,631*k,.189,.54,.2);c.slide(.032,.157,206,85,.68,grit=.28)
        yield c.save(.08)
    c=Effect('claw-miss','claw','claw.miss','Khép càng hụt, dây bật ngược',.708)
    c.strike(0,684,.17,.42,-.2); c.strike(.035,541,.117,.43,.23)
    t=clock(.558); y=sin(2*np.pi*(239*t+68*t*exp(-t/.24))+2.2*sin(87*t)*exp(-t/.24))
    c.add(.057,y*exp(-t/.158)*fade(t,.003,.088),.57,-.18)
    c.hiss(.117,.356,480,3440,.125,.25,.07)
    yield c.save(.106,-19)
    c=Effect('claw-release','claw','claw.release','Nhả vật vào xe',.41)
    c.strike(0,513,.174,.46,-.28);c.strike(.075,354,.207,.51,.26)
    c.slide(.106,.237,112,58,.56,.1);c.hiss(.02,.157,760,4210,.19,-.28)
    yield c.save()
    c=Effect('winch-brake','winch','winch.stop','Hãm bánh tời khi về đích',.466)
    c.slide(0,.26,445,62,.41,.15,.34,grit=.33);c.hiss(.003,.254,1010,4800,.22,-.18)
    c.strike(.175,274,.21,.57,.14);c.strike(.199,152,.134,.5,-.07,'stone')
    yield c.save()
    for heavy in (False,True):
        name='winch-heavy-loop' if heavy else 'winch-loop'
        c=Effect(name,'winch','winch.heavy' if heavy else 'winch.pull','Kéo vật nặng, tời chạy chậm' if heavy else 'Tời cuốn cáp thường',2.4)
        t=clock(c.duration); p=TAU*t/c.duration; teeth=16 if heavy else 30
        spin=(145 if heavy else 235)*p+1.47*sin(p*3)+.22*sin(teeth*p)
        y=(sin(spin)+.42*sin(2*spin)+.24*sin(5*spin)+.14*sin(9*spin))*(.66+.12*sin(teeth*p)+.15*sin(3*p))
        c.add(0,y,.242,.04); c.bed(240,2100,.096,4)
        for j in range(teeth):
            at=(j+.21)*c.duration/teeth+.006*math.sin(3*TAU*j/teeth)
            f=(339 if heavy else 547)*c.rng.uniform(.95,1.05)
            c.strike(at,f,.083,.19 if j%4 else .273,(-1)**j*.21)
            c.strike(at+.028,f*.66,.06,.163,-.21,'wood')
            if heavy and j%4==1:
                c.slide(at,.43,173,114,.245,.25,.6,.083,.65,.44);c.hiss(at,.416,119,680,.14,-.25,.056,.61)
        yield c.save(.07,-23,-6)
    c=Effect('tension-loop','winch','winch.tension','Dây căng kẽo kẹt, trộn thêm lúc quá tải',2.8)
    c.bed(165,980,.055,5)
    for i in range(6):
        dur=c.rng.uniform(.2,.54); t=clock(dur); f=c.rng.uniform(198,367)
        stick=sin(TAU*(f*t+.13*f*t*t/dur)+.44*sin(151*t))
        grain=(.77+.23*sin(247*t+sin(53*t)*1.9))
        c.add(.116+.467*i,(stick+.39*stick**3)*grain*fade(t,dur*.4,dur*.43),.29,(-1)**i*.33)
        c.scatter(.17+.465*i,.16,6,350,570,.057,.115,'wood')
    yield c.save(.122,-23,-6)
    c=Effect('rope-snap','winch','winch.snap','Dây bật đứt',.537)
    c.slide(0,.13,313,1080,.33,0,.48,.057); c.hiss(.083,.198,450,8400,.43,-.12,.001)
    c.strike(.091,425,.23,.43,.14,'wood');c.slide(.096,.358,640,80,.52,.2,.16,grit=.23)
    yield c.save()

def objects():
    for i,f in enumerate((156,202,123),1):
        c=Effect(f'rock-hit-0{i}','object','rock.hit','Đập đá, biến thể '+str(i),.435)
        c.strike(0,f,.198,.65,-.1,'stone'); c.hiss(.002,.227,132,3100,.263,.1,.001)
        c.hiss(.012,.121,4100,7900,.137,-.23);c.scatter(.035,.233,5+i,275,f*5,.128,.182,'stone')
        yield c.save(.115)
    c=Effect('rock-break','object','rock.break','Đá tảng vỡ vụn',.972)
    c.strike(.001,97,.376,.72,.04,'stone');c.hiss(.001,.832,85,1090,.44,-.17,.002)
    c.scatter(.008,.628,27,210,860,.231,.255,'stone'); c.hiss(.023,.606,1170,6900,.18,.19)
    yield c.save(.15)
    for size,f in (('small',880),('large',587.33)):
        large=size=='large'
        c=Effect('gold-'+size,'object','gold.'+size,'Thu vàng lớn' if large else 'Thu vàng nhỏ',1.056 if large else .695)
        c.strike(.001,f*.5,.178,.5,.13,'metal'); c.strike(.055,f,.51,.42,-.16,'coin')
        c.strike(.097,1.5*f,.51,.33,.22,'glass'); c.notes('vibes',[62,69,74] if large else [69,76],.097,.54,.275,.024)
        if large:
            c.slide(0,.276,158,73,.65); c.scatter(.112,.294,7,1220,2110,.32,.13,'coin')
        yield c.save(.134,-18.5)
    c=Effect('diamond','object','diamond.collect','Thu kim cương, tia pha lê lấp lánh',1.176)
    c.notes('celesta',[76,83,88,90,95],.064,.396,.436);c.notes('vibes',[71,83],.264,.38,.52)
    for i,f in enumerate((1318.5,1975.53,2637,3951)): c.strike(.056+.077*i,f,.623,.184,.44*(-1)**i,'glass')
    yield c.save(.176,-20,-4.6)
    c=Effect('bag-open','object','bag.open','Mở túi bí ẩn',.974)
    for i in range(6):c.hiss(.041*i,.13,420+241*i,4100,.29,(-1)**i*.38,.019)
    c.slide(.256,.208,130,590,.48,0,.14,grit=.31);c.notes('marimba',[69,76,78,85],.065,.396,.24,.265)
    c.scatter(.315,.317,9,1450,2760,.26,.123,'coin')
    yield c.save(.148)
    c=Effect('ice-break','object','ice.break','Phá băng, mảnh vụn rơi',1.056)
    c.hiss(.004,.393,1700,10000,.34,-.08,.001);c.strike(0,391,.175,.52,.1,'stone')
    c.scatter(.008,.137,13,780,2880,.26,.226,'glass');c.scatter(.135,.614,28,1570,5360,.235,.166,'glass')
    yield c.save(.152,-19,-4.6)
    for i in (1,2):
        c=Effect(f'mouse-0{i}','object','mouse.squeak','Chuột kêu, biến thể '+str(i),.389 if i==1 else .56)
        for j in range(i+1):
            d=.103+.014*j; t=clock(d); f=(1570-160*i)+120*j
            phase=TAU*f*(t-.075*d*sin(TAU*t/d))+.46*sin(157*t)
            c.add(.014+j*.151,(sin(phase)+.19*sin(2*phase))*np.sin(np.pi*t/d)**1.5,.33,.2*(-1)**j)
            c.hiss(.027+j*.151,d,1460,3770,.094,-.15,.03)
        yield c.save(.07,-22,-8)
    c=Effect('bone-rattle','object','bone.collect','Xương khô va lách cách',.514)
    for i,f in enumerate((631,458,732,510,716,423)):
        c.strike(.035*i+.006*i*i,f,.109,.49-.045*i,.3*(-1)**i,'wood')
    yield c.save(.08,-19)
    c=Effect('chest-open','object','chest.open','Chốt rương bật, mở kho báu',1.52)
    c.strike(0,262,.241,.61,.11);c.strike(.068,171,.35,.38,-.15,'wood')
    c.slide(.117,.365,204,491,.24,-.26,.61,.092,.74,.35)
    c.scatter(.384,.454,21,1060,2320,.285,.194,'coin');c.notes('harp',[62,69,74,78,81,86],.076,.52,.42,.365)
    yield c.save(.185)
    c=Effect('power-up','object','item.activate','Dùng vật phẩm tăng lực',.796)
    c.slide(.007,.457,170,1020,.29,-.14,.93,.034,.78,.17);c.notes('pan',[52,59,64,71,76],.081,.36,.193)
    c.hiss(.116,.546,1710,5100,.109,.19,.124,.63)
    yield c.save(.137)
    c=Effect('magnet-loop','object','magnet.active','Nam châm đang hút vật',2)
    t=clock(2); p=math.pi*t
    for i in (-1,1):
        ph=p*(282+i)+2.5*sin(p*6+i*.54)
        c.add(0,(sin(ph)+.36*sin(2*ph)+.16*sin(ph*4))*(.66+.26*sin(p*12)),.28,.62*i)
    c.bed(465,1370,.035,6)
    yield c.save(.06,-24,-8)

def explosions():
    c=Effect('tnt-ignite','tnt','tnt.ignite','Quẹt lửa châm ngòi',.498)
    c.strike(.002,751,.053,.33,-.02); c.hiss(.013,.264,1960,9800,.47,.15,.043,.61)
    c.hiss(.096,.386,240,1580,.31,-.16,.058,.41); c.slide(.111,.282,268,93,.34)
    yield c.save(.07,-19)
    c=Effect('tnt-fuse-loop','tnt','tnt.fuse','Tiếng dây cháy chậm',2.32)
    c.bed(2220,12500,.18,6);c.bed(560,3560,.071,3)
    for _ in range(105):
        at=c.rng.uniform(0,c.duration);p=c.rng.uniform(-.72,.72)
        c.hiss(at,c.rng.uniform(.01,.044),1540,8100,c.rng.uniform(.16,.38),p,.00022,.17)
        c.slide(at,.029,c.rng.uniform(1400,3400),395,.174,p,.11)
    yield c.save(.05,-25,-6)
    for i in (1,2,3):
        chain=i==3
        c=Effect('tnt-chain' if chain else f'tnt-blast-0{i}','tnt','tnt.chain' if chain else 'tnt.explode','Nổ dây chuyền' if chain else 'TNT phát nổ, biến thể '+str(i),2.49 if chain else 1.528+.18*i)
        for j,at in enumerate((.001,.255,.639) if chain else (.001,)):
            pan=[0,-.45,.43][j]; f=[51,43,63][(i+j)%3]
            c.slide(at,1.171,211,f,.88,pan,.059,.001,.25,.33)
            c.hiss(at,.146,860,8410,.49,pan,.00055,.215)
            c.hiss(at+.004,.577,132,2880,.57,pan,.002,.225)
            c.hiss(at+.019,1.36,34,199,.61,-pan,.038,.247)
            c.hiss(at+.091,1.275,130,920,.246,.42,.041,.31)
            c.scatter(at+.09,.817,18,147,755,.167,.248,'stone')
            c.scatter(at+.151,.824,9,430,1230,.153,.133,'metal')
        c.room(.174,1.14)
        yield c.save(0,-16.2,-2.1)

def surroundings():
    c=Effect('cave-drip','environment','cave.drip','Giọt nước vọng trong hang',1.13)
    c.slide(.001,.146,593,1540,.4,-.37,.23);c.slide(.034,.135,417,983,.28,-.31,.27)
    c.hiss(.007,.183,970,6200,.103,-.37,.005,.24);c.slide(.368,.119,743,1780,.17,.42,.21)
    c.room(.294,1.57,.21);yield c.save(0,-27,-10)
    c=Effect('wind-loop','environment','weather.wind','Gió lùa sườn núi',6)
    c.bed(65,352,.21,1);c.bed(347,1110,.074,2);c.bed(1230,4400,.026,3)
    t=clock(c.duration);p=TAU*t/c.duration
    c.add(0,sin(p*1590+19*sin(p*2))*(.5+.5*sin(p*2+.46))**3,.082,.48)
    yield c.save(0,-29,-10)
    c=Effect('bubbles-loop','environment','ocean.bubbles','Bọt khí dưới nước',4.6)
    c.bed(73,598,.1,3)
    for _ in range(41):
        at=c.rng.uniform(0,c.duration);f=c.rng.uniform(245,959)
        c.slide(at,c.rng.uniform(.063,.185),f,f*1.74,c.rng.uniform(.083,.4),c.rng.uniform(-.76,.76),.43,.004,.27)
    yield c.save(.173,-26,-9)
    c=Effect('lava-loop','environment','volcano.lava','Nham thạch sôi ùng ục',4.25)
    c.bed(34,184,.23,2);c.bed(375,1560,.055,7)
    for _ in range(26):
        at=c.rng.uniform(0,c.duration); p=c.rng.uniform(-.63,.63)
        c.slide(at,.21,c.rng.uniform(81,176),c.rng.uniform(200,400),.35,p,.22,.015,.37,.26)
        c.hiss(at+.016,.182,76,760,.23,p)
    yield c.save(.116,-25,-8)
    c=Effect('jungle-birds','environment','jungle.birds','Chim gọi nhau trên tán lá',1.876)
    for i,f in enumerate((2024,2367,1821,2600,2280)):
        c.slide([.005,.137,.274,.88,1.041][i],.197,f*.72,f,.295,-.52 if i<3 else .58,.29,.025,.73,.145)
    c.room(.286,1.22,.198); yield c.save(0,-27,-11)
    c=Effect('snow-crunch','environment','ice.crunch','Tuyết lạo xạo',.667)
    c.hiss(.006,.573,186,980,.32,.03,.042);c.hiss(.051,.456,3400,9200,.14,-.3,.035)
    c.scatter(.032,.347,28,730,1530,.064,.136,'stone')
    yield c.save(.066,-22,-7)

def outcomes():
    for i in (1,2,3):
        c=Effect(f'star-{i}','result',f'result.star{i}','Hiện sao thứ '+str(i),.738+.14*i)
        n=[74,78,81][i-1];c.notes('celesta',[n-12,n-5,n],.053,.47,.386)
        c.strike(.111,hz(n+12),.56+.081*i,.37,.22,'glass')
        if i==3: c.scatter(.159,.43,10,1590,2920,.314,.141,'coin')
        yield c.save(.17,-19.5,-4.2)
    for tier,n in [('2',67),('3',71),('max',74)]:
        c=Effect('combo-'+tier,'reward','combo.'+tier,'Chuỗi liên tiếp '+('tối đa' if tier=='max' else 'x'+tier),.976 if tier=='max' else .654)
        seq=[n-7,n,n+4] if tier=='2' else [n-7,n-5,n,n+4] if tier=='3' else [n-12,n-7,n-5,n,n+4,n+7]
        c.notes('pan',seq,.056,.49,.224); c.notes('pizz',[v-12 for v in seq],.056,.37,.224)
        if tier=='max':c.strike(.302,hz(n+7),.586,.35,.31,'glass')
        yield c.save(.149,-18.5)
    c=Effect('warning-10s','timer','timer.tenSeconds','Phát một lần khi còn 10 giây',1.134)
    for at in (.003,.145,.404,.546):
        c.strike(at,833,.428,.318,-.21); c.strike(at+.016,1121,.346,.255,.21)
        c.add(at,drum('rim'),.24)
    yield c.save(.08,-19,-5)
    for i,f in enumerate((827,1174),1):
        c=Effect(f'timer-tick-0{i}','timer','timer.tick','Đếm ngược, tích tắc xen kẽ '+str(i),.192)
        c.strike(.002,f,.083,.47,.16*(-1)**i,'wood');c.strike(.016,f*1.66,.123,.21,-.18)
        yield c.save(.049,-21,-6)
    c=Effect('time-up','timer','timer.end','Hết giờ',1.026)
    c.add(0,drum('tom'),.56);c.notes('horn',[61,56],.271,.52,.389);c.notes('reed',[49,44],.271,.33,.369)
    yield c.save(.15)
    c=Effect('round-start','result','round.start','Bắt đầu lượt đào',1.061)
    c.notes('banjo',[57,62,66,69],.088,.61,.41); c.notes('horn',[62,69],.236,.436,.383,.059)
    c.add(.266,drum('crash'),.16,-.18); c.add(.26,drum('kick'),.41)
    yield c.save(.165)
    c=Effect('level-clear','result','round.clear','Hoàn thành mục tiêu',2.26)
    c.notes('vibes',[67,71,74,76,None,79],.155,.532,.378)
    c.notes('nylon',[55,59,62,64,None,67],.155,.53,.486)
    for i,n in enumerate((55,62,67,71,74)): c.add(.783+.028*i,voice('harp',n,.924),.37,-.42+.18*i)
    c.add(.773,drum('crash'),.215,.17)
    yield c.save(.175,-17.5)
    c=Effect('round-fail','result','round.fail','Không đạt mục tiêu / thua lượt',2.17)
    c.notes('reed',[64,62,60,55],.297,.52,.241); c.notes('pizz',[45,41,40,36],.297,.62,.351)
    c.notes('horn',[52,48],.316,.38,.625,.576); c.add(.886,drum('brush'),.52,.31)
    c.slide(.927,.863,109,80,.268,-.14,.52,.021,.54,.23)
    yield c.save(.147,-18)
    c=Effect('victory','result','game.victory','Thắng chung cuộc',3.268)
    for i,n in enumerate((62,66,69,74,None,71,69,76,78,None,81)):
        if n is None: continue
        at=i*.164
        c.add(at,voice('horn',n-12,.165 if i<10 else .82),.42,-.21)
        c.add(at,voice('celesta',n,.283 if i<10 else .875),.334,.22)
        c.add(at,voice('banjo',n-12,.27),.42,.33)
    for j,n in enumerate((50,55,57,50)):
        at=[0,.652,1.154,1.64][j];c.add(at,voice('bass',n-12,.52),.52)
        c.add(at,drum('thud'),.47);c.add(at+.327,drum('snare'),.29,-.17)
    c.add(1.64,drum('crash'),.293,.17);c.scatter(1.718,.748,16,1540,2900,.476,.126,'glass')
    yield c.save(.187,-17.4)

def render_sfx():
    for group in (interface,machinery,objects,explosions,surroundings,outcomes):
        yield from group()
