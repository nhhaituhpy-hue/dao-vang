"""Rebuild the local V2 bank and verify encoded files: python -I tools/audio/build.py"""
import sys, json, re
from pathlib import Path
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(__file__).resolve().parent))
from studio import *
from effects import render_sfx
from score import SCORES, render

# Two bars per cue with a short stereo overlap. The fourth item is the foreground gain.
DEMO={
    'menu':(0,[('ui-hover',.6,None,.7),('ui-select',1.12,None,.77),('claw-launch-01',2.58,None,.78),('claw-close-02',3.18,None,.82)]),
    'shop':(4,[('coin-01',1.24,None,.76),('coin-02',1.46,None,.76),('purchase',3.17,None,.79)]),
    'meadow':(4,[('winch-loop',.72,1.76,.94),('winch-brake',2.44,None,.65),('gold-large',2.73,None,.81)]),
    'desert':(8,[('rock-hit-03',1.07,None,.78),('rock-break',1.53,None,.74),('bag-open',3.46,None,.73)]),
    'ice':(4,[('ice-break',1.19,None,.81),('diamond',3.09,None,.81)]),
    'jungle':(4,[('mouse-02',.91,None,.8),('claw-launch-02',2.19,None,.68),('claw-miss',2.92,None,.75)]),
    'ocean':(0,[('bubbles-loop',.37,2.54,1.1),('coin-shower',2.8,None,.64)]),
    'volcano':(12,[('tnt-ignite',.26,None,.77),('tnt-fuse-loop',.43,1.49,1.14),('tnt-blast-01',1.86,None,.81)]),
    'temple':(0,[('winch-heavy-loop',.54,2.4,1),('tension-loop',1.23,1.59,.9),('chest-open',3.4,None,.86)]),
    'space':(4,[('power-up',.84,None,.73),('combo-2',2.57,None,.73),('combo-max',3.38,None,.73)]),
    'versus':(0,[('warning-10s',.74,None,.57),('star-1',2.18,None,.56),('star-2',2.64,None,.56),('star-3',3.1,None,.61)])
}

def sampler(tracks,sounds):
    cursor=0; timeline=[]; chunks=[]; overlays=[]
    for item in tracks:
        name=item['id']; bar,fx=DEMO[name]; pcm=decode(ROOT/item['path'])
        count=round(item['samples']/8); start=round(item['samples']*bar/16)
        # Pre-roll the room tail from the previous bar (including before bar 1).
        pre=frames(.21) if cursor else 0
        seg=pcm[:,np.arange(start-pre,start+count+frames(.17))%pcm.shape[1]]
        chunks.append((cursor-pre,seg,.68,pre or frames(.021),frames(.23)))
        timeline.append(dict(track=name,start=round(cursor/SR,3),bar=bar+1))
        for effect,at,dur,gain in fx:
            x=decode(ROOT/sounds[effect]['path'])
            if dur: x=x[:,:frames(dur)]
            chunks.append((cursor+frames(at),x,gain,frames(.034) if dur else 16,frames(.07) if dur else 36))
            overlays.append(dict(id=effect,start=round(cursor/SR+at,3)))
        cursor+=count
    ending=decode(ROOT/sounds['victory']['path']);chunks.append((cursor,ending,.91,16,48))
    overlays.append(dict(id='victory',start=round(cursor/SR,3)))
    m=Mix((cursor+ending.shape[1])/SR)
    for i,pcm,gain,up,down in chunks:
        sig=pcm*gain
        sig[:,:up]*=np.linspace(0,1,up)
        sig[:,-down:]*=np.linspace(1,0,down)
        m.y[:,i:i+sig.shape[1]]+=sig
    return dict(**export(ROOT/'previews/audio-sampler.mp3',m.master(-18.1,-2.55),False),timeline=timeline,effects=overlays)

def main():
    tracks=[]
    for name,s in SCORES.items():
        track=render(name,s)
        print(name,track['samples'],'frames',track['integratedLufs'],'LUFS',track['truePeakDbtp'],'dBTP',flush=True)
        tracks.append(track)
    sfx=list(render_sfx()); sounds={c['id']:c for c in sfx}
    assert len(sfx)==len(sounds) and len(sfx)>=35
    events={}
    for cue in sfx:
        events.setdefault(cue['event'],[]).append(cue['id'])
        assert cue['loop']==cue['id'].endswith('-loop')
    assert all(re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*',c['id']) for c in tracks+sfx)
    assert {ROOT/c['path'] for c in tracks+sfx} == set((OUT/'music').glob('*.mp3'))|set((OUT/'sfx').glob('*.wav'))
    demo=sampler(tracks,sounds)
    bank=dict(version='2.0',sampleRate=SR,channels=2,musicFormat='MP3 192 kbps CBR, Info/LAME gapless',sfxFormat='WAV PCM16 LE',
              sampleUnit='Decoded PCM frames per channel; loopStartSample inclusive, loopEndSample exclusive. MP3 encoder delay and padding removed.',
              eventRule='Choose one cue ID per event. Rotate or randomize alternatives; avoid immediate repeats.',
              tracks=tracks,sfx=sfx,events=events,sampler=demo)
    Path(__file__).with_name('cues.json').write_text(json.dumps(bank,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
    print(len(tracks),'tracks,',len(sfx),'SFX,',len(events),'events; sampler',demo['duration'],'seconds')
    print('Maximum true peak:',max(c['truePeakDbtp'] for c in tracks+sfx+[demo]),'dBTP')

if __name__=='__main__': main()
