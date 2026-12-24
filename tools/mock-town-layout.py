import math, random, json
from PIL import Image, ImageDraw, ImageFont
R='/home/claude/everroot-valley/public/'
random.seed(7)
W,H,T=84,56,16
ts=Image.open(R+'assets/tiles/farm_tileset.png').convert('RGBA')
def tile(i): return ts.crop(((i%16)*16,(i//16)*16,(i%16)*16+16,(i//16)*16+16))
GR=[0,1,2,0,1,0]
ground=[[random.choice(GR) for x in range(W)] for y in range(H)]
water=set(); stone=set(); dirt=set(); bridge=set(); tilled=set(); forest=set()
def line(pts,w,s):
    for (x0,y0),(x1,y1) in zip(pts,pts[1:]):
        n=int(max(abs(x1-x0),abs(y1-y0))*3)+1
        for i in range(n+1):
            t=i/n; x=x0+(x1-x0)*t; y=y0+(y1-y0)*t
            for dx in range(-w//2+1,w//2+1+(w%2==0)-1+1):
                for dy in range(-w//2+1,w//2+1+(w%2==0)-1+1):
                    xx,yy=int(round(x))+dx,int(round(y))+dy
                    if 0<=xx<W and 0<=yy<H: s.add((xx,yy))
def blob(cx,cy,rx,ry,s,j=0.0):
    for y in range(H):
        for x in range(W):
            a=math.atan2(y-cy,x-cx); r=1+j*math.sin(a*3+1.3)
            if ((x-cx)/(rx*r))**2+((y-cy)/(ry*r))**2<=1: s.add((x,y))
# river (bottom) meander
for x in range(W):
    yc=50+1.6*math.sin(x/7.0)
    for y in range(int(yc)-1,int(yc)+3):
        if 0<=y<H: water.add((x,y))
blob(8,36,3.2,2.2,water,0.15)
# creek from north to river
line([(38,0),(35,5),(29,10),(24,14),(22,20),(23,28),(21,36),(18,43),(16,49)],2,water)
# forest areas
for y in range(H):
    for x in range(W):
        if y<2 and not (33<=x<=44): forest.add((x,y))
        if x<16 and y>40 and (x+y*0.7)<40+random.random()*3: forest.add((x,y))
for (x,y) in list(forest):
    if (x,y) in water: forest.discard((x,y))
# roads
line([(10,19),(16,19),(22,19),(28,19),(33,20),(39,24)],2,dirt)          # farm road
line([(43,20),(42,15),(41,10),(43,7)],2,dirt)                           # north trail to mill
line([(53,27),(60,27),(67,28),(74,27),(83,28)],2,dirt)                  # east road
# town stone streets
blob(46,27,8,5.2,stone,0.18)                                            # plaza
line([(40,30),(38,34),(38,38)],2,stone)                                 # lane of the two 12s
line([(48,32),(49,37),(47,43),(47,48)],2,stone)                         # south lane to bridge
line([(52,31),(56,34)],2,stone); line([(56,34),(60,37)],2,stone)       # to cafe & salon
line([(52,24),(56,21)],2,stone)                                         # up to Arden rise
line([(36,20),(36,18)],2,stone)                                         # shop porch
for x,y in list(dirt):
    if (x,y) in water: bridge.add((x,y))
for x,y in list(stone):
    if (x,y) in water: bridge.add((x,y))
for y in range(48,H):
    for x in (46,47,48):
        if (x,y) in water: bridge.add((x,y))
# farm tilled field
for y in range(22,29):
    for x in range(3,15):
        if (y%2==0): tilled.add((x,y))
img=Image.new('RGBA',(W*T,H*T))
def put(i,x,y): img.alpha_composite(tile(i),(x*T,y*T))
for y in range(H):
    for x in range(W):
        put(ground[y][x],x,y)
for (x,y) in water:
    deep=all(((x+dx,y+dy) in water) for dx,dy in ((1,0),(-1,0),(0,1),(0,-1)))
    put(8 if deep else 9,x,y)
for (x,y) in water:
    for dx,dy in ((1,0),(-1,0),(0,1),(0,-1)):
        n=(x+dx,y+dy)
        if n not in water and 0<=n[0]<W and 0<=n[1]<H and n not in stone and n not in dirt and random.random()<0.35:
            put(random.choice([29,10]),*n)
for (x,y) in forest: put(20 if random.random()<0.6 else 21,x,y)
def auto(s,base):
    for (x,y) in s:
        if (x,y) in water: continue
        m=((x,y-1) in s)|(((x+1,y) in s)<<1)|(((x,y+1) in s)<<2)|(((x-1,y) in s)<<3)
        put(base+m,x,y)
auto(dirt,48); auto(stone,32)
for (x,y) in bridge: put(23,x,y)
for (x,y) in tilled: put(24,x,y)
taken=water|stone|dirt|forest|bridge|tilled
def ov(i,x,y):
    if (x,y) not in taken and 0<=x<W and 0<=y<H: put(i,x,y)
for _ in range(260):
    x,y=random.randrange(W),random.randrange(3,48)
    near=any(((x+dx,y+dy) in stone or (x+dx,y+dy) in dirt) for dx in (-2,-1,0,1,2) for dy in (-2,-1,0,1,2))
    if near and random.random()<0.55: ov(random.choice([13,14,15,26]),x,y)
    elif random.random()<0.25: ov(random.choice([11,27,13]),x,y)
# farm field fence
for x in range(2,16): ov(16,x,21); ov(16,x,29)
for y in range(22,29): ov(17,2,y); ov(17,15,y)
for x,y in [(2,21),(15,21),(2,29),(15,29)]: ov(18,x,y)
# Thomas garden between house and shop
for y in (14,15):
    for x in range(34,40): tilled.add((x,y)); put(24,x,y)
for x in range(33,41): ov(16,x,16)
# Renar yard fence
for x in range(71,84): ov(16,x,33); ov(16,x,40)
for y in range(34,40): ov(17,71,y)
ov(18,71,33); ov(18,71,40)
# hedge row along farm road
for x in range(3,9): ov(11,x,17)
# sprites
A={a['id']:a for a in json.load(open(R+'data/assets.json'))['assets']}
cache={}
def spr(aid,frame=0):
    a=A[aid]; im=cache.get(a['path']) or Image.open(R+a['path']).convert('RGBA'); cache[a['path']]=im
    fw=a.get('frameWidth') or im.width; fh=a.get('frameHeight') or im.height
    return im.crop((frame*fw,0,frame*fw+fw,fh))
objs=[]
def obj(aid,px,py,frame=0): objs.append((py,'s',aid,px,py,frame))
def box(label,px,py,w,h): objs.append((py,'b',label,px,py,(w,h)))
# farm
obj('building.house_old',9*T,17*T)
obj('decor.farm_well',16*T,22*T)
# forge (placeholder) + dungeon
box('кузня',19*T,18*T,88,64)
box('вход вниз',13*T,16*T,40,32)
box('теплица (разрушена)',8*T,11*T,96,56)
box('участок у дороги',18*T+8,27*T,56,44)
box('кладбище',67*T,10*T,112,64)
box('склад Ренара (если староста)',62*T,46*T,96,48)
# Thomas shop + house behind
obj('building.shop.seasonal',36*T,19*T)
obj('building.house_thomas.seasonal',38*T,13*T)
obj('decor.town_seed_crates',40*T,19*T+4)
# townhall north of plaza
obj('building.townhall.seasonal',46*T,21*T)
# arden on the rise NE
obj('building.jeweler.seasonal',59*T,21*T)
obj('decor.easel',53*T,26*T)
# plaza props
obj('decor.garden_fountain',46*T,30*T)
obj('decor.garden_bench',41*T,26*T); obj('decor.garden_bench',50*T,31*T)
obj('decor.town_notice_board',43*T,31*T+8)
obj('decor.garden_lantern',39*T,24*T); obj('decor.garden_lantern',53*T,30*T)
obj('decor.garden_flowerbed',45*T,24*T)
# cafe, salon
box('кофейня',57*T,34*T,96,72); box('салон',63*T,38*T,80,64)
# bar on east road
box('бар «Колокольчик»',68*T,26*T,112,80)
# station, renar yard
box('дилижанс',78*T,26*T,72,56); box('двор Ренара',77*T,38*T,112,80)
# houses 12 facing across lane
obj('building.house_village_a.seasonal',34*T,37*T); obj('building.house_village_b.seasonal',43*T,40*T)
# mill
box('мельница',45*T,6*T,72,72)
# trees & bushes
trees=[('veg.tree_oak',12,12),('veg.tree_pine',13,8),('veg.tree_blossom',26,24),('veg.seasonal.oak_broad',52,17),('veg.tree_pine',47,12),
('veg.tree_oak',62,15),('veg.seasonal.spruce_full',70,18),('veg.tree_blossom',39,33),('veg.tree_oak',52,40),('veg.seasonal.orchard_apple',29,33),
('veg.tree_pine',33,44),('veg.seasonal.oak_broad',54,44),('veg.tree_oak',70,44),('veg.tree_blossom',72,33),('veg.tree_pine',82,20),
('veg.seasonal.spruce_full',35,8),('veg.tree_oak',5,36),('veg.tree_pine',10,33),('veg.tree_oak',80,46),('veg.tree_blossom',24,40),('veg.tree_pine',57,9),('veg.tree_oak',28,4)]
for a_,x,y in trees: obj(a_,x*T,y*T)
for x,y in [(18,24),(38,21),(55,24),(64,29),(30,38),(50,45),(24,30)]: obj('veg.bush',x*T,y*T)
# forest features
box('Круг корней',8*T,47*T,64,40); box('уступ',18*T,44*T,40,24)
objs.sort(key=lambda o:o[0])
labels=[]
for o in objs:
    if o[1]=='s':
        _,_,aid,px,py,fr=o; im=spr(aid,fr); img.alpha_composite(im,(int(px-im.width/2),int(py-im.height)))
    else:
        _,_,lab,px,py,(w,h)=o
        lay=Image.new('RGBA',(w,h),(0,0,0,0)); d=ImageDraw.Draw(lay)
        d.rectangle((0,0,w-1,h-1),fill=(196,150,110,150),outline=(90,60,40,255))
        for i in range(0,w+h,8): d.line((i,0,i-h,h),fill=(90,60,40,60))
        img.alpha_composite(lay,(int(px-w/2),int(py-h)))
# scale and labels
S=2
big=img.resize((W*T*S,H*T*S),Image.NEAREST)
d=ImageDraw.Draw(big)
F=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',19)
def tag(t,px,py):
    x,y=px*S,py*S; tw=d.textlength(t,font=F)
    d.rounded_rectangle((x-tw/2-7,y-13,x+tw/2+7,y+13),6,fill=(255,250,238,230),outline=(90,70,50,255))
    d.text((x-tw/2,y-11),t,fill=(50,40,30),font=F)
for t,x,y in [('ферма героя',3*T+8,15*T),('поля',9*T,30*T),('кузня',19*T,13*T),('лавка Томаса',36*T,20*T+10),('дом Томаса',38*T,5*T),
('ратуша',46*T,11*T),('Ардены (окно на мольберт)',59*T,11*T),('мольберт',53*T,27*T+4),('площадь',46*T,32*T),('кофейня',57*T,35*T+6),
('салон Тианы',63*T,39*T+6),('бар «Колокольчик»',68*T,27*T+6),('дилижанс',78*T,22*T),('двор Ренара',77*T,39*T+6),('дома 12',38*T,42*T),
('мельница',45*T,7*T+4),('Зимородкова речка',23*T,33*T),('река',62*T,53*T),('мост',47*T,47*T),('Южный лес',7*T,42*T),('Круг корней',8*T,48*T+6),('уступ',18*T,45*T+4),
('→ Валемонт',80*T,30*T),('пруд',8*T,40*T),('теплица',8*T,4*T),('вход вниз',13*T,12*T+4),('мастерская Селин (финал)',18*T,31*T),('кладбище',67*T,11*T+6),('склад (если Ренар — староста)',62*T,47*T+6),('↓ побережье',47*T,55*T)]:
    tag(t,x,y)
big.convert('RGB').save('/home/claude/scratch/townmock/everwood_layout_mock.png')
img.convert('RGB').save('/home/claude/scratch/townmock/everwood_layout_mock_clean.png')
print(big.size)
