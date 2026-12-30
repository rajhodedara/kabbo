const fs=require('fs'), {chromium}=require('playwright')
const rooms=require('./positions.json')
fs.mkdirSync('output',{recursive:true})
async function setup(){
 const canvas=(w,h)=>{let c=document.createElement('canvas');c.width=w;c.height=h;return c.getContext('2d',{willReadFrequently:true})}
 async function load(path){
  const img=new Image();img.src=path;await img.decode()
  const c=canvas(img.width,img.height);c.drawImage(img,0,0);return c
 }
 const pixels=c=>c.getImageData(0,0,c.canvas.width,c.canvas.height)
 const tex=pixels(await load('/materials.png')).data
 const before=pixels(await load('/after.png')).data
 const approved=await load('/faces/scene.png')
 const delta=pixels(approved).data
 // Isolate only the approved facial detail, without transferring color or pose.
 const fine=new Int16Array(3840*2400)
 for(let i=0;i<fine.length;i++)fine[i]=delta[4*i+1]-before[4*i+1]
 function interp(a,b,c,d,u,v){return (a+(b-a)*u)*(1-v)+(c+(d-c)*u)*v}
 function face(d,W,H,[k,[qx,qy],[px,py],[a,b,c,e]],offsets){
  const field=new Int16Array(Uint8Array.from(atob(offsets),c=>c.charCodeAt(0)).buffer)
  function displacement(i,u,v){return interp(field[i],field[i+2],field[i+440],field[i+442],u,v)/16}
  for(let y=Math.max(0,Math.floor(py-320));y<Math.min(H,py+320);y++)
   for(let x=Math.max(0,Math.floor(px-320));x<Math.min(W,px+320);x++){
    const u=(x-px)*a+(y-py)*b,v=(x-px)*c+(y-py)*e
    if(Math.abs(u)>215||Math.abs(v)>215)continue
    const X=110+u/2,Y=110+v/2,j=2*(Math.floor(X)+220*Math.floor(Y))
    const dx=displacement(j,X%1,Y%1),dy=displacement(j+1,X%1,Y%1)
    const sx=qx+u+dx,sy=qy+v+dy,i=Math.floor(sx)+3840*Math.floor(sy)
    const confidence=Math.min(1,Math.max(0,(24-Math.hypot(dx,dy))/10))
    const change=confidence*interp(fine[i],fine[i+1],fine[i+3840],fine[i+3841],sx%1,sy%1)
    for(let l=0;l<3;l++)d[4*(y*W+x)+l]+=change
   }
 }
 function surfaces(src,d,W,H,items,n){
  const wide=W>H
  const bottom=wide?.947:[.919,.916,.909,.887,.899][n-2]
  const rail=wide?.318:[.26,.256,.252,.268,.242][n-2]
  const clamp=x=>Math.min(1,Math.max(0,x))
  const mirror=i=>Math.abs(i%600-300)*2+10
  const cloth=canvas(W,H)
  cloth.filter='blur(16px)'
  for(const [k,,[x,y],[a]] of items){
   const sign=k===0||k===1?-1:1
   cloth.beginPath()
   cloth.ellipse(x+sign*149/a,y+202/a,98/a,94/a,0,0,2*Math.PI)
   cloth.fill()
  }
  const suit=pixels(cloth).data
  for(let y=2;y<H-2;y++)for(let x=2;x<W-2;x++){
   const i=(x+y*W)*4,X=x/W,Y=y/H,r=src[i],g=src[i+1],b=src[i+2]
   const edge=g-(src[i-7]+src[i+9]+src[i+1-W*8]+src[i+1+W*8])/4
   const side=(2*X-1)**2
   const felt=clamp((Y-rail)*110)*clamp((b-r-5)/13)*clamp((g-r-3)/11)
   const wood=clamp((Y-bottom+side*(wide?.044:.024))*120)*clamp((r-b)/15)
   const glass=clamp(((wide?.206:.155)-Y)*110)*clamp((b-r-5)/20)
   const fabric=suit[i+3]/255*clamp((rail+.07-Y)*65)*clamp((65-g)/35+(r>g+16?.7:0))
   let strength=0,ox=0,oy=0
   if(felt>0)strength=felt*.30
   else if(wood>0){oy=627;strength=wood*.27}
   else if(glass>0){ox=oy=627;strength=glass*.29}
   else if(fabric>0){ox=627;strength=fabric*.20}
   // Keep texture off skin and the whole head silhouette.
   let fade=1
   if(Y<.39) for(const [k,,[px,py],[a]] of items){
    const radius=((x-px)*a/179)**2+((y-py)*a/190)**2
    fade=Math.min(fade,clamp((radius-.77)*1.75))
   }
   if(fade===0)continue
   const j=((mirror(y)+oy)*1254+mirror(x)+ox)*4+1
   const value= Math.max(-15,Math.min(15,edge*(strength>.12?.64:.32)))+
     strength*(tex[j]-(tex[j-16]+tex[j+16]+tex[j-20064]+tex[j+20064])/4)
   for(let l=0;l<3;l++)d[i+l]+=value*fade
  }
 }
 window.renderRoom=async({name,items,offsets})=>{
  let out=approved
  if(name!=='salon-wide'){
   out=await load('/rooms/original/'+name+'.webp')
   const im=pixels(out)
   surfaces(pixels(out).data,im.data,im.width,im.height,items,Number(name.slice(-1)))
   items.forEach((item,i)=>face(im.data,im.width,im.height,item,offsets[i]))
   out.putImageData(im,0,0)
  }
  let cast
  if(name==='salon-6'){
   const avatar=canvas(1560,312)
   ;[[0,226],[152,165],[349,162],[579,167],[731,225]].forEach(([x,y],k)=>{
    const scale=2160/887
    avatar.drawImage(out.canvas,x*scale,y*scale,156*scale,156*scale,k*312,0,312,312)
   })
   cast=avatar.canvas.toDataURL('image/webp',.97).split(',')[1]
  }
  return {cast,room:out.canvas.toDataURL('image/webp',.95).split(',')[1]}
 }
}
;(async()=>{
 const browser=await chromium.launch()
 try{
  const page=await browser.newPage()
  await page.route('http://preview.local/**',route=>{
   const url=new URL(route.request().url())
   return url.pathname==='/'?route.fulfill({contentType:'text/html',body:'<html></html>'}):route.fulfill({path:'..'+url.pathname})
  })
  await page.goto('http://preview.local/')
  await page.evaluate(setup)
  for(const [name,items] of Object.entries(rooms)){
   const offsets=items.map(([k])=>fs.readFileSync('offsets/'+name+'-'+k+'.bin').toString('base64'))
   const {cast,room}=await page.evaluate(args=>window.renderRoom(args),{name,items,offsets})
   fs.writeFileSync('output/'+name+'.webp',Buffer.from(room,'base64'))
   if(cast)fs.writeFileSync('output/salon-cast.webp',Buffer.from(cast,'base64'))
   console.log(name,Math.round(room.length*.75/1024)+' KiB')
  }
 }finally{await browser.close()}
})()

