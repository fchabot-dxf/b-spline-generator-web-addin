import math, numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
W,H=480,720; cx=W/2
def spade(neck, curve):
    m=Image.new('L',(W,H),0); d=ImageDraw.Draw(m); r=112; ly=385
    for s in (-1,1): d.ellipse([cx+s*95-r,ly-r,cx+s*95+r,ly+r],fill=255)
    pts=[(cx,40)]
    for t in np.linspace(0,1,60): pts.append((cx+(95+r-2)*math.sin(t*math.pi/2)**1.6, 40+(ly-40)*t))
    pts+=[(2*cx-p[0],p[1]) for p in reversed(pts[1:])]; d.polygon(pts,fill=255)
    top=ly+r-30; bot=H-30; foot=[]
    for t in np.linspace(0,1,60): foot.append((cx+neck+(228-neck)*t**curve, top+(bot-top)*t))
    foot+=[(2*cx-p[0],p[1]) for p in reversed(foot)]; d.polygon(foot,fill=255)
    d.rectangle([cx-neck,ly,cx+neck,top+2],fill=255)
    return m
def panel(m,title,sub):
    edge=np.asarray(m,bool)&~np.asarray(m.filter(ImageFilter.MinFilter(5)),bool)
    img=np.full((H,W,3),255,np.uint8); img[np.asarray(m,bool)]=(250,246,238); img[edge]=(40,40,40)
    c=Image.new('RGB',(W+30,H+90),'white'); c.paste(Image.fromarray(img),(15,80)); dd=ImageDraw.Draw(c)
    dd.text((15,10),title,fill='black',font=ImageFont.truetype('arialbd.ttf',20)); dd.text((15,40),sub,fill=(80,80,80),font=ImageFont.truetype('arial.ttf',14)); return c
ps=[panel(spade(80,2.2),'A1  Tige épaisse','pied évasé en courbe'),panel(spade(105,2.2),'A2  Tige plus épaisse','pied évasé en courbe'),panel(spade(130,2.6),'A3  Très épaisse','pied presque d\'un bloc')]
out=Image.new('RGB',(ps[0].width*3+40,ps[0].height),'white')
for i,p in enumerate(ps): out.paste(p,(i*(p.width+20),0))
out.save('spade4.png'); print(out.size)
