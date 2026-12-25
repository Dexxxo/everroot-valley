# Minimal pixel icon generator: flat shapes + automatic 1px outline.
from PIL import Image
import math, os, sys
OUT=sys.argv[1]
P=dict(o=(42,34,51,255), w=(246,240,226,255), y=(242,193,78,255), Y=(214,150,40,255), r=(217,83,79,255),
 g=(106,168,79,255), G=(63,125,58,255), b=(74,144,217,255), B=(159,211,240,255), p=(155,106,214,255),
 n=(160,105,59,255), N=(110,70,40,255), s=(170,176,184,255), k=(235,140,176,255), a=(232,133,58,255), d=(90,90,110,255),
 c=(120,78,44,255), C=(92,58,32,255), t=(0,0,0,0))
class I:
    def __init__(s,W=16,H=16): s.W,s.H=W,H; s.px=[[None]*W for _ in range(H)]
    def set(s,x,y,c):
        if 0<=x<s.W and 0<=y<s.H: s.px[y][x]=c
    def rect(s,x0,y0,x1,y1,c):
        for y in range(y0,y1+1):
            for x in range(x0,x1+1): s.set(x,y,c)
    def disc(s,cx,cy,r,c):
        for y in range(s.H):
            for x in range(s.W):
                if (x+.5-cx)**2+(y+.5-cy)**2<=r*r: s.set(x,y,c)
    def ring(s,cx,cy,r0,r1,c):
        for y in range(s.H):
            for x in range(s.W):
                d=math.hypot(x+.5-cx,y+.5-cy)
                if r0<=d<=r1: s.set(x,y,c)
    def poly(s,pts,c):
        n=len(pts)
        for y in range(s.H):
            for x in range(s.W):
                px,py=x+.5,y+.5; ins=False; j=n-1
                for i in range(n):
                    xi,yi=pts[i]; xj,yj=pts[j]
                    if (yi>py)!=(yj>py) and px<(xj-xi)*(py-yi)/(yj-yi+1e-9)+xi: ins=not ins
                    j=i
                if ins: s.set(x,y,c)
    def line(s,x0,y0,x1,y1,c,w=1):
        n=int(max(abs(x1-x0),abs(y1-y0))*2)+1
        for i in range(n+1):
            x=x0+(x1-x0)*i/n; y=y0+(y1-y0)*i/n
            for dx in range(w):
                for dy in range(w): s.set(int(round(x))+dx,int(round(y))+dy,c)
    def bmp(s,x0,y0,rows,c=None):
        for j,row in enumerate(rows):
            for i,ch in enumerate(row):
                if ch!='.': s.set(x0+i,y0+j,c or ch)
    def img(s,outline=True):
        im=Image.new('RGBA',(s.W,s.H),(0,0,0,0)); pix=im.load()
        fill=[[s.px[y][x] for x in range(s.W)] for y in range(s.H)]
        for y in range(s.H):
            for x in range(s.W):
                c=fill[y][x]
                if c: pix[x,y]=P[c]
                elif outline:
                    for dx,dy in ((1,0),(-1,0),(0,1),(0,-1)):
                        xx,yy=x+dx,y+dy
                        if 0<=xx<s.W and 0<=yy<s.H and fill[yy][xx] and fill[yy][xx]!='o': pix[x,y]=P['o']; break
        return im
def sheet(icons,fw,fh,scale=1):
    im=Image.new('RGBA',(fw*len(icons),fh),(0,0,0,0))
    for i,ic in enumerate(icons):
        g=ic if isinstance(ic,Image.Image) else ic.img()
        if scale!=1: g=g.resize((g.width*scale,g.height*scale),Image.NEAREST)
        im.paste(g,(i*fw+(fw-g.width)//2,(fh-g.height)//2),g)
    return im
# ---------- primitives -----------
def heart(i,c='r',ox=0,oy=0):
    i.disc(5.5+ox,6+oy,2.6,c); i.disc(10.5+ox,6+oy,2.6,c); i.poly([(3+ox,7+oy),(13+ox,7+oy),(8+ox,13+oy)],c)
def bolt(i,c='y'):
    i.poly([(9,1.5),(4,9),(7.5,9),(6,14.5),(12,6.5),(8.5,6.5),(10.5,1.5)],c)
def diamond(i,c='p'):
    i.poly([(8,1.5),(13,7),(8,14.5),(3,7)],c); i.line(8,3,8,12,'w')
def star(i,c='y',cx=8,cy=8,R=6.5,r=2.8):
    pts=[]
    for k in range(10):
        a=-math.pi/2+k*math.pi/5; rr=R if k%2==0 else r; pts.append((cx+rr*math.cos(a),cy+rr*math.sin(a)))
    i.poly(pts,c)
def sun(i,c='y'):
    i.disc(8,8,3.6,c)
    for k in range(8):
        a=k*math.pi/4; i.set(int(8+6*math.cos(a)),int(8+6*math.sin(a)),c); i.set(int(8+5.2*math.cos(a)),int(8+5.2*math.sin(a)),c)
def cloud(i,c='w',oy=0):
    i.disc(6,8+oy,3,c); i.disc(10,7+oy,3.5,c); i.rect(3,8+oy,13,10+oy,c)
def leaf(i,c='a'):
    i.poly([(3,13),(4,6),(8,2),(13,3),(12,8),(8,12)],c); i.line(4,12,11,4,'N' if c!='g' else 'G')
def flower(i,pet='k',mid='y'):
    for k in range(5):
        a=-math.pi/2+k*2*math.pi/5; i.disc(8+3.8*math.cos(a),8+3.8*math.sin(a),2.4,pet)
    i.disc(8,8,1.8,mid)
def snowflake(i,c='B'):
    for k in range(3):
        a=k*math.pi/3; i.line(8-6*math.cos(a),8-6*math.sin(a),8+6*math.cos(a),8+6*math.sin(a),c)
    i.disc(8,8,1.2,c)
def bubble(i,c='w'):
    i.rect(2,2,13,10,c); i.set(2,2,None); i.set(13,2,None); i.set(2,10,None); i.set(13,10,None)
    i.poly([(5,10),(9,10),(5.5,13.5)],c)
def shield(i,c='b'):
    i.poly([(3,2.5),(13,2.5),(13,8),(8,14),(3,8)],c); i.line(8,4,8,11,'B')
def sprout(i):
    i.line(8,13,8,7,'G'); i.poly([(8,8),(3,5),(4,3),(8,6)],'g'); i.poly([(8,7),(13,3),(12,1.5),(8,5)],'g')
    i.rect(5,13,11,14,'n')
def clover(i):
    for dx,dy in ((-2.8,-2.8),(2.8,-2.8),(-2.8,2.8),(2.8,2.8)): i.disc(8+dx,7+dy,2.3,'g')
    i.disc(8,7,1.2,'G'); i.line(8,9,11,14,'G')
def hammer(i):
    i.line(3,13,9,7,'n',2); i.poly([(6.5,5),(10,1.5),(14.5,6),(11,9.5)],'s'); i.line(9,4,12,7,'d')
def env(i):
    i.rect(2,4,13,12,'w'); i.line(2,4,8,9,'d'); i.line(13,4,8,9,'d')
def gift(i):
    i.rect(2,6,13,13,'r'); i.rect(1,4,14,6,'r'); i.rect(7,4,8,13,'y'); i.disc(6,3,1.6,'y'); i.disc(10,3,1.6,'y')
def coin(i):
    i.disc(8,8,6,'y'); i.ring(8,8,3.4,4.4,'Y')
def pine(i):
    i.poly([(8,1.5),(13,8),(10,8),(14,12.5),(2,12.5),(6,8),(3,8)],'G'); i.rect(7,12,8,14,'n')
def house(i,body='w',roof='r'):
    i.poly([(1.5,8),(8,2),(14.5,8)],roof); i.rect(3,8,12,14,body); i.rect(7,10,8,14,'n')
def gear(i,c='s'):
    for k in range(8):
        a=k*math.pi/4; i.disc(8+5.5*math.cos(a),8+5.5*math.sin(a),1.5,c)
    i.disc(8,8,5,c); i.disc(8,8,1.8,None)
def book(i):
    i.rect(3,2,12,14,'n'); i.rect(4,3,11,13,'w'); i.rect(3,2,5,14,'N'); i.line(7,6,10,6,'d'); i.line(7,8,10,8,'d')
def bag(i):
    i.ring(8,5,2,3,'N'); i.poly([(3,6),(13,6),(14,14),(2,14)],'n'); i.rect(6,8,9,10,'y')
def mapi(i):
    i.poly([(1.5,3),(5.5,2),(10.5,4),(14.5,3),(14.5,13),(10.5,14),(5.5,12),(1.5,13)],'w'); i.line(5,3,5,12,'s'); i.line(10,4,10,13,'s'); i.line(3,10,8,7,'g'); i.line(8,7,13,9,'b')
def arrows4(i,c='y'):
    i.rect(7,3,8,12,c); i.rect(3,7,12,8,c)
    i.poly([(8,0.5),(11,4),(5,4)],c); i.poly([(8,15.5),(11,12),(5,12)],c); i.poly([(0.5,8),(4,5),(4,11)],c); i.poly([(15.5,8),(12,5),(12,11)],c)
def rotate(i,c='y'):
    i.ring(8,8.5,3.4,5.4,c)
    for y in range(0,8):
        for x in range(8,16): i.set(x,y,None)
    i.poly([(8,0.5),(12.5,4.5),(8,8)],c)
def xmark(i,c='r'):
    i.line(3,3,12,12,c,2); i.line(12,3,3,12,c,2)
def plus(i,c='g'):
    i.rect(6,2,9,13,c); i.rect(2,6,13,9,c)
def chair(i):
    i.rect(4,2,6,13,'n'); i.rect(4,8,12,9,'n'); i.rect(11,8,12,13,'n'); i.rect(4,2,11,3,'n')
def floor(i):
    i.rect(1,3,14,13,'n'); i.line(1,6,14,6,'N'); i.line(1,10,14,10,'N'); i.line(6,3,6,6,'N'); i.line(10,6,10,10,'N'); i.line(5,10,5,13,'N')
def wallpaper(i):
    i.rect(2,1,13,14,'w')
    for (x,y) in ((5,4),(10,6),(5,9),(10,12)): i.disc(x+.5,y+.5,1.4,'k')
def hourglass(i):
    i.rect(3,1,12,2,'n'); i.rect(3,13,12,14,'n'); i.poly([(4,3),(11,3),(8,8),(11,13),(4,13),(7,8)],'w'); i.poly([(5.5,11),(9.5,11),(10.5,12.5),(4.5,12.5)],'y'); i.poly([(5,4),(10,4),(8,6)],'y')
def ear(i,c='b'):
    i.disc(3.5,8,2.2,'w')
    for r0 in (4.6,8.0):
        i.ring(3.5,8,r0,r0+1.2,c)
    for y in range(16):
        for x in range(16):
            if x<5 and (x+.5-3.5)**2+(y+.5-8)**2>5: i.set(x,y,None)
def quote(i):
    bubble(i,'w'); i.disc(6,5,1.8,'y'); i.poly([(4.5,5.5),(7.5,5.5),(5,9)],'y'); i.disc(10,5,1.8,'y'); i.poly([(8.5,5.5),(11.5,5.5),(9,9)],'y')
def people(i):
    i.disc(5.5,5,2.4,'a'); i.poly([(1.5,14),(2.5,9),(8.5,9),(9.5,14)],'b'); i.disc(10.5,4.5,2.4,'a'); i.poly([(7,14),(8,8.5),(13,8.5),(14.5,14)],'g')
def field(i):
    i.rect(1,5,14,14,'n')
    for x in (3,7,11):
        for y in (7,10,13): i.set(x,y,'g'); i.set(x+1,y,'g')
    sproutmini=None
    i.line(8,5,8,2,'G'); i.set(7,2,'g'); i.set(9,1,'g')
def scales(i):
    i.rect(7,2,8,13,'Y'); i.rect(3,13,12,14,'Y'); i.rect(2,4,13,4,'Y')
    i.poly([(0.5,8),(5.5,8),(4.5,10),(1.5,10)],'y'); i.poly([(10.5,8),(15.5,8),(14.5,10),(11.5,10)],'y'); i.line(1,8,3,4,'Y'); i.line(14,8,12,4,'Y')
def rune(i):
    i.poly([(8,1.5),(13.5,8),(8,14.5),(2.5,8)],'b'); i.line(8,4,8,12,'w'); i.line(6,6,8,8,'w'); i.line(10,9,8,11,'w')
def flame(i):
    i.poly([(8,1.5),(12.5,8),(11.5,12.5),(8,14.5),(4.5,12.5),(3.5,8)],'a'); i.poly([(8,6),(10.5,10),(8,13),(5.5,10)],'y')
def rings(i):
    i.disc(8,8,1.6,'k'); i.ring(8,8,3.4,4.4,'k'); i.ring(8,8,5.8,6.8,'k')
def door(i):
    i.rect(4,1,11,14,'n'); i.rect(5,2,10,14,'c'); i.set(9,8,'y')
def dot(i):
    i.disc(8,8,3.5,'y')
def broken_heart(i):
    heart(i,'r'); i.line(8,4,7,7,None); i.line(7,7,9,9,None); i.line(9,9,8,13,None)
def thought(i):
    i.disc(9,6,4.2,'w'); i.disc(5.5,7,3,'w'); i.disc(4,12,1.5,'w'); i.disc(2,14.2,.9,'w')
def exclaim(i,c='y'):
    i.rect(6,1,9,9,c); i.rect(6,11,9,14,c)
def dollar(i):
    coin(i); i.rect(7,4,8,11,'Y'); i.rect(6,5,9,5,'Y'); i.rect(6,10,9,10,'Y'); i.rect(6,7,9,8,'Y')
def bond(i):
    i.ring(8,8,5.8,7,'k'); heart(i,'r') 
# glyphs for emote bubbles (small bitmaps inside bubble area 2..13 x 2..10)
SMILE=["..........","..o....o..","..........",".o......o.","..oooooo.."]
EXC=["oo","oo","oo","..","oo"]
QM=[".ooo.","o...o","...o.","..o..",".....","..o.."]
ANG=["o...o",".o.o.","..o..",".o.o.","o...o"]
DOTS=["o.o.o"]
NOTE=["..oo","..oo","..o.","..o.","ooo.","oo.."]
def emote(kind):
    i=I(); bubble(i)
    if kind=='joy': i.bmp(3,3,SMILE,'o')
    elif kind=='heart':
        i.disc(6.5,5,1.6,'r'); i.disc(9.5,5,1.6,'r'); i.poly([(4.5,5.5),(11.5,5.5),(8,9.5)],'r')
    elif kind=='surprise': i.bmp(7,3,EXC,'y'); i.bmp(7,3,EXC,'a')
    elif kind=='question': i.bmp(6,3,QM,'b')
    elif kind=='angry': i.bmp(6,3,ANG,'r')
    elif kind=='sad': i.poly([(8,2.5),(10.5,7),(8,9.5),(5.5,7)],'b')
    elif kind=='dots': i.bmp(6,6,DOTS,'d')
    elif kind=='note': i.bmp(6,3,NOTE,'p')
    return i
def interact(f):
    i=I(); bubble(i); i.disc(8,6,2.4,'y'); im=i.img(); oy=[0,-1,-1,0][f]
    out=Image.new('RGBA',(16,16),(0,0,0,0)); out.paste(im,(0,oy+1),im); return out
def mk(fn):
    i=I(); fn(i); return i
def quality(k):
    i=I(8,8)
    if k==0: return i
    c={1:'s',2:'y',3:'p'}[k]
    pts=[]
    for j in range(10):
        a=-math.pi/2+j*math.pi/5; rr=3.6 if j%2==0 else 1.5; pts.append((4+rr*math.cos(a),4.2+rr*math.sin(a)))
    i.poly(pts,c); return i
def checkbox(done):
    i=I(); i.rect(2,2,13,13,'w')
    if done: i.line(4,8,7,11,'g',2); i.line(7,11,12,4,'g',2)
    return i
def menu_button(fn):
    g=mk(fn).img().resize((32,32),Image.NEAREST)
    im=Image.new('RGBA',(48,48),(0,0,0,0))
    from PIL import ImageDraw
    d=ImageDraw.Draw(im); d.rounded_rectangle((1,1,46,46),8,fill=P['o']); d.rounded_rectangle((3,3,44,44),7,fill=P['c']); d.rounded_rectangle((3,40,44,44),3,fill=P['C'])
    im.paste(g,(8,7),g); return im
os.makedirs(OUT,exist_ok=True)
S={}
S['icon_effects']=sheet([mk(lambda i:(i.poly([(2,3),(7,8),(2,13)],'y'),i.poly([(8,3),(13,8),(8,13)],'y'))),mk(clover),mk(hammer),mk(lambda i:(bolt(i,'g'))),mk(shield),mk(lambda i:(heart(i,'r',-1,1),i.rect(11,0,13,6,'g'),i.rect(9,2,15,4,'g'))),mk(diamond),mk(lambda i:(star(i,'p',R=7,r=2))),mk(star)],16,16)
S['icon_weather']=sheet([mk(sun),mk(cloud),mk(lambda i:(cloud(i,'w',-2),[i.line(x,11,x-1,14,'b') for x in (5,8,11)])),mk(lambda i:(cloud(i,'d',-2),i.poly([(9,8),(6,12),(8,12),(7,15.5),(11,10.5),(9,10.5),(10,8)],'y'))),mk(lambda i:(i.line(1,5,10,5,'B'),i.line(3,8,14,8,'B'),i.line(1,11,9,11,'B'),i.ring(10,3.5,1,2,'B'))),mk(lambda i:(cloud(i,'w',-2),[i.set(x,y,'B') for x,y in ((4,12),(8,13),(12,12),(6,15),(10,15)) ],[i.set(x+1,y,'B') for x,y in ((4,12),(8,13),(12,12))])),mk(lambda i:(i.poly([(3,13),(4,7),(8,3),(13,2),(12,7),(8,11)],'k'),i.disc(11,11,2,'k')))],16,16)
S['icon_season']=sheet([mk(flower),mk(lambda i:(flower(i,'y','n'))),mk(leaf),mk(snowflake)],16,16)
S['icon_stat']=sheet([mk(heart),mk(bolt),mk(diamond)],16,16)
S['icon_interact']=sheet([interact(f) for f in range(4)],16,16)
S['icon_coin']=sheet([mk(coin)],16,16)
S['quest_check']=sheet([checkbox(False),checkbox(True)],16,16)
S['emote_bubbles']=sheet([emote(k) for k in ['joy','heart','surprise','question','angry','sad','dots','note']],16,16)
S['quality_marks']=sheet([quality(k) for k in range(4)],8,8)
S['build_toolbar_icons']=sheet([mk(lambda i:(i.rect(2,1,4,13,'n'),i.rect(2,7,9,8,'n'),i.rect(8,8,9,13,'n'),i.rect(9,10,14,11,'g'),i.rect(11,8,12,13,'g'))),mk(arrows4),mk(rotate),mk(xmark),mk(floor),mk(wallpaper)],32,32,scale=2)
mb=[menu_button(f) for f in (bag,book,mapi,house,gear)]
S['hud_menu_buttons']=sheet(mb,48,48)
markers=[('advice',sprout),('deal',dollar),('anecdote',quote),('note',env),('listen',ear),('waits',hourglass),('hurt',broken_heart),('quest',exclaim),('new',dot),('inspect',thought),('gift',gift),('guest',door),('path_earth',field),('path_forest',pine),('path_craft',hammer),('path_people',people),('path_trade',scales),('magic_grow',lambda i:leaf(i,'g')),('magic_remember',rune),('magic_keep',flame),('magic_hear',rings),('bond',bond)]
S['icon_markers']=sheet([mk(f) for _,f in markers],16,16)
for k,v in S.items(): v.save(os.path.join(OUT,k+'.png'))
open(os.path.join(OUT,'markers.txt'),'w').write('\n'.join(n for n,_ in markers))
# preview
from PIL import ImageDraw
rows=list(S.items()); sc=4
W=max(v.width for _,v in rows)*sc+20; H=sum(v.height*sc+26 for _,v in rows)+10
pv=Image.new('RGBA',(W,H),(250,246,236,255)); d=ImageDraw.Draw(pv); y=8
for k,v in rows:
    d.text((10,y),k,fill=(60,50,60,255)); y+=14
    j=v.resize((v.width*sc,v.height*sc),Image.NEAREST); pv.paste(j,(10,y),j); y+=j.height+12
pv.save(os.path.join(OUT,'_preview.png'))
print('ok')
