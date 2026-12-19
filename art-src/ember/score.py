"""Original Ember score & Foley. Run with Python 3 + scipy/numpy and ffmpeg.
All pitches, percussion and rooms are synthesized here without sample libraries.
"""
from pathlib import Path
import json, subprocess, sys
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
from scipy.io.wavfile import write
from functools import lru_cache

OUT = Path(__file__).resolve().parents[2]/'public/ember/play/audio'
OUT.mkdir(exist_ok=True)
SR=32000
TAU=2*np.pi
rng=np.random.default_rng(777)
def times(sec):
    return np.arange(round(sec*SR))/SR

def fade(t,attack=.004,release=.036):
    return np.minimum(1,t/attack)*np.minimum(1,(t[-1]-t)/release)

def noise(t,lo,hi):
    a=sosfilt(butter(2,[lo,hi],btype='bandpass',fs=SR,output='sos'),rng.normal(size=len(t)))
    return a/a.std()

def freq(n):
    return 440*2**((n-69)/12)

@lru_cache(None)
def voice(kind,n,sec):
    t=times(sec)
    f=freq(n)
    p=TAU*f*t
    if kind=='flute':
        # Slight scoop, breath, then delayed vibrato.
        q=p-TAU*f*.003*(1-np.exp(-t*38))+.31*np.sin(34*t)*np.minimum(1,t*3)
        a=np.sin(q)+.24*np.sin(q*2)+.099*np.sin(q*3)+.053*noise(t,1050,6300)
        return a*fade(t,.045,.092)*(.89+.08*np.sin(t*27))*(.81+.19*np.exp(-t*6))
    if kind in ('bow','reed'):
        a=np.zeros_like(t)
        for k in range(1,11):
            for detune in [-.005,0,.0053]:
                a+=np.sin(p*k*(1+detune)+.12*k*np.sin(29*t)+rng.random()*TAU)/(k**1.36)
        return a*.39*fade(t,.011 if kind=='reed' else .19,.12)*(.76+.21*np.cos(t*5))
    if kind=='bass':
        return (np.sin(p)+.4*np.sin(2*p)+.12*np.sin(3*p))*fade(t,.01,.093)*np.exp(-t*1.1)
    if kind=='bell':
        a=sum(w*np.cos(p*k)*np.exp(-t*d) for k,w,d in [(1,1,2),(2.01,.36,3),(3.97,.3,5),(5.35,.24,8)])
    else:
        a=np.zeros_like(t)
        for k in range(1,11):
            a+=np.sin(k*p*(1+.00011*k*k)+.18*k*(1-np.exp(-70*t)))*np.sin(.72*k)/(k**.91)*np.exp(-t*(2.8+k*.88))
        a+=noise(t,1100,6300)*.18*np.exp(-t*91)
        if kind=='lute':
            a=np.tanh(a*1.8)*np.exp(-t*2)+.137*np.sin(p*2.013)*np.exp(-t*6)
    return a*fade(t,.0018,.046)

def drum(hz,sec):
    t=times(sec)
    p=TAU*(hz*t+hz*.015*(1-np.exp(-55*t)))
    return (np.sin(p)+.54*np.sin(1.497*p)*np.exp(-t*8)+.26*np.sin(2.19*p)+.32*noise(t,245,3200)*np.exp(-t*65))*fade(t,.0015)*np.exp(-t*5.6)

# Each row is a two-bar call or answer. Tuple format: beat, MIDI note, beats held.
garden=[
[(0,74,1), (1,76,.46),(1.5,77,.5),(2,81,1.3),(3.5,79,.5),(4,77,1.5),(6,74,.5),(6.5,72,.5),(7,69,.8)],
[(0,70,1.35),(1.5,72,.5),(2,74,1.8),(4,76,.5),(4.5,79,.5),(5,81,1),(6,76,.82),(7,72,.57)],
[(0,74,.82),(1,77,.38),(1.5,81,.38),(2,84,1.34),(3.5,81,.5),(4,79,1.32),(5.5,77,.5),(6,76,1.4)],
[(0,77,.8),(1,76,.5),(1.5,74,1),(2.5,72,.5),(3,69,.85),(4,74,2.7)],
[(0,81,1.55),(2,77,.91),(3,74,.82),(4,79,1.55),(5.5,81,.44),(6,84,1.55)],
[(.5,81,.5),(1,84,.9),(2,86,1.8),(4,84,.6),(5,81,.83),(6,79,.5),(6.5,77,.5),(7,76,.8)],
[(0,77,1.37),(1.5,79,.45),(2,81,1.3),(3.5,84,.45),(4,81,1.2),(5.5,79,.4),(6,77,1.4)],
[(0,76,.6),(1,74,.45),(1.5,72,.5),(2,69,1.7),(4,73,1.6),(6,76,.52),(7,81,.5)]]
duel=[
[(0,62,.62),(.75,62,.23),(1,65,.42),(1.5,69,.33),(2,74,1.2),(3.5,72,.37),(4,70,.7),(5,69,.4),(5.5,65,.44),(6,62,1.4)],
[(0,63,.9),(1,67,.43),(1.5,70,.36),(2,75,1.13),(3.5,74,.35),(4,73,1.45),(5.5,69,.4),(6,73,.45),(6.5,76,.36),(7,81,.6)],
[(0,74,1.1),(1.5,77,.36),(2,81,1.7),(4,82,.6),(5,81,.38),(5.5,79,.39),(6,77,1.43)],
[(0,75,.6),(1,74,.32),(1.5,72,.45),(2,70,.9),(3,67,.8),(4,69,1.35),(5.5,73,.46),(6,76,.64),(7,73,.72)],
[(0,77,1.86),(2,74,1.74),(4,81,.76),(5,79,.9),(6,77,1.6)],
[(0,75,1.6),(2,79,.95),(3,82,.81),(4,81,2.92),(7,76,.55)],
[(0,74,.45),(.5,76,.46),(1,77,.87),(2,81,.94),(3,84,.8),(4,82,1.3),(5.5,81,.44),(6,77,1.6)],
[(0,79,1.35),(1.5,77,.4),(2,75,1.4),(4,76,.69),(5,73,.5),(5.5,69,.42),(6,62,.45),(7,61,.46)]]
# Bass and four-string voicings.
chords={
'd':[38,50,57,62,65],'b':[34,53,58,62,69],'c':[36,55,60,64,67],
'f':[41,53,60,65,69],'g':[31,50,55,58,65],'a':[33,52,57,60,64],
'A':[33,52,57,61,64],'e':[39,51,58,63,67]}
def score(boss):
    beat=60/(144 if boss else 106)
    N=round(128*beat*SR)
    mix=np.zeros((N,2),np.float32)
    def add(at,wave,vol,pan=0):
        start=round(at*beat*SR)%N
        stereo=wave[:,None]*vol*np.sqrt([1-pan,1+pan])
        split=min(N-start,len(wave))
        mix[start:start+split]+=stereo[:split]
        if split<len(wave):mix[:len(wave)-split]+=stereo[split:]
    def note(at,name,n,d,v,pan=0):
        add(at,voice(name,n,round(d*beat,4)),v,pan)
    changes=('dbeAdbeAdceAdbeA' if boss else 'dfbCdcgdbcfagdCA').replace('C','c')
    for bar in range(32):
        t=bar*4
        root,*ch=chords[changes[bar%16]]
        quiet=16<=bar<20
        peak=bar>=24 or 8<=bar<16
        for j,n in enumerate(ch[1:]):
            note(t-.04,'bow',n,4.27,.073 if boss else .085,(j-1)*.54)
        if boss:
            for j in range(8):
                if quiet and j%2:continue
                note(t+j*.5,'reed',root+[12,12,19,12,12,19,12,24][j],.42,.23 if j%3==0 else .123,-.3)
            for off in ([0,1.5,2.5,3.5] if not quiet else [0,2]):
                note(t+off,'bass',root+12*(off==2.5),.95,.423)
            rhythm=[0,.75,1.5,2,2.75,3.5] if bar%2 else [0,1.5,2.5,3]
        else:
            for off,d in [(0,1.46),(1.5,.46),(2,1.29),(3.5,.41)]:
                note(t+off,'bass',root+(7 if off==1.5 else 12 if off==3.5 else 0),d,.32)
            rhythm=[0,2.5] if bar%2==0 else [0,1.5,3]
        if not quiet:
            for j,k in enumerate(rhythm):
                add(t+k,drum(62 if not j else [82,118,86][j%3],.73),(.64 if not j else .405)*(1 if boss else .68),.09*(-1)**j)
            for k in [1,3]:
                add(t+k,drum(219,.21),.255 if boss else .138,.25)
            for i in range(8):
                h=times(.088)
                add(t+i/2+.013,noise(h,4500,11500)*np.exp(-h*56)*fade(h,.003,.016),.075 if i%2 else .035,.51)
        if bar%8==7:
            for j in range(4):
                add(t+3+.25*j,drum(144-j*12,.42),.16+.07*j,(-1)**j*.32)
        if bar%8==0:
            note(t,'bell',ch[2]+12,3,.134,.4)
            cym=times(2)
            add(t,noise(cym,2900,12000)*np.exp(-cym*2.6)*fade(cym,.014),.13,-.42)
        order=([0,1,3,1,2,1,3,2] if bar%2 else [0,2,1,3,1,2,3,1])
        for i,k in enumerate(order):
            if boss and i not in [0,3,5,6]:continue
            note(t+.5*i+rng.uniform(-.015,.015),'lute' if boss else 'koto',ch[k]+(12 if boss else 0),2.16,.37 if i%3==0 else .229,-.43)
        if peak or quiet:
            for i in [1,3,6]:
                note(t+i*.5+.023,'koto',ch[order[i]]+12,1.72,.156,.55)
    for j in range(16):
        row=([0,1,2,3,0,1,2,3,4,5,6,7,0,1,6,7] if boss else [0,1,2,3,4,5,6,7,0,1,2,3,4,5,6,7])[j]
        for at,n,d in (duel if boss else garden)[row]:
            start=j*8+at
            if boss:
                note(start,'reed',n,d+.092,.385,.12)
                note(start,'lute',n,1.3,.41,-.084)
                if j>=4:note(start,'bow',n-12,d+.21,.218,-.18)
            elif j in (8,9):
                note(start,'bell',n-12,2,.25,.18)
            else:
                note(start,'flute',n,d+.062,.333,.125)
                if j in (4,5,6,7,12,13,14,15):note(start,'koto',n-12,1.45,.305,.39)
            if d>=1.2 and j>=4:
                note(start+.75,'koto',n,1.8,.107,-.62)
    # Circular room convolution keeps reverberation intact across the loop.
    mono=mix.mean(1)
    for i in (0,1):
        t=times(1.66)
        ir=noise(t,280,5900)*np.exp(-4*t)*fade(t,.05)
        ir[:int(.027*SR)]=0
        wet=fftconvolve(mono,ir/np.linalg.norm(ir))
        mix[:,i]+=.203*wet[:N]
        mix[:len(wet)-N,i]+=.203*wet[N:]
        mix[:,i]+=.082*np.roll(mono,int(beat*SR*(.75 if i else .5)))
    mix=np.tanh(mix*.24/np.std(mix))*.91
    # A 2 ms edge taper also prevents clicks in decoders without gapless trimming.
    mix[:64]*=np.linspace(0,1,64)[:,None]
    mix[-64:]*=np.linspace(1,0,64)[:,None]
    name='saint' if boss else 'courtyard'
    subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac','2','-i','-','-c:a','libmp3lame','-b:a','144k',str(OUT/(name+'.mp3'))],input=mix.astype('<f4').tobytes(),check=True)
    print(name,N/SR)

if __name__=='__main__' and 'fx' not in sys.argv:
    score(False)
    score(True)

# Mono sprite with quiet guards. All timing metadata is in seconds, so browsers
# can resample to the hardware sample rate without changing cue positions.
parts=[]
cues={}
def sweep(a,b,d,attack=.008,tail=1.1,grit=0):
    t=times(d)
    phase=TAU*np.cumsum(a*(b/a)**(t/d))/SR
    return np.sin(phase+grit*np.sin(phase*.735))*fade(t,attack,min(d*.55,.09))*np.exp(-t*tail/d)

def air(lo,hi,d,peak=.24):
    t=times(d)
    rise=np.minimum(1,t/d/peak)
    return noise(t,lo,hi)*.52*rise**1.7*np.minimum(1,(1-t/d)/(1-peak))**2*fade(t,.001,.005)

def metal(f,d):
    t=times(d)
    return sum(np.sin(TAU*t*(f*k+2))*np.exp(-(3+k)*t/d)/(k**.95) for k in [1,1.43,2.78,3.25,4.72])*fade(t,.0014,.012)

def chord(seq,gap=.079,kind='bell'):
    return layer(*[(i*gap,voice(kind,n,.55),.91**i) for i,n in enumerate(seq)])

def layer(*layers):
    wave=np.zeros(max(round(at*SR)+len(w) for at,w,v in layers))
    for at,w,v in layers:
        start=round(at*SR)
        wave[start:start+len(w)]+=w*v
    return wave

def cue(name,*layers):
    w=layer(*layers)
    w=np.tanh(w*.57/np.quantile(np.abs(w),.982))*.92
    w*=fade(times(len(w)/SR),.001,.016)
    cues[name]=[sum(len(p) for p in parts)/SR,len(w)/SR]
    parts.extend([w,np.zeros(960)])

def effects():
    global rng
    rng=np.random.default_rng(7742)
    cue('swordGrip',(0,metal(1311,.235),.42),(0,air(1900,6800,.135),.88))
    cue('swordCut',(0,air(950,6200,.245,.385),1),(.023,sweep(1520,308,.205,.061),.28),(.059,air(180,1500,.214),.92))
    cue('swordHit',(0,metal(1231,.49),.9),(0,air(2000,7800,.153,.046),1),(.012,drum(166,.234),.67))
    cue('hammerLift',(0,drum(135,.233),.27),(.044,air(66,574,.42,.76),1),(.076,sweep(76,177,.365,.082,.12,.68),.4))
    cue('hammerFall',(0,air(81,737,.233,.69),1.33),(0,sweep(215,59,.239,.091,.12,1.8),.7))
    cue('quake',(0,drum(58,.81),1.25),(.026,air(40,266,.75,.026),1.14),(.11,drum(79,.328),.4))
    cue('hammerHit',(0,air(169,4200,.296,.043),1.52),(0,metal(237,.35),.86),(.013,sweep(237,53,.346,.005,2.3,2),1.28),(.056,air(2900,8100,.32,.08),.61))
    cue('starGather',(0,sweep(417,1661,.455,.19,.14),.57),(0,chord([74,81,86,89],.102),.51))
    cue('starCast',(0,sweep(1715,439,.26,.014,1.8,1.05),.72),(0,air(2700,8900,.293),.76),(.075,metal(1760,.35),.29))
    cue('starHit',(0,metal(1580,.56),.69),(.027,metal(2370,.499),.48),(0,air(970,10100,.257,.07),.91),(0,sweep(511,100,.211),.8))
    cue('splash',(0,air(1320,8300,.495,.11),.89),(.067,chord([93,89,86,81],.043),.32))
    cue('spearGrip',(0,drum(305,.139),.79),(.059,drum(491,.127),.55),(.032,air(840,3010,.12),.4))
    cue('spearThrust',(0,air(1914,9150,.166,.53),1),(0,sweep(682,2234,.109,.036,.1),.49),(.089,sweep(2240,978,.074),.29))
    cue('spearHit',(0,air(462,7600,.114,.025),1.19),(.004,drum(185,.136),1),(.041,metal(760,.204),.65),(.047,sweep(310,70,.105),1.2))
    cue('dodge',(0,air(180,2142,.324,.29),1),(.096,air(1321,4943,.258,.27),.55))
    cue('perfect',(0,sweep(611,1204,.155),.37),(.038,chord([86,93],.055),.86))
    cue('block',(0,metal(557,.365),.86),(.013,metal(818,.215),.58),(0,air(420,4320,.08,.07),.95))
    cue('hurt',(0,sweep(258,63,.218,.009,2.2,2.21),.82),(0,air(91,1409,.23,.072),1))
    cue('down',(0,drum(87,.48),.83),(.051,sweep(331,71,.682,.017,1.81,.83),.61))
    cue('spawn',(0,air(420,2681,.477,.64),.69),(.124,sweep(360,917,.393,.08),.3))
    cue('vanish',(0,air(860,7140,.355),.8),(.018,chord([81,74],.077,'koto'),.55))
    cue('warn',(0,sweep(164,364,.39,.109,.2,1.96),1),(.036,air(86,1120,.345),.6))
    cue('rush',(0,air(97,1907,.391,.21),.95),(0,sweep(331,60,.4,.055,1.26,2),.68))
    cue('snap',(0,sweep(493,132,.137,.012,1.2,2.6),.7),(.061,air(1130,6210,.151,.09),1))
    cue('bonk',(0,drum(138,.376),1),(.008,metal(688,.316),.82),(.128,chord([86,81,89],.089),.38))
    cue('kindle',(0,air(390,2801,.658,.71),.91),(.08,sweep(211,693,.58,.24,.18,.95),.45))
    cue('fireball',(0,air(112,2366,.313,.132),1),(.009,sweep(433,94,.281,.016,1.7,1.38),.61))
    cue('bladeWarn',(0,metal(643,.43),.76),(.012,sweep(280,862,.403,.18,.15,.47),.515))
    cue('fan',(0,air(380,7100,.302,.139),1),(.028,metal(866,.532),.74),(0,sweep(703,110,.326,.014,1,.67),.69))
    cue('dashWarn',(0,drum(94,.336),.64),(.066,sweep(141,763,.56,.1,.18,1.44),.61))
    cue('dash',(0,air(207,4096,.51,.092),1.25),(.02,sweep(1040,91,.427,.019,2,1.37),.73))
    cue('roar',(0,drum(56,1.17),1.2),(0,air(87,1119,1.23,.21),1.07),(.016,sweep(123,48,1.16,.125,.57,4.15),.92),(.03,metal(149,1.1),.67))
    cue('leaves',(0,air(1740,9620,1.826,.35),1),(0,chord([77,81,86,89,93,89,86,81],.165,'koto'),.86))
    cue('leafHit',(0,air(907,5900,.261,.128),1),(0,sweep(1575,360,.141),.38),(.03,drum(126,.25),.63))
    cue('saintDown',(0,drum(60,1.18),1.09),(0,air(98,2066,1.32,.132),.814),(.13,chord([74,69,62,50],.177),.74))
    cue('level',(0,chord([69,74,81],.066),1))
    cue('buff',(0,chord([77,84],.045,'koto'),1))
    cue('clear',(0,chord([62,69,74,77,81],.099,'koto'),1),(.398,voice('flute',81,.85),.45))
    cue('victory',(0,chord([50,57,62,69,74,77,81,86],.125),.89),(.91,voice('bow',74,1.43),.66),(0,drum(76,.78),.71))
    cue('defeat',(0,chord([70,65,64,57],.236,'koto'),1),(0,voice('bow',50,1.83),.5))
    cue('click',(0,voice('koto',81,.15),.64),(0,drum(622,.062),.31))
    # Each instrument has its own preparation, release and contact.
    cue('twinDraw',(0,metal(1630,.13),.64),(.04,metal(2140,.14),.67))
    cue('twinCut',(0,air(1600,9300,.146),1),(.012,sweep(1530,490,.12),.31))
    cue('twinHit',(0,metal(2010,.27),.77),(.01,air(1500,8800,.108),1),(.02,drum(242,.113),.5))
    cue('bellLift',(0,metal(1570,.18),.55),(.074,metal(2112,.21),.52))
    cue('bellRing',(0,metal(587,.87),.83),(.004,voice('bell',86,.94),.7))
    cue('bellHit',(0,drum(293,.18),.7),(.018,metal(880,.42),.55))
    cue('fistCoil',(0,air(61,490,.27,.7),1),(.065,drum(152,.12),.37))
    cue('fistRush',(0,sweep(261,46,.15,.015,2,2),.9),(0,air(178,1810,.147),1))
    cue('fistHit',(0,drum(73,.31),1),(.006,drum(178,.11),.9),(.009,air(80,4100,.16,.02),1.12))
    cue('fanOpen',*[(i*.016,air(1200+i*120,4700,.064),.98**i) for i in range(7)],(0,drum(418,.14),.38))
    cue('fanGust',(0,air(456,4310,.44,.37),1),(.051,sweep(904,227,.36,.06),.17))
    cue('fanHit',(0,air(920,8300,.24),.79),(.018,sweep(1175,637,.17,.003,1,1),.21))
    cue('bowLatch',(0,drum(395,.086),.8),(.063,metal(985,.146),.4),(.077,air(1310,4000,.12),.66))
    cue('bowFire',(0,sweep(623,187,.222,.002,2,1.38),.72),(.014,air(1880,7400,.23),1))
    cue('bowHit',(0,drum(205,.155),.85),(.01,air(760,7150,.08),1),(.029,metal(440,.16),.49))
    cue('shieldRaise',(0,metal(215,.35),.63),(.047,air(220,830,.29,.63),.91))
    cue('shieldDrive',(0,air(95,1250,.28),1),(.022,metal(390,.24),.51))
    cue('shieldHit',(0,metal(174,.61),.83),(.006,drum(94,.42),1),(.03,metal(348,.37),.53))
    cue('flaskShake',*[(i*.06,sweep(f,f*1.71,.093,.004),.87**i) for i,f in enumerate([390,545,330,680])])
    cue('flaskToss',(0,air(540,3180,.32,.33),1),(.041,sweep(396,986,.25,.04),.35))
    cue('flaskHit',(0,air(105,1290,.21),1),(.025,sweep(629,156,.176,.002,2,1.7),.55))
    cue('glaiveGrip',(0,metal(772,.23),1),(.038,metal(1158,.21),.7))
    cue('glaiveSpin',*[(i*.076,air(479,4670,.119),.81**i) for i in range(5)],(0,sweep(470,980,.42,.03),.18))
    cue('glaiveHit',(0,metal(955,.38),.72),(.019,sweep(1700,244,.19,.004,1.3,1),.51))
    cue('restore',(0,chord([74,81,86,90],.058),1))
    cue('wall',(0,drum(64,.48),1),(.022,air(99,889,.38,.05),1),(.11,drum(128,.21),.55))
    cue('parry',(0,metal(517,.59),.9),(.01,metal(1551,.44),.53),(.024,drum(225,.21),.81))
    cue('shatter',(0,air(2050,10600,.28,.08),.93),*[(i*.032,metal(f,.21),.79**i) for i,f in enumerate([1900,2610,3460,2170,3430,2750])])
    cue('burn',(0,noise(times(1.8),120,980)*fade(times(1.8),.04,.04),.32),*[(rng.uniform(.04,1.66),air(820,4800,rng.uniform(.03,.12),.11),.48) for _ in range(26)])
    cue('catch',(0,air(760,3900,.16,.62),.67),(.074,metal(772,.28),.77),(.075,drum(246,.102),.86))
    cue('snow',(0,air(1880,9900,.39),1),(.02,chord([94,98,101],.043),.55))
    cue('tide',(0,air(220,1730,.62,.47),1),(.053,sweep(277,664,.52,.12),.25),(.11,chord([69,76],.12),.48))
    cue('berry',(0,sweep(364,770,.12),.6),(.098,sweep(526,1040,.19),.56))
    cue('bud',(0,chord([74,78],.076,'koto'),.9))
    cue('pickup',(0,chord([81,86,90],.065,'koto'),.88),(.098,metal(1396,.41),.38))
    cue('rift',(0,drum(54,.75),1),(.012,air(74,870,.66,.09),1.11),(.061,sweep(152,38,.7,.01,1,3.1),.81),(.14,air(710,4800,.33),.65))
    cue('ice',(0,metal(1630,.49),.7),(.027,sweep(1900,570,.33),.36),(0,air(1250,7800,.33),.74))
    cue('ray',(0,sweep(1440,266,.33,.009,1,1.69),.56),(.046,metal(960,.42),.55))
    cue('lantern',(0,drum(194,.2),.72),(.012,air(260,4350,.29,.13),1),(.02,metal(1320,.23),.41))
    cue('blade',(0,sweep(1902,112,.19,.003,1,1.55),.61),(.025,metal(310,.56),.7),(.023,drum(67,.59),1))
    cue('split',(0,air(677,6100,.53,.54),.85),(.01,chord([89,81,86,74],.076,'koto'),.89))
    cue('coreBreak',(0,metal(1175,.44),.68),(.03,chord([90,86,81,78],.047),.72),(0,air(1700,8900,.3),.73))
    cue('frost',(0,sweep(1300,340,.22),.37),(0,air(1210,8400,.252),.92))
    for name,notes in [('raksha',[38,45,50]),('queen',[86,93,98]),('oracle',[69,76,81,88]),('fox',[74,77,81,86,89]),('eclipse',[50,57,62,65,69,74,77])]:
        cue(name+'Phase',(0,drum(74,.73),.86),(.018,air(235,1880,.91,.39),.66),(.095,chord(notes,.112,'koto' if name=='fox' else 'bell'),.95))
    cue('purchase',(0,metal(1350,.26),.68),(.04,chord([81,88],.063,'koto'),.76))
    cue('award',(0,chord([74,81,86,90,93],.087),.9),(.34,metal(1174,.57),.56))
    write(OUT/'cues.wav',SR,(np.concatenate(parts)*32767).astype('<i2'))
    (OUT/'cues.js').write_text('// Generated by art-src/ember/score.py: [offset, length] in seconds.\nexport const cues = {\n'+''.join(f'  {k}: [{s}, {d}],\n' for k,(s,d) in cues.items())+'}\n')
if __name__=='__main__' and 'music' not in sys.argv:
    effects()
