// Public Klei forum image and Steam store previews. Never send a cluster name or a page URL.
const wandaURL = 'https://cdn.forums.klei.com/monthly_2021_09/dst_menu_wanda_1.gif.167f5a3ded29b9affdaf792ff9537452.gif';
const steam = 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/322330/extras/';
const movies = {Master:'e79a10ee78770f20959589563d2ddab5', Caves:'c7484221486075c97425349eb6c8411f'};
const preference = 'camp-home-motion';
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const allowed = () => localStorage.getItem(preference) === 'on' ||
  (localStorage.getItem(preference) !== 'off' && !reduce.matches && !navigator.connection?.saveData);
let session, forumImage;

export function clearScenes(){
  if(!session)return;
  session.controller.abort();
  session.watch?.disconnect();
  for(const el of session.media){
    if(el===forumImage && allowed() && navigator.onLine){
      el.remove();
      continue;
    }
    if(el.tagName==='VIDEO') el.pause();
    el.removeAttribute('src');
    if(el.tagName==='VIDEO') el.load();
    el.remove();
  }
  session=null;
  document.documentElement.classList.remove('live-camp');
}

function label(el,on){
  el.setAttribute('aria-pressed',String(on));
  el.setAttribute('aria-label',on?'切换为静态画面':'开启动态画面');
  el.title=el.getAttribute('aria-label');
  el.innerHTML='<svg viewBox="0 0 20 20" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="'+
    (on?'M4 3h4v14H4zm8 0h4v14h-4z':'M4 2l14 8-14 8z')+'"/></svg><span>'+(on?'关闭动效':'开启动效')+'</span>';
}

export function mountScenes(){
  clearScenes();
  const btn=document.querySelector('.motion-switch');
  if(!btn)return;
  const on=allowed();
  label(btn,on);
  if(!on)return;
  document.documentElement.classList.add('live-camp');
  const controller=new AbortController();
  const {signal}=controller;
  const media=[];
  session={controller,media};
  if(!navigator.onLine)return;
  const hero=document.querySelector('.heroart');
  const gif=forumImage??=new Image();
  gif.alt='';
  gif.setAttribute('aria-hidden','true');
  gif.className='forum-image';
  gif.referrerPolicy='no-referrer';
  // The public forum GIF is large. Browsers can already display its first frames while streaming.
  let probe;
  const reveal=()=>{
    if(signal.aborted || gif.naturalWidth!==768 || gif.naturalHeight!==432)return;
    clearTimeout(probe);
    if(gif.isConnected)return;
    hero.append(gif);
    hero.classList.add('forum-loaded');
  };
  const checkFirstFrame=()=>{
    if(signal.aborted || gif.complete)return;
    if(gif.naturalWidth===768 && gif.naturalHeight===432)probe=setTimeout(reveal,800);
    else probe=setTimeout(checkFirstFrame,220);
  };
  gif.addEventListener('load',reveal,{signal,once:true});
  gif.addEventListener('error',()=>{
    clearTimeout(probe);
    hero.classList.remove('forum-loaded');
    gif.remove();
  },{signal,once:true});
  signal.addEventListener('abort',()=>{
    clearTimeout(probe);
    hero.classList.remove('forum-loaded');
  },{once:true});
  media.push(gif);
  if(!gif.hasAttribute('src') || (gif.complete && !gif.naturalWidth))gif.src=wandaURL;
  if(gif.complete)reveal();
  else checkFirstFrame();

  // Avoid decoding both previews while the user is away from the panel.
  const visible=new Set();
  const sync=()=>{
    for(const video of media){
      if(video.tagName!=='VIDEO')continue;
      if(document.hidden || !visible.has(video.parentElement)){
        video.pause();
      }else if(video.paused){
        video.play().catch(()=>{if(!signal.aborted)video.classList.remove('playing')});
      }
    }
  };
  session.watch=new IntersectionObserver(items=>{
    if(signal.aborted)return;
    for(const item of items){
      if(item.isIntersecting) visible.add(item.target);
      else visible.delete(item.target);
    }
    sync();
  });
  document.addEventListener('visibilitychange',sync,{signal});
  for(const region of document.querySelectorAll('button.region')){
    const hash=movies[region.dataset.region];
    if(!hash)continue;
    const video=document.createElement('video');
    video.muted=true;
    video.defaultMuted=true;
    video.playsInline=true;
    // Each Steam clip is a montage. Keep only the matching farm or ruins view in the player.
    const cave=region.dataset.region==='Caves';
    const end=cave?1.01:2.43;
    video.defaultPlaybackRate=cave ? .48 : .75;
    video.playbackRate=video.defaultPlaybackRate;
    video.loop=true;
    let frame;
    const replay=()=>{
      if(signal.aborted || video.paused)return;
      if(video.currentTime>=end && !video.seeking)video.currentTime=0;
      frame=requestAnimationFrame(replay);
    };
    video.addEventListener('play',()=>{
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(replay);
    },{signal});
    signal.addEventListener('abort',()=>cancelAnimationFrame(frame),{once:true});
    video.preload='none';
    video.disablePictureInPicture=true;
    video.disableRemotePlayback=true;
    video.className='store-preview';
    video.setAttribute('aria-hidden','true');
    video.tabIndex=-1;
    const extension=video.canPlayType('video/webm; codecs="vp9"')?'webm':'mp4';
    video.src=steam+hash+'.'+extension+'?t=1797535746';
    const hide=()=>video.classList.remove('playing');
    video.addEventListener('playing',()=>video.classList.add('playing'),{signal});
    video.addEventListener('error',hide,{signal});
    video.addEventListener('waiting',()=>{if(!video.seeking)hide()},{signal});
    media.push(video);
    region.prepend(video);
    session.watch.observe(region);
  }
}

export function toggleScenes(){
  localStorage.setItem(preference,allowed()?'off':'on');
  mountScenes();
}
window.addEventListener('online',mountScenes);
window.addEventListener('offline',mountScenes);
reduce.addEventListener('change',mountScenes);
window.addEventListener('storage',event=>{if(event.key===preference)mountScenes()});

