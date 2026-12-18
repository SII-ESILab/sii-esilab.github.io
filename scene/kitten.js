// An original articulated kitten. Object space in millimetres, X forward, Z up.
const {PI,sin,cos,floor,round,sqrt,min,max,abs,atan2}=Math, tau=2*PI;
const lerp=(x,y,d)=>x+(y-x)*d, sat=x=>min(1,max(0,x));
const ease=(a,b,v)=>{const x=sat((v-a)/(b-a));return x*x*(3-2*x)};
const frac=x=>x-floor(x), pulse=(a,b,c,d,x)=>ease(a,b,x)*ease(d,c,x);
function ramp(x,w){return x<=-w?0:x>=w?x:(x+w)*(x+w)/(4*w)}
// Time advances along a neighbouring track. A pause in world space is visible
// as the camera and robot passing the stationary cat.
function timeAt(t){
  const u=t-floor(t/12)*12;
  return t+.344*ease(4.8,7.8,u)-ramp(u-8.18,.132)+ramp(u-8.805,.132)+.281*ease(9.05,11.36,u)
}
function path(t){
  const u=timeAt(t),q=cos(u*tau/12)*.218
  return [-u*.36+q*.8+.546,-u*.48-q*.6-.026]
}
export function kittenPose(t,origin) {
  const phase=tau/12*t,u=timeAt(t),a=path(t), yaw=atan2(-.48+.06849*sin(tau*u/12),-.36-.09132*sin(tau*u/12));
  const feet=frac(u*22/12+.21),rest=pulse(8.0,8.255,8.782,9.11,t)
  const look=pulse(1.31,1.99,2.6,3.49,t)*.83+pulse(7.18,7.94,8.98,9.55,t);
  const blink=max(pulse(1.14,1.215,1.246,1.34,t),pulse(4.14,4.21,4.26,4.39,t),pulse(9.03,9.11,9.14,9.27,t));
  return {x:a[0]-origin[0], y:a[1]-origin[1],sample:dt=>{const s=path(t+dt);return [s[0]-origin[0],s[1]-origin[1]]},
   yaw,feet,rest,look,blink,t,phase,swish:sin(phase*3+.64)*.76+sin(phase*5+.2)*.24,
   pan:lerp(-1.975+.23*cos(2*phase+.62)+.15*sin(3*phase),-2.875,look),
   tilt:.06+.043*sin(3*phase+.1)+.214*look+.026*sin(4*PI*feet)*(1-rest),
   roll:.039*cos(2*phase)+.122*look*cos(5*phase-.35)+.017*sin(tau*feet)
  }
}
// Smooth interpolation samples of a profile, clamped at the ends.
function loft(points,u){
  let s=(points.length-1)*min(.9999999,max(u,0)),i=floor(s),f=s-i;
  const p=points[max(0,i-1)],a=points[i],b=points[i+1],r=points[min(points.length-1,i+2)];
  return a.map((v,j)=>v+.5*f*(b[j]-p[j]+f*(2*p[j]-5*v+4*b[j]-r[j]+f*(3*(v-b[j])+r[j]-p[j]))))
}
const faceCache=new Map()
function grid(n,m) {
  const k=n*1024+m;
  if(faceCache.has(k))return faceCache.get(k)
  let a=new Uint16Array(n*m*6);
  for(let j=0,h=0;j<m;j++)for(let i=0;i<n;i++){
    const A=i+n*j,B=(i+1)%n+n*j;
    a[h++]=A;a[h++]=B;a[h++]=B+n;a[h++]=A;a[h++]=B+n;a[h++]=A+n;
  }
  faceCache.set(k,a)
  return a
}
const ginger=(v=0,w=0)=>{
  const f=sat(w)
  return [lerp(239-104*v,255,f),lerp(146-89*v,247,f),lerp(58-34*v,230,f)]
}
function tabby(x,y,z) {
  const stripe=sin(x*.155+z*.014+1.39*sin(z*.047+x*.029-5.64)+.019*y)
  const saddle=ease(173,222,z);
  let white=ease(127,88,z+.06*x)+ease(63,112,x-abs(y)*.56)*ease(215,164,z)
  return ginger(.13+.5*ease(.47,.9,stripe)*(.8-.28*saddle)+.22*saddle,white);
}
function facePaint(x,y,z) {
  const a=abs(y),r=z+sin(a*.12)*2.6;
  const bridge=ease(2,-2,a-(11-.22*r+4*ease(15,-19,z)))*ease(43,14,z)*ease(26,50,x)
  const white=max(bridge,ease(-12,-23,z+a*.046-2.7*cos(y*.12))*ease(-43,14,x));
  const cheek=ease(26,57,a)*ease(29,8,z)*ease(-40,-22,z)*ease(.37,.92,sin(z*.39-.126*x+1.3*sin(.065*x)));
  let stripes=ease(.44,.89,cos(.278*a+.055*z+sin(z*.106+a*.048)*.87))*ease(2,33,z);
  const eye=Math.hypot((a-29)/16,(r-1)/16)
  const liner=ease(1.14,.7,eye)*ease(28,50,x)
  const cream=ease(1.67,1.0,eye)*ease(33,51,x)
  return ginger(.07+.49*stripes+.58*cheek+.55*liner,max(white,.60*cream*(1-liner)));
}
function tracer(s,x0,y0,d0,x1,y1,d1,r,g,b,alpha) {
  const w=s.w,h=s.h,dx=x1-x0,dy=y1-y0;
  let n=1+floor(max(abs(dx),abs(dy)));
  for(let i=0;i<n;i++){
    const k=i/n,x=round(x0+k*dx),y=round(y0+k*dy);
    if(x<0||y<0||x>=w||y>=h)continue;
    let at=x+y*w,z=d0+(d1-d0)*k;
    if(s.depth[at]>z+.00048)continue;
    let old=s.color[at],u=old?alpha:1,v=1-u;
    s.depth[at]=max(s.depth[at],z);
    s.color[at]=0xff000000|((min(255,b)*u+v*((old>>16)&255))<<16)|((min(255,g)*u+v*((old>>8)&255))<<8)|(min(255,r)*u+v*(old&255));
  }
}
export function catSurface(s,c,cat,quality){
  const {phase,swish,look,yaw,pan,tilt,roll,t,feet,rest,blink}=cat;
  const ax=cos(yaw),ay=sin(yaw),hx=cos(pan),hy=sin(pan),ct=cos(tilt),st=sin(tilt),cr=cos(roll),sr=sin(roll);
  const bob=sin(feet*tau*2-.36)*(1-rest), wriggle=sin(tau*feet)*(1-rest);
  const chest=154+3.8*bob,hip=151+3.4*cos(feet*tau*2-1.5)*(1-rest);
  const hx0=114*ax+16*hx,hy0=114*ay+16*hy,hz=207+2.8*bob+8*look+1.7*sin(phase*7);
  const size=.000914;
  const ground=c.project(cat.x,cat.y,.18),zoom=s.w/(.755*ground[2]), F=c.f*zoom;
  const X=s.w*.5+(c.cx-ground[0])*zoom,Y=s.h*.5+(c.cy-ground[1])*zoom;
  const high=quality>1,mid=quality>.45, div=high?1:mid?.36:.215;
  const head=(x,y,z)=>{
    const v=cr*y-sr*z,j=sr*y+cr*z,u=ct*x-st*j
    return [hx0+hx*u-hy*v,hy0+hy*u+hx*v,hz+st*x+ct*j]
  }
  const trunk=(x,y,z)=>[ax*x-ay*y,ay*x+ax*y,z];
  const project=(pos)=>{
    const x=pos[0]*size+cat.x,y=pos[1]*size+cat.y,z=pos[2]*size-c.up;
    const a=x*c.a+y*c.b,v=y*c.a-x*c.b,d=1/(c.d+c.c*v-c.s*z);
    return [X+F*d*a,Y-F*d*(v*c.s+z*c.c),d]
  }
  const footmarks=[];
  const hair=[];let seed=13413;
  const random=()=>{seed=Math.imul(seed,1664525)+1013904223|0;return (seed>>>0)/4294967296}
  // Smooth coloured patches with continuous normals and a coat of depth-tested guard hairs.
  function patch(n,m,make,tf=trunk,fur=0,axis=0){
    n=max(7,round(n*div));m=max(5,round(m*div))
    const count=n*(m+1),v=s.vert,buf=new Float32Array(count*3);
    for(let j=0,k=0;j<=m;j++)for(let i=0;i<n;i++,k+=3){
      const pt=make(tau*i/n,j/m),a=tf(pt[0],pt[1],pt[2]),p=project(a);
      buf[k]=a[0];buf[k+1]=a[1];buf[k+2]=a[2]
      v[k*2]=p[0];v[k*2+1]=p[1];v[k*2+2]=p[2];
      const rgb=pt[3];
      v[k*2+3]=rgb[0];v[k*2+4]=rgb[1];v[k*2+5]=rgb[2];
    }
    for(let j=0,k=0;j<=m;j++)for(let i=0;i<n;i++,k+=3){
      const a=i?k-3:k+(n-1)*3,b=(i===n-1?k-(n-1)*3:k+3),d=j?k-n*3:k,e=j===m?k:k+n*3;
      let i1=buf[b]-buf[a],i2=buf[b+1]-buf[a+1],i3=buf[b+2]-buf[a+2];
      let j1=buf[e]-buf[d],j2=buf[e+1]-buf[d+1],j3=buf[e+2]-buf[d+2];
      let nx=i2*j3-i3*j2,ny=i3*j1-i1*j3,nz=i1*j2-i2*j1;
      let u=1/sqrt(nx*nx+ny*ny+nz*nz+.0000001);
      nx*=u;ny*=u;nz*=u;
      const x=buf[k]*size+cat.x,y=buf[k+1]*size+cat.y,z=buf[k+2]*size;
      let ex=c.eye[0]-x,ey=c.eye[1]-y,ez=c.eye[2]-z;
      u=1/sqrt(ex*ex+ey*ey+ez*ez);ex*=u;ey*=u;ez*=u;
      const vis=nx*ex+ny*ey+nz*ez;
      const light=nx*.558+ny*.717+nz*.419;
      const rim=(1-sat(vis))**3
      let shade=.71+.185*nz-.073*nx-.059*ny+.07*max(0,-nz);
      const ambient=(.71+.29*ease(.00,.091,z))*(axis===1&&z<.19?.91:1);
      const l=max(0,light),sun=(l*.80+rim*.26+.13*max(-nx,0))*ambient;
      const warm=fur>0?(max(0,.33+light)*rim*112+l**3*32):0;
      const sheen=axis===9?max(0,nz)*5:0;
      let h=k*2,r=v[h+3],g=v[h+4],bcol=v[h+5];
      let grain=fur>0&&high?.92+.145*random():1;
      v[h+3]=r*(shade*ambient+sun*1.17)*grain+warm+sheen;
      v[h+4]=g*((shade+.023)*ambient+sun*.87)*grain+warm*.76+sheen;
      v[h+5]=bcol*((shade+.054)*ambient+sun*.55)*grain+warm*.46+sheen*1.2;
      if(high&&fur>0){
        const shake=(random()-.5)*.49, len=(.36+random()*.8)*fur;
        const scale=len/sqrt(j1*j1+j2*j2+j3*j3+.001);
        const direction=axis===2?1:-1;
        const grazing=axis===1?.44:.76;
        let fx=nx*len*.58+direction*grazing*j1*scale+shake*len;
        let fy=ny*len*.58+direction*grazing*j2*scale+shake*len*.52;
        let fz=nz*len*.58+direction*grazing*j3*scale+(random()-.5)*.49*len;
        const brightness=.88+random()*.29;
        if(vis>-.25){
          const p=project([buf[k]+fx,buf[k+1]+fy,buf[k+2]+fz])
          hair.push(v[h],v[h+1],v[h+2],p[0],p[1],p[2],brightness*v[h+3],brightness*v[h+4],brightness*v[h+5])
        }
      }
    }
    s.triangles(grid(n,m));
  }
  function ball(tf,x,y,z,rx,ry,rz,col,fur=0,n=26,m=17,axis=0){
    patch(n,m,(a,u)=>{
      const b=(u-.5)*(PI-.016),v=cos(b),p=x+rx*cos(a)*v,q=y+ry*sin(a)*v,r=z+rz*sin(b)
      return [p,q,r,typeof col==='function'?col(p,q,r):col]
    },tf,fur,axis)
  }
  function stack(points,n,m,coat,fur,tf=trunk,axis=0){
    let prev,z0;
    patch(n,m,(a,u)=>{
      if(prev!==u){prev=u;z0=loft(points,u)}
      let [x,y,z,rx,ry]=z0;
      x+=rx*cos(a);y+=ry*sin(a);
      return [x,y,z,coat(x,y,z,u,a)]
    },tf,fur,axis);
  }
  s.clear();
  // Soft taper from haunch through waist and shoulder blades.
  const body=[[-167,hip,1,1],[-155,hip,40,43],[-128,hip,58,65],[-97,hip,62,70],[-54,143+2*bob,57,66],[0,146+2*bob,56,68],[50,chest-4,61,74],[82,chest,55,70],[107,chest+8,47,58],[126,chest+12,30,40],[137,chest+9,1,1]]
  let last,cur;
  patch(86,82,(a,u)=>{
    if(last!==u){cur=loft(body,u);last=u}
    let [x,z,ry,rz]=cur;
    const y=ry*cos(a)+wriggle*x*.03;
    z+=rz*sin(a);
    return [x,y,z,tabby(x,y,z)]
  },trunk,6.6)
  stack([[77,0,115,16,26],[82,0,153,46,51],[102,0,182,49,54],[114,0,211,45,48],[116,0,228,23,24]],42,30,(x,y,z)=>ginger(.13,ease(104,119,x-abs(y)*.17)),5.3)
  // Alternating diagonal pairs. During stance the foot stays planted.
  for(const side of [-1,1])for(const fore of [-1,1]){
    const stride=.362, duty=.568, q=frac(feet+(fore*side>0?0:.5)+(fore>0?0:.084))
    const v=sat((q-duty)/(1-duty)),advance=(q<duty?duty*.5-q:-duty*.5+ease(0,1,v)*duty-(1-duty)*v*(1-v)*(1-2*v));
    const strideX=advance*stride*1000*(1-rest*.87)
    const lift=sin(PI*v)**2*(fore>0?49:39)*(1-rest)
    const base=fore===1?83:-95;
    const px=base+strideX+(fore===1?5:17),py=side*(fore===1?31:37)+side*6*sin(PI*v);
    const apex=fore===1?chest:hip;
    let leg
    const paw=[px-2,py,lift+13,14,12];
    if(fore===1){
       const a=base-22+strideX*.39,r=py-side*1.5,f=lift+37;
       leg=[paw,[px-4,py,f,13.5,13],[lerp(px-5,a,.56),r,lerp(f,apex,.32),13,13.5],[a,side*39,apex-49,19,17],[base+strideX*.24,side*37,apex-19,27,23],[base+strideX*.09,side*32,apex+15,29,22],[base,side*28,apex+40,9,8]];
    }else{
       const ankle=px-31-.12*strideX,knee=base+27+strideX*.33
       leg=[paw,[px-14,py,lift+35,13,12],[ankle,py,lift+62,13,13],[lerp(ankle,knee,.7),side*41,97+lift*.44,25,18],[knee-10,side*37,121+lift*.29,41,25],[base+.16*strideX,side*35,apex+2,51,27],[base,side*34,apex+41,39,19],[base,side*29,apex+60,3,2]]
    }
    stack(leg,34,52,(x,y,z,v,a)=>ginger(.14+.38*ease(.32,.93,sin(z*.225+cos(a)*1.3))*ease(130,74,z),max(ease(57+side*6,40,z-lift),ease(109,135,x)*.6)),4.3)
    ball(trunk,px+5,py,12+lift,22,15.2,12,[255,245,226],2.55,23,14)
    if(high)for(let k=-1;k<=1;k++)ball(trunk,px+18-abs(k)*2,py+k*8,9.4+lift,10,6.6,8.6,[251,240,222],1.5,13,9)
    footmarks.push([cat.x+(ax*px-ay*py)*size,cat.y+(ay*px+ax*py)*size,lift])
  }
  // The tail is a tapered three-dimensional sweep with a question-mark tip.
  const arc=[], baseSwing=sin(phase*2);
  let xx=-142,yy=-2,zz=hip+31;
  for(let i=0;i<=42;i++){
    const u=i/42,phi=-.19+1.57*ease(-.035,.45,u)+.23*sin(phase*3+u*4)+1.88*ease(.615,.984,u),side=-.02+.17*baseSwing+.43*sin(phase*3+u*3.4)*u-.61*ease(.62,.91,u)+.05*swish;
    const tx=-cos(phi)*cos(side),ty=sin(side),tz=sin(phi)*cos(side);
    arc.push([xx,yy,zz,tx,ty,tz])
    xx+=tx*6.91;yy+=ty*6.91;zz+=tz*6.91;
  }
  let seg;
  patch(35,97,(a,u)=>{
    if(u!==last){seg=loft(arc,u);last=u}
    const [x,y,z,tx,ty,tz]=seg,b=sqrt(tx*tx+tz*tz),q=sin(a),p=cos(a)
    const rad=(15.6+1.3*sin(PI*u)+3.7*(1-u)-3.3*ease(.76,1,u))*sqrt(sat(1-((max(.942,u)-.942)/.0581)**2))
    const ring=.11+.55*ease(-.2,.63,cos(42*u+.53*sin(a)))
    return [x+rad*(-q*tz-p*ty*tx)/b,y+rad*p*b,z+rad*(q*tx-p*ty*tz)/b,ginger(ring,ease(.865,.9,u))]
  },trunk,6.8,2)

  // Cheek tufts, a white blaze, ear cups and a muzzle on a separate neck joint.
  stack([[-1,0,-57,3,5],[6,0,-54,31,33],[8,0,-45,49,54],[7,0,-28,57,69],[3,0,-13,61,73],[1,0,2,61,70],[0,0,21,59,65],[-3,0,39,50,55],[-5,0,53,36,42],[-7,0,61,21,27],[-8,0,65,1,1]],110,76,facePaint,4.8,head,1);
  const white=[255,249,236]
  for(const side of [-1,1]){
    const change=side*2.2*sin(phase*5+side)+5.6*pulse(3.53,3.65,3.71,3.9,t)*side;
    let seg;
    patch(45,32,(a,u)=>{
      const x=1+u*(-16+change),y=side*(43+(18+change)*u),z=29+u*65;
      const r=(1-u)**.71,co=cos(a),sn=sin(a),cu=co*.93+sn*side*.36;
      const cavity=ease(.60,.79,cu)*ease(.96,.73,u)*ease(.04,.26,u);
      const color=cavity>.01?[238-12*cavity,178-cavity*47,103+7*cavity]:ginger(.08+.22*r,.4*ease(.3,.66,co));
      const v=co*17*r-8*cavity*(1-u),w=sn*26*r;
      return [x+v+.24*side*w,y+w-.34*side*v,z-(.28*side*w),color]
    },head,3.25,1)
    // Subtle lower lash line, dark limbus, honey-green irises and catch lights.
    const e=side*28.4,open=1-.92*blink;
    const eye=(dx,dy,dz,rx,ry,rz,col)=>{
      const tmp=(x,y,z)=>head(55.15+dx+.901*x-.434*side*y,e+dy+.434*side*x+.901*y,1.47+open*(z+dz)+.106*side*y)
      ball(tmp,0,0,0,rx,ry,rz,col,0,high?77:28,high?45:16,9)
    }

    eye(0,0,0,6.33,15.25,13.36,(x,y,z)=>{
      const d=Math.hypot(y/14.1,z/12.21);
      const slit=Math.hypot((y+1.34*side+look*.72)/10.1,(z-.35)/11.3);
      const edge=ease(1.01,.886,d)*ease(.93,1.073,slit);
      const fresh=(.77-.46*ease(-9,8,z)+.044*sin(atan2(y,z)*42))*(1-blink);
      const r=19+164*edge*fresh, g=16+144*edge*fresh,b=16+71*edge*fresh
      const sky=24*ease(1,7,z)*ease(1,.52,d)
      if(blink<.68&&Math.hypot(y+4.3,z-4.8)<2.87)return [347,385,400]
      if(blink<.68&&Math.hypot(y-4.2,z+4.4)<1.47)return [159,214,254]
      return [r+sky*.66,g+sky,b+sky*1.15]
    })
  }
  ball(head,56.3,0,-34.6,21.36,23,15.3,white,2.1);
  ball(head,62.25,0,-28.4,15.8,17,5.14,[84,36,34])
  for(const side of [-1,1]){
    ball(head,63.6,side*11.05,-23.85,17,18.25,12.1,white,1.78,34,19,1)
    if(high)for(let j=0;j<3;j++)ball(head,77-1.6*j,side*(17+j*4),-24-j*1.8,1.42,1,1.34,[137,95,73],0,10,7)
  }
  stack([[77,0,-22.6,1,1],[78,0,-21,3.5,3.2],[78,0,-15.5,5.2,9],[76,0,-12.9,3.1,7.2],[76,0,-12.6,.1,.15]],31,15,()=>[224,128,117],0,head,1)
  for(const side of [-1,1])ball(head,81.6,side*5.4,-16.5,1.65,1.89,1.34,[84,37,28],0,14,8)
  for(let l=0;l<hair.length;l+=9)tracer(s,hair[l],hair[l+1],hair[l+2],hair[l+3],hair[l+4],hair[l+5],hair[l+6],hair[l+7],hair[l+8],.68)
  if(high||mid)for(const side of [-1,1])for(let k=0;k<7;k++){
    let prev;
    for(let i=0;i<=12;i++){
      const u=i/12,pt=project(head(74-31*u-21*u*u+k*1.3,side*(17+(72+8*sin(k*5))*u),-20-1.8*k+(18-k*3.2)*u-17*u*u+6*sin(k*2.44)*u))
      if(i)tracer(s,...prev,...pt,252,231,198,.45-.26*u)
      prev=pt
    }
  }
  const w=s.w/zoom
  return {image:s.flush(),x:ground[0]-w*.5,y:ground[1]-w*.5,w,footmarks}
}
export function showKitten(ctx,s,c,k,quality,shade,shadow){
  const pic=catSurface(s,c,k,quality);
  const {x,y,w,image,footmarks}=pic;
  const g=c.project(k.x,k.y,0),scale=.193+.807*c.s, f=g[2];
  if(c.p<.19){
    ctx.save();ctx.globalAlpha=.085*(1-c.p/.19);ctx.translate(0,g[1]*2);ctx.scale(1,-1);
    if(quality>1)ctx.filter='blur(3px)';
    ctx.drawImage(image,x,y,w,w);ctx.restore()
  }
  shade(ctx,g[0],g[1],f*.29,.23*f*scale,.57)
  for(let i=-2;i<4;i++){
    let dx=.049*i;
    shadow(ctx,c,k.x+cos(k.yaw)*dx,k.y+sin(k.yaw)*dx,.162+max(0,dx*.41),-1.67,-1.32,.82,.071,.29)
  }
  for(const [px,py,lift] of footmarks){
    const pt=c.project(px,py)
    shadow(ctx,c,px,py,.119,-1.67,-1.32,.73,.022,.47);
    shade(ctx,pt[0],pt[1],pt[2]*.079,pt[2]*.076*scale,.84*sat(1-lift/52))
    shade(ctx,pt[0],pt[1],pt[2]*.039,pt[2]*.041*scale,.95*sat(1-lift/42))
  }
  ctx.drawImage(image,x,y,w,w)
}

