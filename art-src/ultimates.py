"""Render ten 2s mono cues. First slot is periodic, others have a silent guard."""
from pathlib import Path
import numpy as np
from scipy.signal import butter, sosfilt
from scipy.io.wavfile import write

rng = np.random.default_rng(840)
sr = 32000
t = np.arange(2 * sr) / sr
sin = lambda cycles: np.sin(2*np.pi*cycles)
bank = []
# Beating fifths and a bell harmonic, integer cycles per loop.
bank.append((sin(196*t)+.64*sin(294*t)+.35*sin(392.5*t)+
             .18*sin(784*t+.5*sin(2*t)))*(.73+.23*sin(1.5*t)))


def tone(at, hz, decay, amp=1, bend=0, attack=.005, brass=0):
    u = np.maximum(t-at, 0)
    phase = hz*u + bend*.06*(1-np.exp(-u/.06))
    wave = sin(phase)+brass*(.67*sin(2*phase)+.38*sin(3*phase)+.23*sin(4*phase))
    return amp*wave*(1-np.exp(-u/attack))*np.exp(-u/decay)


def air(at, lo, hi, decay, amp=1, attack=.035):
    u = np.maximum(t-at, 0)
    noise = sosfilt(butter(3, [lo, hi], fs=sr, btype='bandpass', output='sos'), rng.normal(size=t.size))
    return amp*noise/noise.std()*(1-np.exp(-u/attack))*np.exp(-u/decay)


def finish(x):
    for lag, level in [(2230,.19),(3733,.13),(6577,.08)]:
        x[lag:] += x[:-lag]*level
    bank.append(np.tanh(x)*np.clip((1.93-t)/.28,0,1))


# Shattering, fanfare, leaf volley
finish(air(0,2200,8700,.085,.7,.001)+tone(0,86,.18,1,340)+
       sum(tone(i**1.45*.005,rng.uniform(1450,5100),.11,.28,-180) for i in range(15)))
finish(tone(0,64,.31,1,165)+sum(tone(i*.135,f,.42,.65, -18,.025,1)
       for i,f in enumerate([294,440,587,740]))+tone(.4,294,.66,.45,0,.04,1))
finish(sum(air(i*.063,1000+i*170,4200,.115,.28)+tone(i*.063,f,.14,.46,590)
       for i,f in enumerate([1175,988,880,784,659,587,494,440]))+air(.39,200,470,.27,.6))
# Nine fiery snaps, dragon roar, glacial bells
finish(tone(0,78,.43,1,220)+sum(air(i*.049,440,3800,.075,.36,.004)+
       tone(i*.049,290+i*72,.11,.31,-145) for i in range(9)))
finish(air(0,66,280,.6,.8)+air(.1,750,5200,.44,.32,.13)+
       tone(0,46,.72,.78,120,.012,1.2)*(1+.42*sin(23*t)))
finish(air(0,4100,9700,.41,.13)+sum(tone(i*.052,f,.6,.45,6,.002,.28)
       for i,f in enumerate([1047,1568,2093,2637,3136,3951]))+tone(.19,131,.46,.66,40))
# Circular surf, rising basalt, flower harp
finish(air(0,180,1050,.67,.52,.1)*(.67+.33*sin(3*t))+
       sum(tone(i*.039,rng.uniform(260,760),.068,.38,-160) for i in range(21)))
finish(sum(air(i*.135,95,610,.15,.67,.001)+tone(i*.135,f,.33,.88,145,.003,.5)
       for i,f in enumerate([98,73,49]))+tone(.29,392,.6,.42,0,.02,1))
finish(sum(tone(i*.09,f,.37,.59,18,.006,.4)+tone(i*.09,2.005*f,.55,.14)
       for i,f in enumerate([523,659,784,1175,1319,1568,1319,2093])))
pcm = np.concatenate([x/np.max(abs(x)) for x in bank])
write(Path(__file__).resolve().parents[1]/'public/ember/play/audio/ultimates.wav', sr, (pcm*24900).astype('<i2'))
