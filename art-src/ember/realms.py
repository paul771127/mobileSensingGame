"""Render fourteen original 24-bar loops. Run python3 art-src/ember/realms.py."""
import score as s
from score import times, noise, voice, drum, SR, OUT, np, fftconvolve, fade, subprocess
# tonic, mode, field and battle tempos, metres, lead voices, root movement and two melodic cells
pieces=[
 (62,[0,2,3,5,7,9,10],102,152,4,4,'flute','lute','03542364','04213547','02465321','74065412'),
 (60,[0,2,4,5,7,9,11],86,126,3,4,'bell','reed','05341430','52404561','42765421','75245312'),
 (57,[0,1,3,5,7,8,10],117,156,4,4,'lute','reed','01035041','01540134','04103412','01047532'),
 (65,[0,2,3,5,7,8,11],90,134,3,3,'bell','bow','05236430','06351243','75461240','04675746'),
 (59,[0,2,4,6,7,9,11],112,144,4,4,'koto','bell','03240513','31620342','03674263','63417052'),
 (64,[0,2,4,5,7,9,10],124,162,4,4,'flute','koto','03405063','63043504','42024574','47452104'),
 (60,[0,2,3,5,7,8,11],82,148,4,4,'bow','reed','05316540','05140534','07432610','06430541')]
def render(i,battle):
    s.rng=np.random.default_rng(181+i*2+battle)
    voice.cache_clear()
    root,scale,*data=pieces[i]
    bpm,meter,lead,bassline,cell=data[battle::2]
    beat=60/bpm
    N=round(24*meter*beat*SR)
    mix=np.zeros((N,2),np.float32)
    def add(at,wave,vol,pan=0):
        start=round(at*beat*SR)%N
        stereo=wave[:,None]*vol*np.sqrt([1-pan,1+pan])
        k=min(N-start,len(wave))
        mix[start:start+k]+=stereo[:k]
        if k<len(wave):mix[:len(wave)-k]+=stereo[k:]
    def note(at,kind,n,d,v,pan=0):
        pitch=root+12*(n//7)+scale[n%7]
        add(at,voice(kind,pitch,round(d*beat,4)),v,pan)
    tom=drum([105,77,63,113,86,127,57][i],.64)
    deep=drum(59,.63)
    tt=times(.14)
    stick=noise(tt,1120,7100)*np.exp(-tt*38)*fade(tt,.002)
    for bar in range(24):
        t=bar*meter
        r=int(bassline[bar%8])
        thin=8<=bar<12
        last=bar>=16
        note(t,'bass',r-14,meter*.87,.33)
        if not thin:
            add(t,deep,.45 if battle else .24)
            for j in range(meter):
                add(t+j+.5,stick,.063 if battle else .034,.41)
                if j==meter-1 or battle and j==1:add(t+j,tom,.32 if battle else .15,-.32)
                if battle:note(t+j+.5,'bass',r-10,.41,.22)
            if bar%4==3:
                for j in range(3):add(t+meter-.75+j*.25,tom,.14+.07*j,j*.42-.48)
        for k in [0,2,4]:
            note(t,'bow',r+k-7,meter+.25,.117 if not thin else .18,(k-2)*.28)
        for k in range(meter*2):
            if thin and k%2:continue
            arp=([0,4,7,2,4,7,4,2],[0,2,4,7,9,7,4,2],[0,0,4,0,2,0,7,4])[i%3]
            note(t+k/2,'lute' if battle else 'koto',r-7+arp[k],.72,.155 if k%2 else .214,.39*(-1)**k)
        # Answer the opening phrase in a different register before the full ensemble returns.
        pattern=[[0,1.5,2,3],[0,.5,1.5,2.5],[0,.75,1.5,3],[0,1,1.5,2.5]][(i+bar%2+battle)%4]
        if meter==3:pattern=[0,.5,1,2] if battle else [0,1.5,2,2.5]
        if thin:pattern=[0,1.5]
        for j,pos in enumerate(pattern):
            if bar%4==3 and j>1:break
            step=int(cell[(j+4*(bar%2)+(2 if thin else 0))%8])
            n=step+([0,0,2,-1,1,2,0,0][bar%8] if not thin else -5)
            if bar%4==3 and j==1:n=4 if bar%8==3 else 0
            dur=(pattern[j+1] if j+1<len(pattern) else meter)-pos
            if bar%4==3 and j==1:dur=meter-pos
            note(t+pos,lead,n+7,max(.52,dur+.06),.35 if lead!='bow' else .53,-.11)
            if last or battle and not thin:note(t+pos,'bell' if i!=2 else 'lute',n,1.12,.154,.32)
            if battle and j==0:note(t+pos,'reed',n-3,.69,.21,-.5)
    mono=mix.mean(1)
    for channel in range(2):
        t=times(1.45)
        ir=noise(t,280,5900)*np.exp(-4*t)*fade(t,.05)
        wet=fftconvolve(mono,ir/np.linalg.norm(ir))
        mix[:,channel]+=.2*wet[:N]
        mix[:len(wet)-N,channel]+=.2*wet[N:]
        mix[:,channel]+=.09*np.roll(mono,round(beat*SR*(.75 if channel else .5)))
    mix=np.tanh(mix*.225/np.std(mix))*.9
    mix[:64]*=np.linspace(0,1,64)[:,None]
    mix[-64:]*=np.linspace(1,0,64)[:,None]
    name=f'{"boss" if battle else "field"}{i+2}'
    subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac','2','-i','-','-c:a','libmp3lame','-b:a','128k',str(OUT/(name+'.mp3'))],input=mix.astype('<f4').tobytes(),check=True)
    print(name,round(N/SR,2),flush=True)
if __name__=='__main__':
    for i in range(7):
        for battle in range(2): render(i,battle)
