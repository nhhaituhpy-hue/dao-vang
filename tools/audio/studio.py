"""Common synthesis, mix and export for the V2 sound bank. Run build.py with python -I."""
import sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / '.zcode/asset-env'))
import math, re, subprocess, wave
from functools import lru_cache
import numpy as np
import imageio_ffmpeg

SR = 48000
FF = imageio_ffmpeg.get_ffmpeg_exe()
OUT = ROOT / 'public/assets/audio'
TAU = math.tau
sin, exp = np.sin, np.exp

def frames(seconds):
    return round(seconds * SR)

def clock(seconds):
    return np.arange(frames(seconds), dtype='f') / SR

def midi(name):
    if type(name) != str: return name
    return 12 * (int(name[-1])+1) + {'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}[name[0]] + name.count('#') - name.count('b')

def hz(n): return 440 * 2 ** ((midi(n)-69)/12)

def fade(t, a, r):
    return np.minimum(1,t/max(.00001,a))*np.clip((t[-1]-t)/max(.00001,r),0,1)

def noise(t, low, high, rng, slope=3):
    # Periodic band-limited noise, also suitable for an ambience bed.
    f = np.fft.rfftfreq(len(t), 1/SR).astype('f')
    band = 1/np.sqrt(1 + (f/high)**(2*slope) + (low/np.maximum(1,f))**(2*slope))
    band[0] = 0
    y = np.fft.irfft(np.fft.rfft(rng.standard_normal(len(t),dtype='f'))*band, n=len(t))
    return (y / max(.0001, y.std())).astype('f')

def sweep(t, start, end, k):
    return sin(TAU*(end*t+(start-end)*k*(1-exp(-t/k))))

class Mix:
    def __init__(self, duration, loop=False):
        self.y = np.zeros((2,frames(duration)),dtype='f')
        self.loop = loop
    def add(self, at, y, vol=1, pan=0):
        start=frames(at)
        l=vol*math.sqrt(1-pan); r=vol*math.sqrt(1+pan)
        n=self.y.shape[1]
        while len(y):
            if self.loop: start %= n
            elif start < 0: y=y[-start:]; start=0
            if start >= n: return
            size=min(len(y),n-start)
            self.y[0,start:start+size] += l*y[:size]
            self.y[1,start:start+size] += r*y[:size]
            start+=size; y=y[size:]
    def room(self, wet=.16, scale=1, delay=0):
        # A diffuse stereo tail. All delay lines wrap on loops, including on bar 1.
        def shift(x, dt):
            i=frames(dt)
            z=np.roll(x,i,axis=1)
            if not self.loop: z[:,:i]=0
            return z
        source = self.y.copy()
        if delay:
            for i,g in enumerate((.19,.085,.04),1):
                source += shift(self.y[::-1] if i%2 else self.y,delay*i)*g
        self.y=source.copy()
        tail=np.zeros_like(source)
        for i,(dt,g) in enumerate(((.0207,.54),(.0371,.44),(.053,.34),(.0743,.28),(.109,.21),(.154,.16))):
            wavelet=shift(source[::-1] if i%2 else source,dt*scale)
            wavelet[1]=shift(wavelet[1:],.0063*scale)[0]
            tail+=wavelet*g
        for i,dt in enumerate((.0083,.0137,.0273,.0521,.0963,.1697,.3019,.5051)):
            tail += shift(tail[::-1],dt*scale)*(.70-.051*i)*(-1 if i%3==0 else 1)
        self.y+=wet*tail
    def master(self, rms_db, peak_db):
        x=self.y
        x-=x.mean(axis=1, keepdims=True)
        if not self.loop:
            n=min(frames(.012),x.shape[1]//5)
            x[:,-n:]*=np.linspace(1,0,n)
            x[:,:24]*=np.linspace(0,1,24)
        target=10**(rms_db/20); limit=10**(peak_db/20)
        x*=min(target/max(1e-8,float(np.mean(x*x)**.5)),limit*1.65/float(abs(x).max()))
        # Soft knee on isolated percussion spikes; no trimming or post-roll padding.
        knee=limit*.63
        excess=np.maximum(abs(x)-knee,0)
        x-=np.sign(x)*(excess-(limit-knee)*np.tanh(excess/(limit-knee)))
        return x

def db(a): return round(20*math.log10(max(float(a),1e-10)),2)

def encode(path, x):
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.suffix=='.wav':
        with wave.open(str(path),'wb') as f:
            f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR)
            f.writeframes(np.rint(x.T*32767).astype('<i2').tobytes())
    else:
        subprocess.run([FF,'-loglevel','error','-y','-f','f32le','-ac','2','-ar',str(SR),'-i','pipe:0','-codec:a','libmp3lame','-b:a','192k','-write_xing','1',str(path)],input=x.T.astype('<f4').tobytes(),check=True)

def decode(path):
    if path.suffix=='.wav':
        with wave.open(str(path),'rb') as f:
            assert f.getsampwidth()==2 and f.getnchannels()==2 and f.getframerate()==SR
            return np.frombuffer(f.readframes(f.getnframes()),'<i2').reshape(-1,2).T.astype('f')/32768
    pcm=subprocess.check_output([FF,'-loglevel','error','-i',str(path),'-f','f32le','pipe:1'])
    return np.frombuffer(pcm,'<f4').reshape(-1,2).T

def export(path,x,loop):
    encode(path,x)
    pcm=decode(path)
    assert pcm.shape==x.shape, (path,pcm.shape,x.shape)
    peak=db(abs(pcm).max()); rms=db((pcm**2).mean()**.5)
    assert np.isfinite(pcm).all() and -50 < rms < peak < -.5, (path,rms,peak)
    n=x.shape[1]
    info=dict(path=path.relative_to(ROOT).as_posix(),sampleRate=SR,channels=2,samples=n,duration=round(n/SR,7),loop=loop,peakDb=peak,rmsDb=rms)
    probe=subprocess.run([FF,'-hide_banner','-nostats','-i',str(path),'-af','ebur128=peak=true:framelog=verbose','-f','null','-'],stderr=subprocess.PIPE,check=True)
    level,true_peak=map(float,re.findall(rb'(?:I:|Peak:) +(-?[\d.]+) ',probe.stderr))
    assert true_peak <= -1, (path,true_peak)
    info.update(truePeakDbtp=true_peak)
    if path.suffix=='.mp3': info.update(integratedLufs=level)
    if loop:
        # Compare the actual decoded cross-boundary step to normal consecutive sample steps.
        step=float(abs(pcm[:,0]-pcm[:,-1]).max())
        diff=abs(np.diff(pcm,axis=1))
        norm=float(np.quantile(diff,.9999))
        local=float(np.quantile(np.concatenate((diff[:,-1200:],diff[:,:1200]),axis=1),.999))
        assert step < min(norm,local), (path,step,norm,local)
        info.update(loopStartSample=0,loopEndSample=n,wrapStep=round(step,7),localStepP999=round(local,7),stepP9999=round(norm,7))
    if path.suffix=='.mp3':
        data=path.read_bytes()[:1024]
        assert b'Info' in data or b'Xing' in data
        info.update(gapless=True,bitrateKbps=192)
    return info

# Acoustic-like plucked voices, partial weights and decay constants in seconds.
STRINGS={
    'banjo':([.64,.48,.33,.25,.3,.14,.1,.13,.07,.08,.05],.235,.0016,.058),
    'nylon':([.92,.42,.19,.08,.1,.046,.034],.42,.003,.029),
    'oud':([.83,.36,.34,.18,.09,.08,.055,.044,.044],.36,.002,.047),
    'harp':([.81,.35,.07,.12,.042,.05],.65,.005,.014),
    'pizz':([.86,.55,.32,.16,.08,.04],.16,.006,.035),
    'bass':([.95,.49,.21,.13,.066,.044],.39,.005,.026),
    'muted':([.75,.48,.26,.21,.14,.061],.127,.002,.056),
    'zither':([.72,.45,.29,.26,.18,.07,.063,.031],.505,.002,.044),
}
KEYS={
    'marimba':((1,4.01,9.23,13.9),(.94,.36,.12,.04),.24),
    'wood':((1,2.67,5.1,8.97),(.9,.49,.17,.085),.123),
    'vibes':((1,3.99,10.02,13.1),(.83,.23,.08,.044),.72),
    'celesta':((1,2.01,2.992,5.42,7.88),(.74,.22,.22,.15,.084),.61),
    'bell':((1,2.45,3.02,4.14,6.75,9.37),(.7,.32,.19,.22,.08,.038),.98),
    'pan':((1,2.004,2.986,4.1,5.84),(.81,.5,.29,.088,.1),.31),
    'ep':((1,2,3,4.001),(.9,.24,.073,.029),.64),
}
WINDS={
    'flute':([.92,.19,.085,.018],.12,.055),
    'reed':([.8,.12,.34,.064,.125,.065,.038],.045,.038),
    'pipe':([.92,.31,.148,.068,.026],.15,.035),
    'horn':([.75,.43,.31,.16,.08,.03],.023,.074),
    'organ':([.83,.34,.147,.23,.044,.085],.013,.017),
}
@lru_cache(maxsize=460)
def voice(inst, key, length):
    f=hz(key); rng=np.random.default_rng(571+round(key*100))
    if inst in STRINGS:
        weights,decay,attack,snap=STRINGS[inst]
        t=clock(length+.105); y=np.zeros_like(t)
        ph=TAU*f*(t+.00024*(1-exp(-t/.014)))
        for i,w in enumerate(weights,1):
            if f*i>17500: break
            p=ph*i*(1+.000033*i*i)
            a=sin(p+.39*i)
            if inst in ('oud','zither','banjo'): a=.64*a+.42*sin(p*1.004-.25*i)
            y+=w*a*exp(-t*(.64+.34*i)/decay)
        m=min(len(t),frames(.052))
        y[:m]+=noise(t[:m],630,6300,rng)*snap*exp(-t[:m]/.012)
        y*=fade(t,attack,.105)
    elif inst in KEYS:
        ratios,amps,decay=KEYS[inst]
        t=clock(length+min(.56,decay)); y=np.zeros_like(t)
        phase=TAU*f*t
        for i,(k,w) in enumerate(zip(ratios,amps)):
            if k*f>18000: continue
            fm=(.78 if inst=='ep' else .245)*sin(phase*1.997)*exp(-t/.072)
            y+=sin(phase*k+fm)*w*exp(-t*(1+i*1.7)/decay)
        if inst=='vibes': y*=.85+.15*sin(27*t+.73)
        y*=fade(t,.0025,min(.56,decay))
    elif inst in WINDS:
        weights,air,attack=WINDS[inst]
        t=clock(length+.108); y=np.zeros_like(t)
        ph=TAU*f*(t-.00056*(1-exp(-t/.033))+.000145*sin(t*32)*np.minimum(1,t*3))
        for i,w in enumerate(weights,1): y+=w*sin(ph*i+.3*i)*(.83+.17*exp(-t/.14))
        y+=air*noise(t,f*.87,f*3.9,rng)*(.38+.57*exp(-t/.057))
        y*=fade(t,min(length*.39,attack),.108)*(1-.14*np.minimum(1,t*4)+.043*sin(29*t))
    elif inst in ('cloud','strings','choir'):
        t=clock(length+.61); y=np.zeros_like(t)
        for j,drift in enumerate((-.0041,-.001,.003)):
            ph=TAU*f*(t*(1+drift)+.00038*sin(t*(4+j)+j))
            for i,w in enumerate({'cloud':[1,.22,.044],'strings':[.8,.41,.24,.14,.092,.077,.041],'choir':[.74,.13,.32,.23,.065]}[inst],1):
                y+=w*.395*sin(ph*i+j*1.5)*(.79+.16*sin(t*4+i))
        y*=fade(t,min(length*.43,.32),.61)
    elif inst in ('synth','sub','pulse'):
        t=clock(length+.094); p=TAU*f*t
        y=sin(p+(.43 if inst=='sub' else 1.25)*sin(p)*exp(-t/.104))
        if inst!='sub': y+=.28*sin(2.01*p)+.12*sin(3*p+.5)
        y*=fade(t,.009,.094)*(.68+.32*exp(-t/.16))
    else: raise ValueError(inst)
    return y

@lru_cache(maxsize=100)
def drum(name,v=0):
    rng=np.random.default_rng(573+v); d=1+(.018*v)
    t=clock({'crash':1.42,'open':.38,'shaker':.16,'hat':.14,'rim':.15,'brush':.36,'gong':2.2,'stick':.12}.get(name,.53))
    def n(a,b): return noise(t,a,b,rng)
    if name in ('kick','thud','deep'):
        end={'thud':72,'kick':52,'deep':43}[name]*d
        y=sweep(t,205,end,.022)*exp(-t/(.127 if name=='deep' else .079))+.15*n(530,5100)*exp(-t/.008)
        y=np.tanh(y*1.4)
    elif name in ('snare','brush','clap'):
        y=.52*sweep(t,290,169*d,.018)*exp(-t/.062)+.44*n(940,7800)*exp(-t/.072)
        if name=='brush': y=.41*n(1300,7100)*exp(-((t-.067)/.071)**2)+.13*n(240,900)*exp(-t/.12)
        if name=='clap': y=.45*n(770,3600)*(exp(-t/.096)*.46+sum(exp(-((t-z)/.004)**2) for z in (.005,.014,.023,.032)))
    elif name in ('hat','open','shaker','crash'):
        y=n(5800,13800)*.37
        if name=='shaker': y*=exp(-((t-.037)/.03)**2)
        else: y*=exp(-t/{'hat':.026,'open':.093,'crash':.364}[name])
    elif name in ('rim','stick'):
        y=(sin(t*TAU*815*d)+.57*sin(t*TAU*1330*d)+.67*n(2190,7100))*exp(-t/.016)*.64
        if name=='stick': y=.56*n(1900,6500)*exp(-t/.014)+.64*sin(t*TAU*1940)*exp(-t/.012)
    elif name=='gong':
        y=sum(sin(TAU*t*103*k+sin(TAU*t*1.84*k))*.22 for k in (1,1.45,2.1,2.67,3.12,5.46,7.56))*exp(-t/.65)+.11*n(820,5200)*exp(-t/.25)
    else:
        f={'djembe':129,'tabla':267,'bongo':354,'conga':195,'tom':95,'taiko':74}[name]*d
        y=(sweep(t,f*1.49,f,.025)+.37*sweep(t,f*2.12,f*1.61,.015))*exp(-t/(.115 if f<135 else .064))+.18*n(410,4200)*exp(-t/.027)
    return y*fade(t,.0012,.032)
