import cv2 as cv, numpy as np
a=cv.imread('reference.png',0)
b=cv.imread('details.png',0)[91:633]
b=cv.resize(b,a.shape[::-1])
def norm(im):
 g=cv.GaussianBlur(im,(0,0),1.9)
 return cv.createCLAHE(2,(36,9)).apply(g)
flow=cv.calcOpticalFlowFarneback(norm(a),norm(b),None,.5,4,31,6,7,1.5,cv.OPTFLOW_FARNEBACK_GAUSSIAN)
print(np.percentile(abs(flow),[50,90,99,100]))
cv.GaussianBlur(flow,(0,0),3).tofile('alignment.bin')
