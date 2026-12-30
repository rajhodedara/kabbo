const {chromium}=require('playwright'),fs=require('fs');
(async()=>{
const browser=await chromium.launch()
try{
const page=await browser.newPage()
const files=await page.evaluate(async ([a,b,f])=>{
const [orig,detail]=await Promise.all([a,b].map(async url=>{let im=new Image();im.src=url;await im.decode();return im}))
const flow=new Float32Array(Uint8Array.from(atob(f),c=>c.charCodeAt(0)).buffer)
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c.getContext('2d',{willReadFrequently:true})}
const W=3840,H=2400,s=W/1586,t=H/992,out=canvas(W,H)
out.drawImage(orig,0,0)
const faces=[
[75,166,317,333,'M20 315 Q5 200 97 169 Q97 36 250 55 Q446 65 433 268 L399 409 L310 537 L273 533 L158 459 L100 371Z'],
[352,55,274,327,'M98 230 Q107 82 273 105 Q410 123 365 247 L330 370 L273 412 L231 467 L147 414 L110 327Z'],
[690,50,258,289,'M91 251 Q98 111 220 110 Q377 110 391 255 L377 400 Q293 519 179 411Z'],
[1079,55,170,275,'M66 290 Q65 132 202 128 Q343 124 419 286 L397 405 L307 406 L253 384 L158 414 L116 385Z'],
[1324,132,178,329,'M69 313 Q166 220 322 186 L426 210 L388 380 L286 492 L217 547 L151 488 L94 406Z']]
const mask=canvas(2400,600)
faces.forEach(([x,y,u,v,path],k)=>{mask.setTransform(1,0,0,1,k*480,0);mask.fill(new Path2D(path))})
const soft=canvas(2400,600);soft.filter='blur(9px)';soft.drawImage(mask.canvas,0,0)
const alpha=soft.getImageData(0,0,2400,600).data
const tex=canvas(2172,724);tex.drawImage(detail,0,0)
const pixels=tex.getImageData(0,0,2172,724).data
const lum=new Float32Array(2172*724)
for(let i=0;i<lum.length;i++)lum[i]=.3*pixels[4*i]+.6*pixels[4*i+1]+.1*pixels[4*i+2]
function sample(x,y){
 const i=Math.floor(x)+2172*Math.floor(y),u=x%1,v=y%1
 return (lum[i]*(1-u)+lum[i+1]*u)*(1-v)+(lum[i+2172]*(1-u)+lum[i+2173]*u)*v
}
faces.forEach(([x,y],k)=>{
 const X=Math.round(x*s),Y=Math.round(y*t),w=387,h=484
 const im=out.getImageData(X,Y,w,h),d=im.data
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
 const u=((X+i+.5)/s-x)*3+k*480,v=((Y+j+.5)/t-y)*3
 const index=Math.floor(v)*2400+Math.floor(u),m=alpha[index*4+3]/255
 if(m<.01)continue
 const px=(u+flow[index*2])*2172/2400-.5,py=91+(v+flow[index*2+1])*542/600-.5
 const center=sample(px,py)
 function mean(r){return (sample(px-r,py)+sample(px+r,py)+sample(px,py-r)+sample(px,py+r)+sample(px-r*.7,py-r*.7)+sample(px+r*.7,py-r*.7)+sample(px-r*.7,py+r*.7)+sample(px+r*.7,py+r*.7))/8}
 const delta=m*Math.max(-34,Math.min(38,(center-mean(1.55))*.77+(center-mean(3.3))*.48))
 const n=(j*w+i)*4
 for(let c=0;c<3;c++)d[n+c]+=delta
 }
 out.putImageData(im,X,Y)
})
const png=c=>c.canvas.toDataURL().split(',')[1]
const result={scene:png(out)}
for(const z of [1,2,4]){
 const width=384,height=z===1?416:z===2?248:160
 const c=canvas(width*2+8,48+(height+8)*5)
 c.fillStyle='#0d151b';c.fillRect(0,0,c.canvas.width,c.canvas.height)
 c.fillStyle='#f4d9a9';c.font='bold 17px Arial'
 for(let k=0;k<2;k++){
 const left=k*(width+8)
 c.fillText((k?'AFTER':'BEFORE')+'    /    '+z*100+'%',left+12,30)
 faces.forEach(([x,y,u,v],r)=>{
 if(z===4){[u,v]=[[294,330],[233,320],[220,303],[207,260],[210,317]][r]} const cx=Math.round((x+(z===1?80:u/3))*s),cy=Math.round((y+(z===1?103:v/3))*t)
 c.drawImage(k?out.canvas:orig,cx-width/(2*z),cy-height/(2*z),width/z,height/z,left,48+r*(height+8),width,height)
 })
 }
 result['zoom-'+z*100]=png(c)
}
return result
},['../after.png','details.png','alignment.bin'].map((f,i)=>(i<2?'data:image/png;base64,':'')+fs.readFileSync(f).toString('base64')))
for(const [name,data] of Object.entries(files))fs.writeFileSync(name+'.png',Buffer.from(data,'base64'))
}finally{await browser.close()}
})()

