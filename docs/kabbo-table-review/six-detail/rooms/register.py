import cv2 as cv,numpy as np,json
cv.setNumThreads(3)
ref=cv.imread('original/salon-wide.webp',0)
# Eye midpoints and separation on the layout grid
A=(420,156,27);B=(732,139,28);C=(1073,138,26);D=(180,265,29);E=(1305,233,25)
wide=[[B],[A,C],[A,B,C],[(511,156,27),C,D,E],[A,B,C,D,E]]
phone=[[(340,175,32)],[(214,196,29),(502,178,29)],[(164,205,29),(337,180,27),(548,183,28)],[(244,207,26),(418,186,24),(95,259,25),(588,252,25)],[(188,201,22),(328,183,24),(483,182,22),(84,244,23),(603,248,23)]]
order=[[2],[1,3],[1,2,3],[1,3,0,4],[1,2,3,0,4]]
data={}
for layout,scale in [(phone,2160/680),(wide,3840/1500)]:
 for n,row in enumerate(layout):
  name='salon'+('-wide' if layout==wide else '')+('-'+str(n+2) if layout!=wide or n!=4 else '')
  im=cv.imread('original/'+name+'.webp',0)
  data[name]=[]
  for k,(x,y,d) in zip(order[n],row):
   a,b,l=[D,A,B,C,E][k]
   p=np.float32([x,y])*scale;q=np.float32([a,b])*2.56
   ratio=scale*d/(2.56*l)
   # Register the actual face to the approved character, excluding background.
   r=104; crop=cv.getRectSubPix(ref,(2*r,2*r),tuple(q))
   def get(M):
    return cv.warpAffine(im,M.astype('float32'),(2*r,2*r),flags=cv.INTER_LINEAR|cv.WARP_INVERSE_MAP)
   mat=np.eye(3);mat[:2,:2]*=ratio;mat[:2,2]=p-r*ratio
   mask=np.zeros_like(crop);cv.ellipse(mask,(r,r),(86,99),0,0,360,255,-1)
   for blur in [5,2]:
    score,T=cv.findTransformECC(crop,get(mat[:2]),np.eye(2,3,dtype='float32'),cv.MOTION_AFFINE,(3,80,.00001),mask,blur*2+1)
    mat=mat@np.vstack([T,[0,0,1]])
   m=mat[:2,:2];center=mat[:2,2]+m@[r,r]
   print(name,k,round(score,3),center.round(1),m.flatten().round(2))
   data[name].append([k,q.tolist(),center.tolist(),np.linalg.inv(m).flatten().tolist()])
json.dump(data,open('positions.json','w'))
from pathlib import Path
Path('offsets').mkdir(exist_ok=True)
for name,items in data.items():
 im=cv.imread('original/'+name+'.webp',0)
 for k,q,p,inv in items:
  # Measure residual displacement on a common grid, after affine alignment.
  m=np.linalg.inv(np.array(inv).reshape(2,2))
  mat=np.column_stack([m,p-m@[220,220]])
  src=cv.warpAffine(im,mat,(440,440),flags=cv.INTER_LINEAR|cv.WARP_INVERSE_MAP)
  dst=cv.getRectSubPix(ref,(440,440),(q[0]-.5,q[1]-.5))
  def norm(a):
   return cv.createCLAHE(2,(8,8)).apply(cv.GaussianBlur(a,(0,0),1.2))
  flow=cv.calcOpticalFlowFarneback(norm(src),norm(dst),None,.5,4,29,6,7,1.5,cv.OPTFLOW_FARNEBACK_GAUSSIAN)
  flow=cv.GaussianBlur(flow,(0,0),2.5)
  np.clip(np.round(flow[::2,::2]*16),-32768,32767).astype('int16').tofile(f'offsets/{name}-{k}.bin')
