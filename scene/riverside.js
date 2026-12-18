import {Riverside} from './stage.js?v=hd1';
const withKitten=document.documentElement.classList.contains('with-kitten');
const $=s=>document.querySelector(s), root=$('.cover'), vid=$('#street'), layer=$('#aerial');
const main=$('#lift'), play=$('#run'), seek=$('#seek'), expand=$('#screen'), announcement=$('#view-note');
const cn=()=>document.documentElement.lang==='zh-CN';
const low=matchMedia('(prefers-reduced-motion: reduce)'), portrait=matchMedia('(max-aspect-ratio: 19/20)');
const reduced=()=>low.matches||!!navigator.connection?.saveData;
const ctx=layer.getContext('2d',{alpha:false,willReadFrequently:true});
const canvas=(w,h)=>{let c=document.createElement('canvas');c.width=w;c.height=h;return c};
let scrubbing=false;
let geometry=null,pending,down=null,pressed=false,locked=false,seen=true,armed=!reduced();
let progress=0,turn=0,anim=0,stamp=0,idleQuality=0,freezeTime=0,sourceURL='',movieFailed=false,raf=0,clock=0;
// Pick a single rendition for the physical area covered by object-fit: cover.
// A larger file is only requested for a larger display, on a suitable connection.
const failedRenditions=new Set();
function coverFile(name){
  const vertical=portrait.matches;
  const base='scene/'+name;
  const normal=base+(vertical?'-mobile':'')+'.mp4';
  const enhanced=base+(vertical?'-tall':'-uhd')+'.mp4';
  const network=navigator.connection;
  if(!withKitten||failedRenditions.has(enhanced)||network?.saveData||
     ['slow-2g','2g','3g'].includes(network?.effectiveType))return normal;
  const ratio=window.devicePixelRatio||1;
  const needsDetail=ratio*Math.max(root.clientWidth/(vertical?912:1920),
                                    root.clientHeight/(vertical?1472:1024))>1;
  return needsDetail&&vid.canPlayType('video/mp4; codecs="avc1.640033"') ? enhanced : normal;
}
function smallerFile(file){
  if(!file||!(/-(uhd|tall)\.mp4$/).test(file)||failedRenditions.has(file))return false;
  failedRenditions.add(file);
  return true;
}
const ease=x=>x*x*(3-2*x),up=()=>pressed||locked;
function say(english,chinese){announcement.textContent=cn()?chinese:english}
const binary=async path=>{
  const res=await fetch(new URL(path,import.meta.url));
  if(!res.ok)throw Error('Scene unavailable');return res.arrayBuffer()
};
const img=async path=>{const im=new Image();im.src=new URL(path,import.meta.url).href;await im.decode();return im};
const accelerate=async()=>{
  try{return (await WebAssembly.instantiate(await binary('engine.wasm'))).instance.exports}
  catch{return null}
};
// The optional cutaway is only requested after a deliberate tap on the kitten.
// The regular film and the clock for the 3D view stay on the exact same frame.
const paw=withKitten?document.createElement('button'):null;
const cut=withKitten?document.createElement('video'):null;
let watching=false,cutPaused=false,holdPaw=0,fit=null,cutRequest=0;
function updateTarget(t){
  if(!paw||!fit)return;
  const {narrow,scale,left,top}=fit;
  let [x,y,w,h]=geometry?.companionBox(t,narrow)||(narrow?[646,1036,191,198]:[1641,677,304,321]);
  if(watching){
    [x,y,w,h]=narrow?[451,929,535,636]:[1337,516,618,672];
  }
  paw.style.width=Math.max(44,w*scale)+'px';
  paw.style.height=Math.max(44,h*scale)+'px';
  paw.style.transform='translate3d('+(left+x*scale).toFixed(2)+'px,'+(top+y*scale).toFixed(2)+'px,0) translate(-50%,-50%)'
}
function measureTarget(){
  if(!paw)return;
  const narrow=portrait.matches,w=narrow?912:1920,h=narrow?1472:1024;
  const scale=Math.max(root.clientWidth/w,root.clientHeight/h);
  const [xp,yp]=getComputedStyle(watching?cut:vid).objectPosition.split(' ').map(parseFloat);
  fit={narrow,scale,left:(root.clientWidth-w*scale)*xp*.01,top:(root.clientHeight-h*scale)*yp*.01};
  updateTarget(movieFailed?freezeTime:vid.currentTime||0)
}
function closeCut(resume=true){
  if(!watching)return;
  cutRequest++;watching=cutPaused=false;
  cut.pause();root.classList.remove('is-grooming','cut-wait');
  measureTarget();
  if(resume)sync();
}
function cutFailure(id){
  if(!watching||id!==cutRequest)return;
  if(smallerFile(cut.getAttribute('src'))){
    cut.src=coverFile('paw');cut.load();if(!cutPaused)playCut();return;
  }
  closeCut();
  say('Kitten clip unavailable. Tap the kitten to retry.','小猫片段暂时无法播放，可以点它重试。')
}
function playCut(){
  const id=++cutRequest;
  cut.play().catch(err=>{if(err.name!=='AbortError')cutFailure(id)})
}
function openCut(){
  if(watching){closeCut();return}
  if(up()||progress||!seen)return;
  watching=true;cutPaused=false;
  sync();root.classList.add('cut-wait');
  const file=coverFile('paw');
  if(cut.getAttribute('src')!==file||cut.error){cut.src=file;cut.load()}
  else cut.currentTime=0;
  playCut();
}
if(paw){
  paw.id='kitten-target';paw.type='button';
  root.insertBefore(paw,$('.dashboard'));
  cut.className='paw-film';cut.preload='none';cut.defaultMuted=cut.muted=true;
  cut.playsInline=true;cut.disablePictureInPicture=true;cut.tabIndex=-1;
  layer.after(cut);
  paw.addEventListener('click',e=>{if(e.detail===0)openCut()});
  cut.addEventListener('playing',()=>{
    if(!watching){cut.pause();return}
    root.classList.remove('cut-wait');root.classList.add('is-grooming');
    measureTarget();labels();
  });
  cut.addEventListener('ended',()=>closeCut());
  cut.addEventListener('error',()=>cutFailure(cutRequest));
  new ResizeObserver(measureTarget).observe(root);
  window.addEventListener('resize',measureTarget);
  measureTarget()
}


function preload(){
  if(pending)return pending;
  root.classList.remove('is-error');
  pending=Promise.all([binary('quadruped.bin'),binary('walk.bin'),img('bund.webp'),accelerate(),
    withKitten?import('./kitten.js'):null
  ]).then(([dog,people,bg,accel,kitten])=>{
    geometry=new Riverside(canvas,dog,people,bg,portrait.matches ? .416 : .475);
    if(kitten){geometry.withKitten(kitten);measureTarget()}
    if(accel)geometry.accelerate(accel);
    // Warm the mesh and drawing code before the first gesture.
    if(!up()&&!movieFailed){
      const off=canvas(340,182),sink=off.getContext('2d');
      const warm=()=>{if(!up()&&!progress&&seen&&!document.hidden)geometry.draw(sink,340,182,0,.74,0)};
      if(window.requestIdleCallback)requestIdleCallback(warm);else setTimeout(warm,660)
    }

    root.classList.remove('is-loading');
    if(up()||movieFailed)request();
    return geometry;
  }).catch(()=>{
    pending=null;
    root.classList.remove('is-loading');
    if(up()){
      pressed=locked=false;down=null;
      say('Unable to load. Click to retry.','场景加载失败，点击重试。');
      root.classList.add('is-error');sync();
    }
  });
  return pending;
}
function labels(){
  const playing=watching?!cutPaused:armed&&!up();
  if(paw){
    const label=watching?(cn()?'返回散步画面':'Return to the walk'):(cn()?'看小猫舔爪子':'Watch the kitten groom its paw');
    paw.setAttribute('aria-label',label);paw.setAttribute('aria-pressed',String(watching))
  }
  play.setAttribute('aria-label',cn()?(playing?'暂停演示':'播放演示'):(playing?'Pause simulation':'Play simulation'));
  $('#run use').setAttribute('href',playing?'#pause':'#transport');
  main.setAttribute('aria-pressed',String(up()));
  main.setAttribute('aria-label',cn()?(up()?'返回地面视角':'按住查看俯视图，或单击切换'):(up()?'Return to street view':'Hold for aerial view or click to toggle'));
  let full=document.fullscreenElement;
  expand.setAttribute('aria-label',cn()?(full?'退出全屏':'全屏'):(full?'Exit full screen':'Full screen'));
  $('#screen path').setAttribute('d',full?'M9 3v6H3m18 0h-6V3m0 18v-6h6M3 15h6v6':'M3.5 9V3.5H9m6 0h5.5V9m0 6v5.5H15m-6 0H3.5V15');
}
function timeline(time){
  updateTarget(time);
  seek.value=time;
  seek.style.setProperty('--progress',(100*time/12).toFixed(3)+'%');
  seek.setAttribute('aria-valuetext',cn()?time.toFixed(1)+' 秒，共 12 秒':time.toFixed(1)+' of 12 seconds');
}
function moving(){return !watching&&!scrubbing&&armed&&seen&&!document.hidden&&!up()&&progress===0}
function nextTime(){
  raf=0;
  if(!moving()||movieFailed)return;
  timeline(vid.currentTime);
  if(!vid.paused)raf=requestAnimationFrame(nextTime);
}
function setMovie(){
  if(movieFailed)return;
  const newURL=coverFile(withKitten?'kitten':'riverside');
  if(sourceURL===newURL)return;
  let t=vid.currentTime||freezeTime;
  sourceURL=newURL;
  vid.classList.remove('ready');
  vid.src=sourceURL;
  vid.muted=true;vid.defaultMuted=true;
  vid.load();
  if(t>.001)vid.currentTime=t;
}
function sync(){
  if(watching&&(!seen||document.hidden||up()))closeCut(false);
  if(!up()&&announcement.textContent)announcement.textContent='';
  root.classList.toggle('is-up',up());
  root.classList.toggle('is-locked',locked);
  root.classList.toggle('is-loading',up()&&!geometry);
  if(up())preload();
  if(!moving()){vid.pause()}
  else if(movieFailed){preload();request()}
  else{
    setMovie();vid.play().catch(e=>{
      if(e.name==='NotAllowedError'&&moving()){armed=false;labels()}
    });
  }
  labels();
}
function setSize(fine=false){
  const narrow=portrait.matches,ratio=narrow?912/1472:1920/1024;
  const physicalWidth=Math.max(root.clientWidth,root.clientHeight*ratio)*(window.devicePixelRatio||1);
  const width=narrow?(fine?Math.min(1368,Math.max(850,physicalWidth)):568):
                     (fine?Math.min(2880,Math.max(1240,physicalWidth)):1136);
  const height=Math.round(width/ratio);
  if(layer.width!==width||layer.height!==height){layer.width=width;layer.height=height}
}
function paint(p,fine){
  if(!geometry)return;
  setSize(fine);
  geometry.draw(ctx,layer.width,layer.height,freezeTime,p,turn*ease(p));
  layer.style.opacity=movieFailed?'1':String(Math.min(1,p*27));
  root.style.setProperty('--lift',p.toFixed(4));
  layer.hidden=false;
}
let watchdog=0;
function request(){
  if(anim)return;
  anim=requestAnimationFrame(step);
  // Camera travel uses wall time even if a slow compositor drops an animation frame.
  watchdog=setTimeout(step,37);
}
function step(){
  if(!anim)return;
  cancelAnimationFrame(anim);clearTimeout(watchdog);anim=0;
  const now=performance.now();
  if(!geometry||!seen||document.hidden){stamp=0;return}
  const dt=stamp?Math.max(0,now-stamp):19;
  stamp=now;
  const goal=up()?1:0;
  if(low.matches)progress=goal;
  else progress=goal?Math.min(1,progress+dt/915):Math.max(0,progress-dt/775);
  if(progress===0&&!goal){
    stamp=0;turn=0;root.style.setProperty('--lift','0');
    if(movieFailed){
      if(moving()){freezeTime=(freezeTime+(clock?Math.min(now-clock,125):0)/1000)%12;clock=now;timeline(freezeTime);request()}
      paint(0,false);
    }else{layer.hidden=true;sync()}
    return;
  }
  clock=0;
  if(progress!==goal)request();
  paint(ease(progress),false);
  if(progress!==goal)return;
  {
    stamp=0;
    clearTimeout(idleQuality);
    idleQuality=setTimeout(()=>{if(up()&&progress===1&&!anim)paint(1,true)},95);
  }
}
function freeze(){
  closeCut(false);
  if(progress===0){
    if(!movieFailed)freezeTime=vid.currentTime||0;
    timeline(freezeTime);
  }
  sync();request()
}
function back(){
  down=null;pressed=locked=false;clock=0;
  root.classList.remove('is-loading');sync();request();
}
function toggleView(){
  if(up()){back();return}
  locked=true;freeze();
  say('Aerial view. Drag to orbit. Click to return.','已进入俯视图。左右拖动可旋转，单击返回。');
}
function scrub(t){
  closeCut(false);
  if(!movieFailed){setMovie();vid.currentTime=t}
  freezeTime=t;timeline(t);
  if(up()||progress||movieFailed){preload();request()}
}
vid.addEventListener('playing',()=>{vid.classList.add('ready');if(!raf)raf=requestAnimationFrame(nextTime)});
vid.addEventListener('loadeddata',()=>vid.classList.add('ready'));
vid.addEventListener('seeked',()=>{if(!up())timeline(vid.currentTime)});
vid.addEventListener('error',()=>{
  if(!sourceURL)return;
  if(smallerFile(sourceURL)){
    setMovie();sync();return;
  }
  movieFailed=true;vid.classList.remove('ready');
  preload();request();
});
play.addEventListener('click',()=>{
  if(watching){
    cutPaused=!cutPaused;
    if(cutPaused)cut.pause();else playCut();
    labels();return
  }
  if(up()){armed=true;back();return}
  armed=!armed;clock=0;sync();
});
seek.addEventListener('input',()=>scrub(Number(seek.value)));
seek.addEventListener('pointerdown',()=>{closeCut(false);scrubbing=true;vid.pause();clock=0});
function finishSeek(){if(scrubbing){scrubbing=false;sync()}}
window.addEventListener('pointerup',finishSeek);
window.addEventListener('pointercancel',finishSeek);
seek.addEventListener('change',sync);
seek.addEventListener('pointercancel',sync);
function activateOrbit(){
  clearTimeout(holdPaw);
  if(!down?.onCat)return;
  down.onCat=false;pressed=true;freeze()
}
const valid=e=>!e.target.closest('nav,.institute,.playback,a');
root.addEventListener('pointerdown',e=>{
  if(!valid(e)||e.button!==0||!e.isPrimary||down)return;
  if(e.pointerType==='mouse')e.preventDefault();
  down={id:e.pointerId,time:e.timeStamp,x:e.clientX,angle:turn,wasLocked:locked,moved:false};
  root.setPointerCapture(e.pointerId);
  if(e.target===paw&&!up()&&!progress){
    down.onCat=true;
    holdPaw=setTimeout(activateOrbit,365);
    return;
  }
  pressed=true;freeze();
});
root.addEventListener('pointermove',e=>{
  if(!down||down.id!==e.pointerId)return;
  const dx=e.clientX-down.x;
  if(!down.moved&&Math.abs(dx)<5)return;
  if(down.onCat)activateOrbit();
  down.moved=true;
  turn=down.angle-5.25*dx/root.clientWidth;request();
});
function end(e){
  if(!down||e.pointerId!==down.id)return;
  const pointer=down;down=null;
  if(root.hasPointerCapture(e.pointerId))root.releasePointerCapture(e.pointerId);
  clearTimeout(holdPaw);
  if(pointer.onCat){
    if(e.type==='pointerup')openCut();
    return
  }
  pressed=false;
  let tap=!pointer.moved&&e.timeStamp-pointer.time<365;
  if(e.type==='pointerup'){
    locked=pointer.wasLocked?!tap:tap;
    if(locked)say('Aerial view. Drag to orbit. Click to return.','已进入俯视图。左右拖动可旋转，单击返回。')
  }else locked=pointer.wasLocked;
  sync();request();
}
for(const type of ['pointerup','pointercancel','lostpointercapture'])root.addEventListener(type,end);
root.addEventListener('contextmenu',e=>{if(down)e.preventDefault()});
main.addEventListener('click',e=>{if(e.detail===0)toggleView()});
addEventListener('keydown',e=>{
  if(!seen||e.metaKey||e.ctrlKey||e.altKey)return;
  if(e.key==='Escape'){if(watching)closeCut();else back();return}
  const editing=e.target.closest('button,input,a');
  if(!editing&&e.code==='Space'){
    e.preventDefault();if(e.repeat||down||locked)return;
    pressed=true;freeze();
  }
  if(up()&&!e.target.matches('input')&&['ArrowRight','ArrowLeft'].includes(e.key)){
    e.preventDefault();turn+=(e.key==='ArrowRight'?-.16:.16);request()
  }
});
addEventListener('keyup',e=>{if(e.code==='Space'&&pressed&&!down){pressed=false;sync();request()}});
addEventListener('blur',()=>{if(pressed&&!locked)back()});
if(document.fullscreenEnabled&&root.requestFullscreen){
  expand.hidden=false;
  expand.addEventListener('click',async()=>{
    try{if(document.fullscreenElement)await document.exitFullscreen();else await root.requestFullscreen()}catch{say('Full screen unavailable','当前浏览器无法全屏')}
  });
  document.addEventListener('fullscreenchange',labels);
}
document.addEventListener('visibilitychange',()=>{sync();if(up()||progress)request()});
new MutationObserver(()=>{
  labels();
  if (locked) say('Aerial view. Drag to orbit. Click to return.','已进入俯视图。左右拖动可旋转，单击返回。');
  if (!scrubbing) timeline(up() || movieFailed ? freezeTime : vid.currentTime || 0);
}).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
portrait.addEventListener('change',()=>{closeCut(false);measureTarget();if(sourceURL)setMovie();sync();if(up()||movieFailed)request()});
let resizeFilm;
window.addEventListener('resize',()=>{
  clearTimeout(resizeFilm);
  resizeFilm=setTimeout(()=>{
    if(up()||progress||movieFailed){request();return}
    if(!withKitten||!seen||watching||scrubbing||!sourceURL||!moving())return;
    const requested=coverFile('kitten');
    if(requested!==sourceURL&&/-(uhd|tall)\.mp4$/.test(requested))sync();
  },350);
});
low.addEventListener('change',()=>{armed=!reduced();sync()});
if('IntersectionObserver' in window)new IntersectionObserver(([entry])=>{
  seen=entry.isIntersecting&&entry.intersectionRatio>.025;
  if(!seen&&up())back();else sync();
  if(seen&&(progress||up()))request()
},{threshold:[0,.025]}).observe(root);
sync();
if(!navigator.connection?.saveData)window.setTimeout(preload,350);
