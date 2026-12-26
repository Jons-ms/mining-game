"""Finished login pictures for a computer: the light fades out at the top edge, nothing is darker than the background of the screen."""
import sys, numpy as np
from PIL import Image
BG=(7,9,14)
for a,b in zip(sys.argv[1::2],sys.argv[2::2]):
    i=np.asarray(Image.open(a).convert("RGB")).astype(float); h=i.shape[0]
    y=np.arange(h)/h; e=np.clip(np.minimum(y,1-y)/.16,0,1); e=(e*e*(3-2*e))[:,None,None]
    i=np.maximum(i,BG)*e+np.array(BG)*(1-e)
    Image.fromarray((i+.5).astype("uint8")).save(b,quality=88,method=6,use_sharp_yuv=True)
