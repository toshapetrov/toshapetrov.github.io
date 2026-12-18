(()=>{
 const link=document.querySelector('#room-entry')
 if(!link)return
 const hole=link.querySelector('.aperture')
 const reduced=matchMedia('(prefers-reduced-motion: reduce)')
 let press,skipClick=false,entering=false,mask,timer
 function position(){
  const y=link.getBoundingClientRect().top+link.offsetHeight/2
  link.style.setProperty('--shift',Math.max(49-y,Math.min(0,innerHeight-49-y))+'px')
 }
 let discovery
 function open(){
  position()
  if(link.classList.contains('open'))return
  link.classList.add('open')
  clearTimeout(discovery)
  discovery=setTimeout(()=>{
   const r=hole.getBoundingClientRect()
   if(!entering&&!document.hidden&&link.classList.contains('open')&&r.width>90&&r.bottom>0&&r.top<innerHeight)
    window.dispatchEvent(new Event('room:discover'))
  },reduced.matches?20:270)
 }
 function close(){
  clearTimeout(discovery)
  link.classList.remove('open')
  for(const key of ['--dx','--dy','--shift'])link.style.removeProperty(key)
 }
 function reset(){
  clearTimeout(timer);mask?.remove();mask=null;press=null;skipClick=entering=false;close()
 }
 function remember(){
  try{sessionStorage.setItem('room-position',JSON.stringify({path:location.pathname,y:scrollY}))}catch{}
 }
 function restore(){
  reset()
  if(location.hash!=='#room-entry')return
  try{
   const saved=JSON.parse(sessionStorage.getItem('room-position'))
   if(saved?.path===location.pathname&&Number.isFinite(saved.y))scrollTo(0,saved.y)
   sessionStorage.removeItem('room-position')
  }catch{}
  history.replaceState(history.state,'',location.pathname+location.search)
 }
 addEventListener('pageshow',restore)
 addEventListener('pagehide',reset)
 addEventListener('resize',()=>{if(link.classList.contains('open'))position()})
 addEventListener('scroll',()=>{if(press)press.moved=true;if(!entering){if(link.matches(':focus-visible'))position();else close()}},{passive:true})
 document.addEventListener('pointerdown',e=>{
  if(!link.contains(e.target)){close();press=null}
 },true)
 link.addEventListener('focus',()=>{if(!press&&link.matches(':focus-visible'))open()})
 link.addEventListener('blur',close)
 link.addEventListener('keydown',e=>{
  if(e.key==='Escape')close()
  if(e.key==='Enter')skipClick=false
 })
 link.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'&&!entering)open()})
 link.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'&&!entering)close()})
 link.addEventListener('pointerdown',e=>{
  skipClick=false
  if(e.pointerType==='mouse'||!e.isPrimary||e.button!==0)return
  press={id:e.pointerId,x:e.clientX,y:e.clientY,open:link.classList.contains('open')}
  link.setPointerCapture?.(e.pointerId)
 })
 link.addEventListener('pointermove',e=>{
  const mouse=e.pointerType==='mouse'
  if(!mouse){
   if(!press||press.id!==e.pointerId)return
   if(Math.hypot(e.clientX-press.x,e.clientY-press.y)>8)press.moved=true
   if(!press.open)return
  }
  if(reduced.matches||entering)return
  const box=link.getBoundingClientRect()
  const x=mouse?12*((e.clientX-box.left)/box.width-.5):(e.clientX-press.x)*.18
  link.style.setProperty('--dx',Math.max(-7,Math.min(7,x))+'px')
  if(mouse)link.style.setProperty('--dy',8*((e.clientY-box.top)/box.height-.5)+'px')
 })
 link.addEventListener('pointercancel',()=>{press=null;skipClick=true;close()})
 link.addEventListener('pointerup',e=>{
  if(press?.id!==e.pointerId)return
  const moved=press.moved||Math.hypot(e.clientX-press.x,e.clientY-press.y)>8
  skipClick=moved||!press.open
  press=null
  if(!moved)open()
 })
 function activate(e){
  if(e.defaultPrevented||e.button>1)return
  if(entering||(skipClick&&e.detail!==0)){e.preventDefault();return}
  remember()
  if(!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey&&e.button===0){
   try{sessionStorage.setItem('room-start',JSON.stringify({start:performance.timeOrigin+performance.now(),list:location.pathname}))}catch{}
  }
  window.dispatchEvent(new Event('room:enter'))
  if(e.button===1||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return
  e.preventDefault()
  entering=true
  const go=()=>location.assign(link.href)
  if(reduced.matches||!link.animate){go();return}
  try{
   const rect=hole.getBoundingClientRect(),x=rect.left+rect.width/2,y=rect.top+rect.height/2
   mask=document.createElement('div')
   mask.className='room-iris'
   document.body.append(mask)
   const circle=r=>'circle('+r+'px at '+x+'px '+y+'px)'
   const animation=mask.animate([{clipPath:circle(rect.width/2)},{clipPath:circle(Math.hypot(innerWidth,innerHeight))}],
      {duration:550,easing:'cubic-bezier(.44,0,.26,1)',fill:'both'})
   const finish=()=>{clearTimeout(timer);if(entering&&mask){animation.onfinish=null;go()}}
   timer=setTimeout(finish,640)
   animation.onfinish=finish
  }catch{go()}
 }
 link.addEventListener('click',activate)
 link.addEventListener('auxclick',activate)
})()
