/* ESI LAB — Riverside. All coordinates in metres, Z up.
   The software triangle renderer also works in browsers without WebGL. */
const {sin,cos,PI,min,max,abs,sqrt,atan2,acos,floor,ceil,round}=Math, TAU=2*PI;
const mix=(x,y,a)=>x+(y-x)*a, clamp=x=>min(1,max(0,x)), smooth=(a,b,x)=>{const u=clamp((x-a)/(b-a));return u*u*(3-2*u)};
const mod=(x,y)=>x-y*floor(x/y);
function read(data){
  const view=new DataView(data);let offset=0;
  const take=(type,bytes)=>()=>{const n=view[type](offset,true);offset+=bytes;return n};
  return {u32:take('getUint32',4),u16:take('getUint16',2),i16:take('getInt16',2),
    b:take('getUint8',1),i8:take('getInt8',1),f:take('getFloat32',4)};
}
function machine(data) {
  const {u32,u16,i16,i8,b}=read(data);
  return Array.from({length:u32()},()=>{
    let n=u32(),f=u32(),id=u32(),v=new Float32Array(n*7);
    for(let j=0;j<v.length;j+=7){
      for(let i=0;i<3;i++)v[j+i]=i16()/60000;
      for(let i=3;i<6;i++)v[j+i]=i8()/127;
      v[j+6]=b()/255;
    }
    return {n,id,v,faces:Uint16Array.from({length:f*3},u16)};
  });
}
function walkers(data) {
  const {u16,b,i16,i8,f}=read(data);const count=u16(),frames=u16();
  return Array.from({length:count},()=>{
    const n=u16(),nf=u16(),step=f(),color=Uint8Array.from({length:n*3},b), faces=Uint16Array.from({length:nf*3},u16);
    const clips=Array.from({length:frames},()=>{
      let v=new Float32Array(n*6);
      for(let i=0;i<n*3;i++) v[i]=i16()/12000;
      for(let i=n*3;i<n*6;i++) v[i]=i8()/127;
      return v;
    });const peaks=clips.map(clip=>{
        let z=0;for(let i=2;i<n*3;i+=3)z=max(z,clip[i]);return z;
    });
    return {n,step,color,faces,clips,peaks};
  });
}
// Indexed, depth-tested Gouraud shading. Each buffer is cropped to the bounds of its actor.
class RasterCore {
  constructor(api){
    this.api=api;
    this.offset=api.__heap_base.value;
    api.memory.grow(172);
    this.ram=api.memory.buffer;
    this.index=new WeakMap();
  }
  pos(array){
    let ptr=this.index.get(array);
    if(ptr===undefined){
      ptr=this.offset;
      this.index.set(array,ptr);
      new Uint8Array(this.ram,ptr,array.byteLength).set(new Uint8Array(array.buffer,array.byteOffset,array.byteLength));
      this.offset+=(array.byteLength+15)&~15;
    }
    return ptr;
  }
  setup(s){
    const n=s.w*s.h;
    s.color=new Uint32Array(this.ram,this.offset,n);
    s.depth=new Float32Array(this.ram,this.offset+n*4,n);
    this.offset+=(n*8+15)&~15;
    s.fast=this;
  }
}
class Surface {
  constructor(make,w,h) {
    this.screen=make(w,h);this.ctx=this.screen.getContext('2d');
    this.img=this.ctx.createImageData(w,h);
    this.color=new Uint32Array(this.img.data.buffer);this.depth=new Float32Array(w*h);
    this.vert=new Float32Array(6*9000);
    this.w=w;this.h=h;
  }
  clear(){this.depth.fill(0);this.color.fill(0)}
  flush(){
    if(this.fast)new Uint32Array(this.img.data.buffer).set(this.color);
    this.ctx.putImageData(this.img,0,0);return this.screen
  }
  triangles(face) {
    if(this.fast){
      this.fast.api.raster(this.w,this.h,this.color.byteOffset,this.depth.byteOffset,this.fast.pos(face),face.length);
      return;
    }
    let v=this.vert, z=this.depth, col=this.color, W=this.w,H=this.h;
    for(let ii=0;ii<face.length;ii+=3) {
      let a=face[ii]*6,b=face[ii+1]*6,c=face[ii+2]*6;
      let x=v[a],y=v[a+1], u=v[b]-x,s=v[b+1]-y,t=v[c]-x,q=v[c+1]-y;
      let det=u*q-s*t;
      if(abs(det)<.014||v[a+2]<0||v[b+2]<0||v[c+2]<0)continue;
      const xmin=max(0,ceil(x+min(0,u,t))),xmax=min(W-1,floor(x+max(0,u,t)));
      const ymin=max(0,ceil(y+min(0,q,s))),ymax=min(H-1,floor(y+max(0,q,s)));
      if(xmax<xmin||ymax<ymin)continue;
      const d=1/det,bx=q*d,by=-t*d,cx=-s*d,cy=u*d,zz=v[a+2];
      const dzb=v[b+2]-zz,dzc=v[c+2]-zz;
      for(let j=ymin;j<=ymax;j++) {
        let B=(xmin-x)*bx+(j-y)*by,C=(xmin-x)*cx+(j-y)*cy,k=j*W+xmin;
        for(let i=xmin;i<=xmax;i++,k++,B+=bx,C+=cx){
          if(B<-.00001||C<-.00001||B+C>1.00001)continue;
          let Z=zz+B*dzb+C*dzc;
          if(Z<=z[k])continue;
          z[k]=Z;
          let A=1-B-C;
          const r=A*v[a+3]+B*v[b+3]+C*v[c+3],g=A*v[a+4]+B*v[b+4]+C*v[c+4],bl=A*v[a+5]+B*v[b+5]+C*v[c+5];
          col[k]=0xff000000|(min(255,bl)<<16)|(min(255,g)<<8)|min(255,r);
        }
      }
    }
  }
}
class Camera {
  constructor(w,h,p,turn=0,companion=false) {
    this.w=w;this.h=h;this.p=p;
    let narrow=1-smooth(.85,1.52,w/h);
    const angle=p*1.39,spin=smooth(.08,1,p)*(1.76+turn);
    this.a=cos(spin);this.b=sin(spin);
    this.c=cos(angle);this.s=sin(angle);
    this.up=mix(mix(.308,.332,narrow),.08,p);this.d=2.03+7.18*p*p+1.12*p;
    this.f=mix(min(h*1.68,w*1.43),min(h*1.41,w*1.22),p);
    this.cx=w*mix(mix(.677,.52,narrow),mix(.56,.515,narrow),p);
    this.cy=h*mix(mix(.548,.607,narrow),.553,p);
    if(companion){
      this.cx=w*mix(mix(.614,.39,narrow),mix(.56,.515,narrow),p);
      this.f*=1-.188*narrow*(1-p);
    }
    this.eye=[this.b*this.c*this.d,-this.a*this.c*this.d,this.up+this.d*this.s];
  }
  project(x,y,z=0) {
    const u=this.a*x+this.b*y,v=this.a*y-this.b*x, f=this.f/(this.d+this.c*v-this.s*(z-this.up));
    return [this.cx+f*u,this.cy-f*(v*this.s+(z-this.up)*this.c),f];
  }
}
// A diagonal trot with a contact interval and two-link inverse kinematics.
function gait(t){
  const phase=t*1.5+.148, cyc=phase*TAU;
  const yaw=heading+Math.atan(-.19*sin(TAU*t/12))+.01*sin(cyc*2), h=.344+.006*sin(2*cyc-.72);
  const sway=.008*sin(cyc), legs=[];
  for(let i=0;i<4;i++){
    let side=i%2?-1:1,fore=i<2?1:-1;
    const q=mod(phase+(side===fore?0:.5),1),load=.56;
    let u=clamp((q-load)/(1-load));
    const half=.112, tangent=2*half*(1-load)/load;
    const x= q<load? half-2*half*q/load : mix(-half,half,u*u*(3-2*u))-tangent*u*(1-u)*(1-2*u);
    const z=.022+.071*(sin(u*PI)**2),dx=x+.016*fore,dz=h-z;
    const mid=acos(min(1,sqrt(dx*dx+dz*dz)/.426)),r=atan2(-dx,dz);
    legs.push({x:.1934*fore,y:.142*side+sway,z:h,side,fore,hip:r+mid,knee:r-mid,foot:dx,footZ:z});
  }
  return {yaw,h,sway,legs,cyc};
}
function poseBody(surface,parts,cam,body,zoom,light){
  const {yaw,h,sway,legs}=body;
  const A=cos(yaw),B=sin(yaw),[ex,ey,ez]=cam.eye,out=surface.vert;
  const f=cam.f*zoom,ox=surface.w/2,oy=surface.h/2;
  function draw(idx,px,py,pz,rot,sy=1,sx=1,sz=1){
    const {id,v,faces}=parts[idx],c=cos(rot),s=sin(rot);
    if(surface.fast){
      let core=surface.fast;
      core.api.pose(idx,id,core.pos(v),v.length,px,py,pz,s,c,sy,sx,sz,A,B,f,ox,oy,ex,ey,ez,cam.a,cam.b,cam.c,cam.s,cam.up,cam.d,light);
      surface.triangles(faces);
      return;
    }
    const snow=id===0||id===4||id===5;
    for(let i=0,j=0;i<v.length;i+=7,j+=6) {
      let mx=v[i]*sx,my=v[i+1]*sy,mz=v[i+2]*sz;
      let X=c*mx+s*mz+px,Y=my+py,Z=c*mz-s*mx+pz;
      const x=A*X-B*Y,y=B*X+A*Y;
      let u=x*cam.a+y*cam.b,w=-x*cam.b+y*cam.a,E=Z-cam.up;
      let iz=1/(cam.d+cam.c*w-cam.s*E);
      out[j]=ox+u*f*iz;out[j+1]=oy-(E*cam.c+w*cam.s)*f*iz;out[j+2]=iz;
      let ni=v[i+3]*sx,nj=v[i+4]*sy,nk=v[i+5]*sz;
      let n=c*ni+s*nk,nx=n*A-B*nj,ny=B*n+A*nj,nz=c*nk-s*ni,occ=v[i+6];
      const vx=ex-x,vy=ey-y,vz=ez-Z,inv=1/sqrt(vx*vx+vy*vy+vz*vz);
      let ndv=clamp((nx*vx+ny*vy+nz*vz)*inv);
      let sun=nx*.558+ny*.717+nz*.419;
      let reflectZ=2*ndv*nz-vz*inv, spec=max(0,2*ndv*sun-(vx*.558+vy*.717+vz*.419)*inv);
      const rim=(1-ndv)**3;
      let sky=smooth(-.1,.75,reflectZ),floorBounce=max(0,-nz);
      let l=sqrt(occ)*(.635+.25*nz-.15*nx-.08*ny+.11*floorBounce);
      let lum=light*(.87*max(0,sun)+.19*max(0,nx)*rim);
      let glint=(spec**26*126+spec**140*195)*light;
      let env=(10+18*sky+14*smooth(.09,.16,reflectZ)+33*rim);
      let base=(snow?(id===5?178:239):(id===1?21:id===3?12:33));
      if(idx===4&&mx>.309&&abs(my)<.042&&mz>-.035&&mz<.058)base=16;
      let paint=base>100;
      let indirect=base*l,metalness=paint?.41:id===1?.19:1.08;
      let sunlit=lum*occ*(paint?295:112)+glint*occ;
      let envLum=env*metalness*occ;
      let bounce=floorBounce*6+rim*(.22+max(0,sun))*69;
      let gl=indirect+envLum;
      let r=gl*.985+sunlit*1.44+bounce;
      let g=gl*1.005+sunlit*.84+bounce*.81;
      let b=gl*1.045+sunlit*.40+bounce*.49;
      if(idx===2&&mz>.024&&mz<.03){r=76;g=238;b=207}
      out[j+3]=min(275,r);out[j+4]=min(275,g);out[j+5]=min(268,b);
    }
    surface.triangles(faces);
  }
  for(let i=0;i<5;i++)draw(i,0,sway,h,0);
  for(let {x,y,z,side,fore,hip,knee} of legs) {
    for(let i=5;i<7;i++)draw(i,x,y-.0955*side,z,0,side,fore,fore*side);
    for(let i=7;i<9;i++)draw(i,x,y,z,hip,side);
    for(let i=9;i<11;i++)draw(i,x-.213*sin(hip),y,z-.213*cos(hip),knee,side);
  }
}


// The same route parameter drives leg travel, background, nearby actors and map.
const speed=.6, heading=Math.atan2(-.8,-.6), FX=cos(heading),FY=sin(heading),LX=-FY,LY=FX;
function route(u){
  const d=.218*cos(u*TAU/7.2);
  return [u*FX+d*LX,u*FY+d*LY];
}
const directions=(t)=>{const p=route(t*speed);return (d)=>{let v=route(t*speed+d);return [v[0]-p[0],v[1]-p[1]]}};
function crowd(t,models){
  let arr=[];
  function place(i,kind,x,y,vx,vy,h=1){
    const model=models[kind], rate=sqrt(vx*vx+vy*vy);
    arr.push({i,kind,x,y,vx,vy,h,model,yaw:atan2(vy,vx)+PI*.5,at:mod(i*.348+t*rate/(model.step*h),1)});
  }

  // Crossing pairs on the promenade. The endpoints of the performance match.
  const data=[
    [0, 2.2,11.9,1,14],[1, 2.95,12.16,1,14],
    [3,-2.4,10.1,-1,14],[1,-5.05,15.2,1,13],[0,-4.37,15.36,1,13],
    [1,.35,17.8,-1,18],[3,-.41,18,-1,18],
    [2, 6.18,16.1,-1,17.5],[0,8.6,19.1,1,19],[3,-7.3,19.64,1,19],
    [3, -1.34,8.2,-1,13.5]
  ];
  for(let i=0;i<data.length;i++){
    const [kind,x,y,sign,len]=data[i],vel=len/12*sign;
    const mark=-.218*(y+2),offset=mod(x+vel*t-mark+len*.5,len)-len*.5;
    place(i,kind,offset+mark,y,vel,0,1-.06*(i%2));
    let actor=arr[arr.length-1];
    actor.at=mod(i*.28+t*round(len/(actor.model.step*actor.h))/12,1);
    actor.fade=smooth(len*.5,len*.5-.95,abs(offset));
  }
  // Side lanes beyond the close camera's field of view.
  const lanes=[[-2.7,.5,.83,1.05],[2.58,.35,.34,1.55],[-.56,-3.12,1.75,.35],
     [-3.4,-1.92,.48,.96],[3,-2.4,.43,.7],[1,3.01,1.16,.36],[-.44,3.58,.6,.18]];
  const here=route(t*speed);
  for(let i=0;i<lanes.length;i++){
    const [cx,cy,rx,ry]=lanes[i];
    const sample=dt=>{
      const q=(t+dt)*TAU/12+i*1.76, onRoute=route((t+dt)*speed);
      return [cx+rx*sin(q)+onRoute[0]-here[0],cy+ry*cos(q)+onRoute[1]-here[1]]
    };
    const [x,y]=sample(0), [xx,yy]=sample(.01);
    place(20+i,[1,0,3,2,1,3,0][i],x,y,(xx-x)*100,(yy-y)*100);
    arr[arr.length-1].at=mod(i*.21+t*(i%2?8:10)/12,1);
    arr[arr.length-1].sample=sample;
  }
  return arr;
}
function drawPerson(s,c,actor,X,Y,F,z0) {
  const {model:m,at,yaw,h,x:ox,y:oy}=actor, co=cos(yaw),si=sin(yaw),y=at*m.clips.length;
  let k=floor(y),u=y-k,b=m.clips[k],e=m.clips[(k+1)%m.clips.length];
  const col=m.color,v=s.vert,n=m.n*3,peak=mix(m.peaks[k],m.peaks[(k+1)%m.clips.length],u)*h;
  if(s.fast){
    const core=s.fast;
    core.api.walk(n,core.pos(b),core.pos(e),core.pos(col),u,co,si,h,ox,oy,X,Y,F,c.a,c.b,c.c,c.s,c.up,c.d,c.p,peak,actor.kind);
    s.triangles(m.faces);
    return;
  }
  for(let i=0,j=0;i<n;i+=3,j+=6){
    const vx=mix(b[i],e[i],u)*h,vy=mix(b[i+1],e[i+1],u)*h,z=mix(b[i+2],e[i+2],u)*h;
    let x=ox+vx*co-vy*si,yy=oy+vx*si+vy*co;
    const aa=c.a*x+c.b*yy,vv=c.a*yy-c.b*x,iz=1/(c.d+c.c*vv-c.s*(z-c.up));
    v[j]=X+aa*F*iz;v[j+1]=Y-F*iz*(vv*c.s+(z-c.up)*c.c);v[j+2]=iz;
    const ax=mix(b[n+i],e[n+i],u),ay=mix(b[n+i+1],e[n+i+1],u);
    const nx=ax*co-ay*si,ny=ax*si+ay*co,nz=mix(b[n+i+2],e[n+i+2],u);
    let lit=max(0,nx*.558+ny*.717+nz*.419),ambient=.42+.15*nz+.22*c.p;
    let warm=lit*lit*76;
    const shade=(smooth(0,.36,z)*.25+.75)*(1-.19*c.p);
    v[j+3]=(col[i]*(ambient+lit*.56)+warm+9)*shade;
    v[j+4]=(col[i+1]*(ambient+lit*.32)+warm*.71+11)*shade;
    v[j+5]=(col[i+2]*(ambient+lit*.16)+warm*.38+15)*shade;
    if(c.p>.34&&peak-z<.14&&actor.kind!==2) {
      let amount=smooth(.132,.051,peak-z)*smooth(.34,.86,c.p);
      let cap=19+nz*8+clamp(lit)*21;
      v[j+3]=mix(v[j+3],cap+5,amount);v[j+4]=mix(v[j+4],cap,amount);v[j+5]=mix(v[j+5],cap-2,amount);
    }
  }
  s.triangles(m.faces);
}
function gradient(ctx,x,y,r,stops){
  const g=ctx.createRadialGradient(x,y,0,x,y,r);
  stops.forEach(([t,z])=>g.addColorStop(t,z));return g;
}
function shade(ctx,x,y,w,h,opacity,angle=0) {
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(w,h);
  ctx.globalAlpha*=opacity;
  ctx.fillStyle=gradient(ctx,0,0,1,[[0,'#090f14'],[.48,'rgba(11,15,16,.55)'],[1,'rgba(7,12,19,0)']]);
  ctx.fillRect(-1,-1,2,2);ctx.restore();
}
function shadow(ctx,cam,x,y,h,dx,dy,z,w,opacity) {
  // Project a soft, tapered contact shadow onto the ground plane.
  let a=cam.project(x,y,0),b=cam.project(x+dx*h,y+dy*h,0);
  if(a[2]<0||b[2]<0)return;
  let X=b[0]-a[0],Y=b[1]-a[1];
  shade(ctx,a[0]+X*.5,a[1]+Y*.5,sqrt(X*X+Y*Y)*.86+w*a[2],w*a[2]*z,opacity,atan2(Y,X));
}
function audience(ctx,panel,c,people,front){
  const list=people.map(o=>{
    let bottom=c.project(o.x,o.y,0),head=c.project(o.x,o.y,1.84*o.h);
    return {o,bottom,head};
  }).filter(v=>v.bottom[2]>0&&v.head[2]>0).sort((a,b)=>a.bottom[2]-b.bottom[2]);
  for(let {o,bottom,head} of list){
    const [x,y,f]=bottom,[xx,yy,f2]=head;
    const near=f>c.f/c.d*1.02;
    if(near!==front)continue;
    if(max(x,xx)+f*.65<0||min(x,xx)-f*.65>c.w||min(y,yy)>c.h+f||max(y,yy)<-f)continue;
    // Let the camera pass over nearby walkers without clipping through a torso.
    const far=smooth(.02,.13,f/c.h);
    let alpha=(.61+.38*far)*(1-smooth(.355,.52,f/c.h)*(1-smooth(.56,.92,c.p)));
    if(o.i>=20)alpha*=smooth(.175,.62,c.p);else alpha*=o.fade;
    if(alpha<.015)continue;
    ctx.save();ctx.globalAlpha=alpha;
    const scale=max(f,f2);
    const centerX=x*.5+xx*.5,centerY=y*.5+yy*.5;
    const distance=max(abs(xx-x),abs(yy-y));
    const span=max(distance+scale*.92,1.65*scale);
    const w=panel.w, ss=w/span;
    panel.clear();
    drawPerson(panel,c,o,(c.cx-centerX)*ss+w*.5,(c.cy-centerY)*ss+w*.5,c.f*ss,0);
    const screen=panel.flush();
    let k=.27+.73*smooth(.09,.56,c.p);
    shadow(ctx,c,o.x,o.y,1.32,-1.15,-1.55,k,.275,.46);
    shade(ctx,x,y,.46*f,k*.29*f,.62);
    const a=centerX-span/2,b=centerY-span/2;
    if(c.p<.31){
      ctx.save();ctx.translate(0,y*2);ctx.scale(1,-1);
      ctx.globalAlpha*=.115*(1-c.p*3);ctx.drawImage(screen,a,b,span,span);ctx.restore();
      
    }
    ctx.drawImage(screen,a,b,span,span);ctx.restore();
  }
}
function renderRobot(ctx,buffer,c,t,light,showReflection=true){
  const body=gait(t), f=c.f/c.d;
  const scale=buffer.dog.w/(f*1.16);
  const A=cos(body.yaw),B=sin(body.yaw);
  buffer.dog.clear();poseBody(buffer.dog,buffer.parts,c,body,scale,light);
  const screen=buffer.dog.flush();
  let w=buffer.dog.w/scale,h=buffer.dog.h/scale;
  const x0=c.cx-w*.5,y0=c.cy-h*.5;
  const p=c.p,ground=c.project(0,0,0);
  // Short soft reflected light on the damp stone.
  if(p<.11&&showReflection){
    ctx.save();ctx.globalAlpha=.112*(1-p*4.54);ctx.translate(0,ground[1]*2);ctx.scale(1,-1);
    ctx.drawImage(screen,x0,y0,w,h);ctx.restore();
  }
  const groundScale=.185+.815*c.s;
  shade(ctx,ground[0],ground[1],.56*f,.44*f*groundScale,.49);
  const sunX=-1.67,sunY=-1.32;
  for(let i=-2;i<=3;i++)shadow(ctx,c,.073*i*A,.073*i*B,.345,sunX,sunY,.86,.117,.31);
  for(let l of body.legs) {
    const x=(l.x+l.foot)*A-l.y*B,y=(l.x+l.foot)*B+l.y*A;
    let a=c.project(x,y),pr=1-clamp((l.footZ-.022)/.095);
    const fx=a[0],fy=a[1],z=a[2];
    shadow(ctx,c,x,y,.22,sunX,sunY,.69,.041,.46);
    shade(ctx,fx,fy,.113*z,.115*z*groundScale,.79*pr);
    shade(ctx,fx,fy,.051*z,.049*z*groundScale,.90*pr);
  }
  ctx.drawImage(screen,x0,y0,w,h);
}

function rand(n){
 const k=sin(n*134.431+11.89)*42731.976;return k-floor(k)
}
function worldPlane(ctx,c,t){
  const {w,h,p}=c,proj=(x,y)=>c.project(x,y);
  const focus=route(t*speed);
  ctx.save();ctx.lineWidth=1;ctx.lineJoin='round';
  let g=ctx.createLinearGradient(0,.52*h,0,h);
  g.addColorStop(0,'rgba(23,34,38,0)');g.addColorStop(.3,'rgba(28,36,43,.24)');g.addColorStop(1,'rgba(17,25,29,.34)');
  ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
  const alpha=smooth(.018,.31,p);
  if(p>0) {
    ctx.fillStyle=gradient(ctx,w*.66,h*.44,w*.73,[[0,'#3b5353'],[.4,'#263c3c'],[1,'#0b1c20']]);
    ctx.globalAlpha=alpha;ctx.fillRect(0,0,w,h);ctx.globalAlpha=1;
  }
  let d=.48,S=p<.16?0:13,dx=focus[0],dy=focus[1];
  // Finely cut stone, projected with full camera intrinsics.
  for(let j=-S;j<=S;j++){
    let row=j+floor(dy/d),y=row*d-dy;
    for(let i=-S;i<=S;i++){
      const col=i+floor(dx/.864),x=col*.864+mod(row,2)*.432-dx;
      if(p<.16)continue;
      let m=proj(x+d,y+d*.5);
      if(m[2]<0||m[0]<-m[2]||m[0]>w+m[2]||m[1]>h+m[2]||m[1]<-m[2])continue;
      let a=proj(x,y),b=proj(x+.864,y),f=proj(x+.864,y+d),e=proj(x,y+d);
      if(min(a[2],b[2],f[2],e[2])<=0)continue;
      const r=rand(row*0.33+col*10),v=alpha*.22+(1-alpha)*.16*smooth(.51,.87,m[1]/h);
      ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.lineTo(f[0],f[1]);ctx.lineTo(e[0],e[1]);ctx.closePath();
      ctx.fillStyle=r>.67?'#c1c6b5':'#031014';ctx.globalAlpha=(.2+abs(r-.67))*v*.37;ctx.fill();
      ctx.strokeStyle='#051315';ctx.lineWidth=max(.55,min(2.5,m[2]*.0022));ctx.globalAlpha=v;ctx.stroke();
    }
  }
  ctx.globalAlpha=1;
  if(alpha>.085){
    ctx.globalAlpha=alpha*.7;
    ctx.fillStyle='#99cebd';const pitch=.252;
    for(let j=-24;j<24;j++)for(let i=-30;i<30;i++){
      const pt=proj(i*pitch-mod(dx,pitch),j*pitch-mod(dy,pitch));
      if(pt[2]<1||pt[0]<0||pt[0]>w||pt[1]<0||pt[1]>h)continue;
      const sz=clamp(pt[2]/185)+.55;
      ctx.fillRect(pt[0],pt[1],sz,sz);
    }
  }
  ctx.restore();
}
function backdrop(ctx,c,t,bg) {
  const {w,h,p}=c;
  ctx.fillStyle='#283e3f';ctx.fillRect(0,0,w,h);
  if(p<.32){
    const narrow=1-smooth(.84,1.42,w/h);
    let width=max(h*bg.width/bg.height*1.126,w*1.045),height=width*bg.height/bg.width;
    const x=mix(w*.649-width*.679,w*.56-width*.665,narrow)+c.f*c.b*.44;
    const y=c.cy-.582*height-c.f*c.s*.91;
    const left=min(0,max(w-width,x));
    ctx.drawImage(bg,left,y,width,height);
    c.sun=[left+width*.902,y+height*.182];
    if(y+height<h) {
      const rest=y+height;
      ctx.fillStyle='#252b2d';ctx.fillRect(0,rest,w,h-rest);
      const fill=ctx.createLinearGradient(0,rest-.22*h,0,rest);
      fill.addColorStop(0,'rgba(37,43,45,0)');fill.addColorStop(1,'rgba(37,43,45,1)');
      ctx.fillStyle=fill;ctx.fillRect(0,rest-.22*h,w,.22*h+1);
    }
  }

  worldPlane(ctx,c,t);
}
export class Riverside{
  constructor(make,dog,human,back,quality=1){
    this.make=make;this.quality=quality;
    this.parts=machine(dog);this.people=walkers(human);this.bg=back;
    this.closeShot=new Surface(make,round(864*quality),round(802*quality));
    this.wideShot=new Surface(make,368,348);this.dog=this.closeShot;
    this.figure=new Surface(make,quality<1?214:262,quality<1?214:262);
  }
  companionBox(t,narrow){
    if(!this.catModule)return null;
    const c=new Camera(narrow?912:1920,narrow?1472:1024,0,0,true);
    const k=this.catModule.kittenPose(t,route(t*speed));
    const [x,y,f]=c.project(k.x,k.y,.17);
    return [x-.014*f,y,.371*f,.383*f]
  }
  withKitten(module){
    this.catModule=module;
    const size=this.quality>1?900:244;
    this.catClose=new Surface(this.make,size,size);
    this.catFar=new Surface(this.make,196,196);
    return this;
  }
  accelerate(api){
    const core=new RasterCore(api);
    core.setup(this.closeShot);core.setup(this.wideShot);core.setup(this.figure);
  }
  draw(ctx,w,h,t,p=0,turn=0){
    const c=new Camera(w,h,p,turn,!!this.catModule),people=crowd(t,this.people);
    if(this.catModule)c.kitten=this.catModule.kittenPose(t,route(t*speed));
    const light=.86+.085*sin(t*.52359878)+.052*sin(t*2.0943951-.44);
    backdrop(ctx,c,t,this.bg);
    if(p>.15&&this.map)this.map(ctx,c,t,people);
    audience(ctx,this.figure,c,people,false);
    this.dog=p>.43?this.wideShot:this.closeShot;
    const kitten=c.kitten,drawCat=()=>this.catModule.showKitten(ctx,p>.41?this.catFar:this.catClose,c,kitten,p>.41?.21:this.quality,shade,shadow);
    const behind=kitten&&c.project(kitten.x,kitten.y,.16)[2]<c.project(0,0,.28)[2];
    if(behind)drawCat();
    renderRobot(ctx,this,c,t,light);
    if(kitten&&!behind)drawCat();
    audience(ctx,this.figure,c,people,true);
    sunny(ctx,c,t);
    return c;
  }
}


function sunny(ctx,c,t) {
  const {p,w,h}=c;if(p>.32)return;
  ctx.save();let amp=smooth(.32,0,p);
  const tr=t*TAU/12;
  let [x,y]=c.sun||[w,h*.145];
  ctx.globalCompositeOperation='screen';
  ctx.globalAlpha=amp*(.78+.14*sin(tr*3)+.08*cos(tr*7));
  const r=h*.875;
  ctx.fillStyle=gradient(ctx,x,y,r,[[0,'#ffce79'],[.1,'rgba(255,190,91,.43)'],[.43,'rgba(253,174,92,.135)'],[1,'rgba(255,173,85,0)']]);
  ctx.fillRect(x-r,y-r,2*r,2*r);
  // Fine glints drifting in the illuminated air.
  for(let i=0;i<40;i++){
    const f=rand(i+16);
    const u=w*(.19+rand(i)*.86)+.038*w*sin(tr+43*i);
    let v=h*(.06+rand(i+11.3)*.7-.059*cos(tr+6*i));
    let R=(.4+1.7*f**4)*h/940;
    ctx.globalAlpha=amp*(.1+.59*max(0,sin(tr*(1+i%3)+i*2.013))**5)*(.3+.7*f);
    ctx.beginPath();ctx.arc(u,v,R,0,TAU);ctx.fillStyle='#ffefb6';ctx.fill();
  }
  ctx.restore();
}


// World-space trajectory rendering. Circular clearances and the field of view
// are visual guides for the illustration, not a benchmark measurement.
Riverside.prototype.map=function(g,c,t,people) {
  const a=smooth(.19,.77,c.p);
  if(a<=0)return;
  const p=c.project(0,0,.01),unit=p[2],ratio=clamp(unit/105)+.21;
  const green='#80ffcf',white='#d2fff1',amber='#ffc68b';
  g.save();g.lineJoin=g.lineCap='round';
  function curve(fn,n=50,cycle=false) {
    g.beginPath();let on=false;
    for(let i=0;i<=n;i++){
      let [x,y,z=.018]=fn(i/n),q=c.project(x,y,z);
      if(q[2]<0||q[2]>unit*3){on=false;continue}
      if(!on)g.moveTo(q[0],q[1]);else g.lineTo(q[0],q[1]);on=true;
    }
    if(cycle)g.closePath();
  }
  function stroke(color,w,amount){g.globalAlpha=amount*a;g.strokeStyle=color;g.lineWidth=w*ratio;g.stroke()}
  function fill(color,amount){g.globalAlpha=amount*a;g.fillStyle=color;g.fill()}
  function halo(x,y,r){
    curve(v=>[x+r*cos(v*TAU),y+r*sin(v*TAU)],52,true);
  }
  // Near-field scan. A ray stops at the first body it encounters.
  const nearby=people.filter(o=>o.i>=20&&o.x*o.x+o.y*o.y<29);
  const heading=gait(t).yaw;
  let rays=[];
  for(let i=0;i<=160;i++){
    let theta=heading+1.08*(2*i/160-1),dx=cos(theta),dy=sin(theta);
    let dist=3.82;
    for(let o of nearby){
      const f=o.x*dx+o.y*dy,d=o.x*dy-o.y*dx;
      if(abs(d)<.34&&f>0)dist=min(dist,f-sqrt(.34*.34-d*d));
    }
    rays.push([dx*dist,dy*dist]);
  }
  const fan=g.createRadialGradient(p[0],p[1],0,p[0],p[1],unit*4.3);
  fan.addColorStop(0,'rgba(116,255,209,.32)');fan.addColorStop(.65,'rgba(56,252,167,.10)');fan.addColorStop(1,'rgba(56,252,192,0)');
  curve(v=>v===0||v===1?[0,0]:rays[round(v*162)-1],162,true);fill(fan,.94);
  for(let i=0;i<rays.length;i+=3){
    const [dx,dy]=rays[i];
    curve(v=>[v*dx,v*dy],1);stroke(green,.72,.14);
  }
  for(let j=1;j<=4;j++){
    const r=.94*j;
    curve(v=>[r*cos(heading+2.16*(v-.5)),r*sin(heading+2.16*(v-.5))],72);stroke(green,1.05,.48-j*.067);
  }
  for(let o of nearby){
    const [px,py,s]=c.project(o.x,o.y);
    if(s<=0||px< -s*2||py< -s*2||px>c.w+s*2||py>c.h+2*s)continue;
    const theta=atan2(o.vy,o.vx);
    const lineAt=o.sample;
    const glow=g.createRadialGradient(px,py,.12*s,px,py,.72*s);
    glow.addColorStop(0,'rgba(255,169,84,.29)');glow.addColorStop(1,'rgba(255,142,67,.016)');
    halo(o.x,o.y,.65);fill(glow,.96);
    halo(o.x,o.y,.54);stroke(amber,1.35,.88);
    g.setLineDash([2*ratio,5*ratio]);halo(o.x,o.y,.625);stroke(amber,.97,.5);g.setLineDash([]);
    for(let j=0;j<11;j++) {
      curve(v=>lineAt(-1.72+(j+.5*v)*.135),3);stroke(amber,2.4,(j+1)/15);
    }
    for(let j=0;j<7;j++) {
      curve(v=>lineAt(.24+(j+.64*v)*.143),3);stroke(amber,2.1,(8-j)/11);
    }
    const mark=.54,normal=theta+PI*.5;
    curve(v=>[o.x+mark*cos(theta)+(v-.5)*.136*cos(normal),o.y+mark*sin(theta)+(v-.5)*.136*sin(normal)],2);stroke('#fff5de',3,.99);
  }
  if(c.kitten){
    const k=c.kitten;
    halo(k.x,k.y,.222);stroke('#ffdb9c',1.25,.89);
    for(let i=0;i<7;i++){
      curve(q=>k.sample(-1.59+.178*(i+.63*q)),3);stroke('#ffdb9c',1.88,.084*(i+1))
    }
  }
  // The same continuous path used to position the quadruped, behind and ahead of it.
  const pos=directions(t),reach=mix(1.4,10,smooth(.23,.93,c.p));
  curve(v=>pos((2*v-1)*reach),172);
  stroke('#10d7ac',17,.13);stroke('#17e4b8',7,.19);stroke(green,3.05,.97);
  for(let i=-9;i<=9;i++) {
    const d=i*.8-mod(t*speed,.8);if(abs(d)>reach||abs(d)<.46)continue;
    const [x,y]=pos(d);halo(x,y,.047);fill('#164d44',1);stroke(white,1.8,1);
  }
  halo(0,0,.5);stroke(green,1.35,.93);halo(0,0,.57);stroke(green,1,.44);
  g.restore();
}

