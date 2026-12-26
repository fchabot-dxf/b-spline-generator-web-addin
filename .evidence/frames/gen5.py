import math, numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
exec(open('gen4.py',encoding='utf-8').read().split("ps=[")[0])
def diamond(neck, bulge):
    m=Image.new('L',(W,H),0); d=ImageDraw.Draw(m)
    top=(cx,40); mid_y=300; half=218; low_y=520   # card diamond: points top / sides, lower point hidden in the foot
    def side(p,q,n=40):
        out=[]
        for t in np.linspace(0,1,n):
            x=p[0]+(q[0]-p[0])*t; y=p[1]+(q[1]-p[1])*t
            # pinch the sides inward (card-diamond curve): offset toward the centre line
            k=bulge*math.sin(math.pi*t); dx=(cx-x); out.append((x+dx*k*0.25, y))
        return out
    R=(cx+half,mid_y); L=(cx-half,mid_y); B=(cx,low_y)
    pts=side(top,R)+side(R,B)[1:]+side(B,L)[1:]+side(L,top)[1:]
    d.polygon(pts,fill=255)
    ftop=low_y-80; bot=H-30; foot=[]
    for t in np.linspace(0,1,60): foot.append((cx+neck+(228-neck)*t**2.2, ftop+(bot-ftop)*t))
    foot+=[(2*cx-p[0],p[1]) for p in reversed(foot)]; d.polygon(foot,fill=255)
    return m
ds=[panel(diamond(80,0.0),'D1  Carreau droit','côtés droits, pied comme le pique'),panel(diamond(80,0.55),'D2  Carreau de carte','côtés légèrement creusés'),panel(diamond(105,0.55),'D3  Tige plus épaisse','côtés creusés')]
out=Image.new('RGB',(ds[0].width*3+40,ds[0].height),'white')
for i,p in enumerate(ds): out.paste(p,(i*(p.width+20),0))
out.save('diamond.png'); print(out.size)
