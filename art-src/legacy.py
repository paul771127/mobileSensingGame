"""Rebuild standalone crests and 12 indexed mono SFX banks from the combat score."""
import json, subprocess
from pathlib import Path
import numpy as np
from scipy.io.wavfile import write
from scipy.signal import butter, sosfilt

root = Path(__file__).resolve().parents[1]/'public/ember/play/legacy'
rows = json.loads(subprocess.check_output(['node','--input-type=module','-e',
    "import {scores,icon} from './score.js';console.log(JSON.stringify(scores.map(s=>({...s,svg:icon(s)}))))"],cwd=root))
(root/'icons').mkdir(exist_ok=True)
sr = 24000
t = np.arange(sr*5//4)/sr
sin = lambda x: np.sin(2*np.pi*x)


def voice(name, at, f, volume):
    u = np.maximum(0,t-at)
    def tone(hz, decay, bend=0, attack=.002):
        phase = f*(hz*u+.052*bend*(1-np.exp(-u/.052)))
        return sin(phase)*np.exp(-u/decay)*(1-np.exp(-u/attack))

    def air(lo, hi, decay, attack=.006):
        sound = sosfilt(butter(3,[lo*f,min(10900,hi*f)],fs=sr,btype='bandpass',output='sos'),rng.normal(size=t.size))
        return sound/sound.std()*np.exp(-u/decay)*(1-np.exp(-u/attack))

    if name in ('chime','bell','ping','metal','glass','echo'):
        base, tail = {'chime':(880,.32),'bell':(392,.43),'ping':(1220,.11),'metal':(530,.18),'glass':(1580,.21),'echo':(660,.28)}[name]
        y = tone(base,tail,12)+.42*tone(base*2.71,tail*.56,38)+.2*tone(base*4.13,.09)
        if name=='metal': y+=.68*air(1400,7600,.044,.001)
        if name=='glass': y+=.36*air(4400,8300,.08)*sin(47*u)
        if name=='echo': y*=sin(6*u)
    elif name in ('drum','stone','drop','crack','boom','bass'):
        base,bend,tail = {'drum':(96,160,.14),'stone':(71,87,.18),'drop':(140,560,.19),
            'crack':(175,135,.065),'boom':(48,130,.33),'bass':(62,-23,.36)}[name]
        y=tone(base,tail,bend)+.43*tone(base*2.12,tail,bend*2)
        if name=='stone': y+=.72*air(160,1430,.12)*(1+.38*sin(37*u))
        if name=='boom': y+=.49*air(72,1150,.26)
        if name=='crack': y+=.95*air(1400,7800,.052,.001)
    elif name in ('blink','charge','zap'):
        base,bend={'blink':(970,-610),'charge':(640,-550),'zap':(176,1500)}[name]
        y=tone(base,.2,bend,.041 if name=='charge' else .003)*(.86+.25*sin(55*u))+.25*air(2600,7500,.094)
    else:
        lo,hi,tail,attack={'cut':(1250,7800,.067,.004),'hiss':(4400,9100,.122,.008),
            'wind':(360,1750,.14,.054),'rush':(125,960,.14,.021),'hush':(92,670,.26,.083),
            'fire':(150,3150,.24,.024),'air':(1550,4700,.22,.09)}[name]
        y=air(lo,hi,tail,attack)
        if name=='fire': y*=.6+.4*sin(26*u)+.24*sin(87*u)
        if name=='cut': y+=.31*tone(620,.13,1160)
    return y*volume


bank=[]
for s in rows:
    i=s['id']
    (root/'icons'/f'{i:03}.svg').write_text(s['svg']+'\n')
    rng=np.random.default_rng(8540+i)
    f=[1,.73,1.11,.95,1.23,1,.86,1.04,1.14,.84,1.05,1.12][s['job']] * 2**(([0,3,-2,5,2,-4,1,4,-3,6][i%10])/18)
    stamp=['metal','stone','chime','rush','cut','bell','drum','air','ping','metal','glass','wind'][s['job']]
    y=voice(stamp,0,f,.34)
    for k,n in enumerate(s['sounds']):
        y+=voice(n,k*(.058+.012*(i%7)),f*(1+.09*k),.86-.09*k)
    hits={20:5,48:6,52:3,68:8,88:10,118:8}.get(i,0)
    for j in range(1,hits):
        y+=voice(s['sounds'][0],j*(.1 if i==88 else .085),f*rng.uniform(.9,1.16),.55)
    for lag,amp in [(1103,.19),(2393,.12),(4229,.06)]:
        y[lag:]+=amp*y[:-lag]
    y=np.tanh(y*.78)*np.minimum(1,t*1200)*np.clip((1.23-t)/.18,0,1)
    bank.append((y/np.max(abs(y))*23800).astype('<i2'))
    if len(bank)==10:
        write(root/f'job-{s["job"]}.wav',sr,np.concatenate(bank))
        bank=[]
