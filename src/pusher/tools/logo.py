# 題字（src/pusher/art/logo.svg と、小さい表示用の logo-small.svg）を組む道具。
# Bevan（OFL）を一定の字間で並べ、2 行まとめて同じ円弧に沿わせる。I の所には提灯が下がる
# 元の書体は https://fonts.google.com の Bevan。使い方：python src/pusher/tools/logo.py <Bevan-Regular.ttf>
import math, os, sys
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','art'); t=TTFont(sys.argv[1]); gs=t.getGlyphSet(); cm=t.getBestCmap(); CH=t['glyf'][cm[ord('E')]].yMax
C,B=146,163            # 中の字と、両端の字の高さ
GAP,SEAM=7,13          # 字間（墨の線 1 本ぶん）と、行間（墨 2 本と金 1 本ぶん）
LW=90                  # 提灯の幅
R=6000; XC=740         # 円弧の半径と中心
Y0=180   # 上の行の基線
f=lambda v:('%.1f'%v).rstrip('0').rstrip('.')
def lerp(a,b,k): return (a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k)
def quads(ch,h):
    """字形を 2 次曲線だけの輪郭の並びにする（基線 y=0、上がマイナス）"""
    p=DecomposingRecordingPen(gs); gs[cm[ord(ch)]].draw(p); k=h/CH; q=lambda a:(a[0]*k,-a[1]*k); cs=[]
    for op,a in p.value:
        a=[q(v) for v in a if v] if a else []
        if op=='moveTo': cs.append([]); st=cur=a[0]
        elif op=='lineTo': cs[-1].append((cur,lerp(cur,a[0],.5),a[0],1)); cur=a[0]
        elif op=='qCurveTo':
            for i in range(len(a)-1):
                e=a[-1] if i==len(a)-2 else lerp(a[i],a[i+1],.5); cs[-1].append((cur,a[i],e,0)); cur=e
        elif op=='closePath' and math.dist(cur,st)>.01: cs[-1].append((cur,lerp(cur,st,.5),st,1))
    return cs
def pt(s,k): return lerp(lerp(s[0],s[1],k),lerp(s[1],s[2],k),k)
def pts(cs): return [pt(s,i/16) for c in cs for s in c for i in range(17)]
def mv(cs,dx,dy=0): return [[tuple((p[0]+dx,p[1]+dy) for p in s[:3])+(s[3],) for s in c] for c in cs]
def need(a,b):
    """b をどれだけ右へ動かせば、a との最短距離が GAP になるか（二分探索）"""
    A,Bp=pts(a),pts(b); lo=max(p[0] for p in A)-min(p[0] for p in Bp)-60; hi=lo+90
    for _ in range(18):
        m=(lo+hi)/2; ok=True
        for p in A:
            for q in Bp:
                if abs(p[1]-q[1])<GAP and p[0]-(q[0]+m)>-GAP and math.hypot(q[0]+m-p[0],q[1]-p[1])<GAP or (abs(p[1]-q[1])<4 and p[0]>q[0]+m): ok=False;break
            if not ok:break
        lo,hi=(lo,m) if ok else (m,hi)
    return hi
def row(w,top):
    out=[];slot=None;prev=None
    for i,ch in enumerate(w):
        if ch=='I':
            r=max(p[0] for p in pts(prev)); slot=r+GAP+LW/2; x0=r+2*GAP+LW; prev=None; continue
        h=B if i in(0,len(w)-1) else C; g=mv(quads(ch,h),0,h if top else 0)
        g=mv(g,need(prev,g)) if prev else mv(g,(x0-min(p[0] for p in pts(g))) if out else 0)
        out.append(g);prev=g
    P=[p for g in out for p in pts(g)]; a,b=min(p[0] for p in P),max(p[0] for p in P); d=XC-(a+b)/2
    return [mv(g,d) for g in out],(slot+d if slot else None),b-a
def bend(p):
    th=(p[0]-XC)/R; r=R+(Y0-p[1]); return (XC+r*math.sin(th),Y0+R-r*math.cos(th))
def dpath(gl):
    s=''
    for g in gl:
        for c in g:
            a=bend(c[0][0]); s+='M%s %s'%(f(a[0]),f(a[1]))
            for q in c:
                # 直線も端・中点・端を通る曲線にして、円弧に沿わせる
                p0,p2=bend(q[0]),bend(q[2]); m=bend(pt(q,.5)); c1=(2*m[0]-(p0[0]+p2[0])/2,2*m[1]-(p0[1]+p2[1])/2)
                dev=math.dist(m,lerp(p0,p2,.5))
                s+=('L%s %s'%(f(p2[0]),f(p2[1]))) if q[3] and dev<.06 else 'Q%s %s %s %s'%(f(c1[0]),f(c1[1]),f(p2[0]),f(p2[1]))
            s+='Z'
    return s
top,cx,w1=row('LUMINA',False); bot,_,w2=row('CASCADE',True)
top=[mv(g,0,Y0) for g in top]; bot=[mv(g,0,Y0+SEAM) for g in bot]
BP=[bend(p) for g in top+bot for p in pts(g)]
print('幅',w1,w2,'灯',cx,'外形 x',min(p[0] for p in BP),max(p[0] for p in BP),'y',min(p[1] for p in BP),max(p[1] for p in BP))
c4,a5=bot[3],bot[4]; print('下の行 C の右端',max(p[0] for p in pts(c4)),'A の左上',min(p[0] for p in pts(a5) if p[1]<Y0+SEAM+20))
# 提灯：J の作り（芯が白く光り、桟は墨）。中心 0、胴の上下を ty..by に合わせる
ty,by=Y0-C+3,Y0-9; hw=LW/2; cw=hw*.58; H=by-ty
body=f'M{f(cx-cw)} {f(ty)}C{f(cx-hw*1.16)} {f(ty+H*.16)} {f(cx-hw*1.16)} {f(by-H*.16)} {f(cx-cw)} {f(by)}H{f(cx+cw)}C{f(cx+hw*1.16)} {f(by-H*.16)} {f(cx+hw*1.16)} {f(ty+H*.16)} {f(cx+cw)} {f(ty)}Z'
cap=lambda y0,y1,a,b:f'M{f(cx-a)} {f(y0)}H{f(cx+a)}L{f(cx+b)} {f(y1)}H{f(cx-b)}Z'
capT=cap(ty-12,ty+1,cw-1,cw+3); capB=cap(by-1,by+11,cw+3,cw-2)
def half(y):
    lo,hi=0,.5; k=min(max((y-ty)/H,0),1)
    for i in range(401):
        u=i/400; yy=(1-u)**3*0+3*(1-u)**2*u*.16+3*(1-u)*u*u*.84+u**3
        if yy>=k: return (1-u)**3*cw+3*(1-u)**2*u*hw*1.16+3*(1-u)*u*u*hw*1.16+u**3*cw
    return cw
ribs=''
for i in range(1,6):
    y=ty+H*i/6; b=(i-3)*2.2; a=half(y-1.6)-.5; c=half(y+1.6)-.5
    ribs+=f'M{f(cx-a)} {f(y-1.6)}Q{f(cx)} {f(y-1.6+b)} {f(cx+a)} {f(y-1.6)}L{f(cx+c)} {f(y+1.6)}Q{f(cx)} {f(y+1.6+b)} {f(cx-c)} {f(y+1.6)}Z'
def el(rx,ry): 
    y=(ty+by)/2;return f'<ellipse cx="{f(cx)}" cy="{f(y)}" rx="{f(rx)}" ry="{f(ry)}"'
def grad(i,x1,y1,x2,y2,st): return f'<linearGradient id="{i}" gradientUnits="userSpaceOnUse" x1="{f(x1)}" y1="{f(y1)}" x2="{f(x2)}" y2="{f(y2)}">'+''.join(f'<stop offset="{o}" stop-color="{c}"/>' for o,c in st)+'</linearGradient>'
FACE=[(0,'#fffef7'),(.18,'#fbf0d1'),(.47,'#e7c374'),(.51,'#fffbe8'),(.55,'#c6852a'),(.84,'#efd07d'),(1,'#fff4cc')]
def svg(name,small=False):
    w=(30,14,8) if small else (27,16.2,6.8)
    d=grad('r',0,20,0,380,[(0,'#fff6c4'),(.22,'#f5c445'),(.5,'#c98416'),(.54,'#ffe885'),(.85,'#d48e1c'),(1,'#ffd96a')])
    F=[(0,'#fffef7'),(1,'#f3d588')] if small else FACE
    d+=grad('t',0,Y0-C,0,Y0+6,F)+grad('b',0,Y0+SEAM,0,Y0+SEAM+C+8,F)
    d+=grad('v',cx-hw,0,cx+hw,0,[(0,'#96190c'),(.25,'#d8371f'),(.5,'#f25529'),(.75,'#d8371f'),(1,'#96190c')])
    d+=grad('g',0,ty,0,by,[(0,'#ffd25a'),(.5,'#ff9e22'),(1,'#f07818')])+grad('k',cx-cw,0,cx+cw,0,[(0,'#b87914'),(.35,'#ffe98a'),(.65,'#f2bc38'),(1,'#a86b10')])
    d+=f'<g id="s"><path id="u" d="{dpath(top)}"/><path id="l" d="{dpath(bot)}"/><path d="{body}{capT}{capB}"/></g>'
    s='<svg xmlns="http://www.w3.org/2000/svg" viewBox="200 0 1086 400" width="1086" height="400"><title>LUMINA CASCADE</title><defs>'+d+'</defs>'
    s+=f'<path fill="#17130f" d="M{f(cx-5)} 0H{f(cx+5)}V{f(ty)}H{f(cx-5)}Z"/>'
    s+='<g stroke-linejoin="round">'
    if not small: s+=f'<use href="#s" y="7" fill="#080e22" stroke="#080e22" stroke-width="{w[0]}"/>'
    for c,k in(('#17130f',w[0]),('url(#r)',w[1]),('#241308',w[2])):
        if small and c=='url(#r)': continue
        s+=f'<use href="#s" fill="{c}" stroke="{c}" stroke-width="{k}"/>'
    s+='</g><use href="#u" fill="url(#t)"/><use href="#l" fill="url(#b)"/>'
    s+=f'<path fill="#cfa03c" d="M{f(cx-2)} 0H{f(cx+2)}V{f(ty-12)}H{f(cx-2)}Z"/><path fill="url(#v)" d="{body}"/>'
    s+=el(hw*.48,H*.42)+' fill="url(#g)"/>'+el(hw*.3,H*.33)+' fill="#fffbe6"/>'
    if not small: s+=f'<path fill="#17130f" d="{ribs}"/>'
    s+=f'<path fill="#17130f" d="{capT}{capB}"/><path fill="url(#k)" d="{cap(ty-2,ty+3,cw+3,cw+3)}{cap(by-3,by+2,cw+3,cw+3)}"/></svg>'
    open(f'{OUT}/{name}.svg','w',encoding='utf8').write(s); print(name,len(s))
svg('logo');svg('logo-small',small=True)
