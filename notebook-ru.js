(()=>{
globalThis.notesConfig={url:'https://qkjebkjggggtjpubrebk.supabase.co',key:'sb_publishable_8oprNMkW2iblXmqj3fyDsg_bzd653DA'}
;
globalThis.NotesModel=(()=>{
const visible=rows=>rows.filter(r=>!r[2].length)
const text=rows=>visible(rows).map(r=>r[1]).join('')
function splice(rows,value,id,at){
 const old=visible(rows), a=Array.from(value)
 let i=0,j=0
 while(i<a.length&&old[i]?.[1]===a[i])i++
 if(at!=null)i=Math.min(i,at)
 while(j<Math.min(a.length,old.length)-i&&old.at(-1-j)[1]===a.at(-1-j))j++
 return {id,after:old[i-1]?.[0]||'',add:a.slice(i,a.length-j).join(''),del:old.slice(i,old.length-j).map(r=>r[0])}
}
// Stable character IDs. Concurrent inserts at a shared anchor follow server order.
// Each deletion carries its own tag so undo cannot lift another writer's deletion.
function apply(rows,op){
 const {id,after,add,del,undo}=op
 if(!/^[a-z0-9-]{1,60}$/i.test(id)||typeof add!=='string'||!Array.isArray(del)||del.some(k=>typeof k!=='string'))throw Error('operation')
 const pos=after?rows.findIndex(r=>r[0]===after)+1:0
 if(after&&!pos)throw Error('anchor')
 const remove=new Set(del)
 const out=rows.map(([k,c,t])=>{
   if(undo&&k.startsWith(undo+':'))return [k,c,[...t,id]]
   if(!remove.has(k))return [k,c,t]
   return [k,c,undo?t.filter(x=>x!==undo):[...t,id]]
 })
 return out.slice(0,pos).concat(Array.from(add,(c,i)=>[id+':'+i,c,[]]),out.slice(pos))
}
return {visible,text,splice,apply}})();
globalThis.openNotes=async function(config,notify,create){
 if(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(config.url)||!config.key.startsWith('sb_publishable_'))throw Error('Проверьте config.js')
 create??=(await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm')).createClient
 const db=create(config.url,config.key,{auth:{persistSession:false,detectSessionInUrl:false}})
 const cursors=new Map()
 const ch=db.channel('notebook-live')
 let ready=false
 ch.on('postgres_changes',{event:'UPDATE',schema:'public',table:'notebook_signal'},({new:r})=>notify(r.d))
 .on('broadcast',{event:'caret'},({payload:p})=>{
  if(p?.id===client||typeof p?.id!=='string'||p.id.length>60)return
  if(p.cursor===null)cursors.delete(p.id)
  else if(typeof p.cursor==='string'&&p.cursor.length<64&&cursors.size<50)cursors.set(p.id,{at:Date.now(),cursor:p.cursor})
 }).subscribe(status=>{ready=status==='SUBSCRIBED';if(ready)notify()})
 db.auth.onAuthStateChange(()=>setTimeout(()=>notify(),0))
 let last=null,time=0
 return {
  ready:()=>ready,
  caret(cursor){
   const now=Date.now()
   if(ready&&(cursor!==last||cursor!==null&&now-time>4000)){
    last=cursor;time=now
    ch.send({type:'broadcast',event:'caret',payload:{id:client,cursor}})
   }
   for(const [id,p] of cursors)if(now-p.at>6500)cursors.delete(id)
   return Array.from(cursors.values(),p=>p.cursor)
  },
  async request(a){
   if(a.logout){
    const {error}=await db.auth.signOut({scope:'local'})
    if(error)throw error
    return {owner:false}
   }
   if(a.login!==undefined){
    const {error}=await db.auth.signInWithPassword({email:a.email,password:a.login})
    if(error)throw error.status===429?429:403
    const r=await this.request({d:0})
    if(!r.owner){await db.auth.signOut();throw 403}
    return r
   }
   const {data,error}=await db.rpc('notebook_sync',{p:a}).abortSignal(AbortSignal.timeout(12000))
   if(error)throw error.code==='42501'?403:error
   if(!data||data.error)throw data?.error||400
   return data
  }
 }
}
;
const M=NotesModel,local=false,client=crypto.randomUUID()
const $=s=>document.querySelector(s), mobile=matchMedia('(max-width:800px)')
let owner=false,active=1
let remote
function refresh(d){books.forEach((b,i)=>{if(d==null||d===i)b.sync()})}
const connection=local?null:openNotes(notesConfig,refresh).then(x=>remote=x).catch(error=>{document.querySelector('#failure').hidden=false;throw error})
if(!local){
 $('#books').textContent=''
 window.addEventListener('online',()=>refresh())
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()})
}
async function request(args){return (await connection).request(args)}
function auth(ok){
 owner=ok
 $('#auth').hidden=!ok
}
function authorEntry(){
 if(!local&&location.hash==='#author'&&!owner&&!$('dialog').open)$('dialog').showModal()
}
window.addEventListener('hashchange',authorEntry)
authorEntry()
$('#auth').onclick=async()=>{
 if(!owner)return $('dialog').showModal()
 try{auth((await request({logout:true})).owner);books.forEach(b=>b.sync())}catch{alert('Нет связи')}
}
$('form').onsubmit=async e=>{
 e.preventDefault()
 try{auth((await request({email:$('#email').value,login:$('#code').value})).owner);$('dialog').close();books.forEach(b=>b.sync())}
 catch(err){$('output').textContent=err===403?'Не удалось войти':err===429?'Повторите через минуту':'Нет связи'}
}
$('dialog').onclose=()=>{if(location.hash==='#author')history.replaceState(null,'',location.pathname);$('form').reset();$('output').textContent=''}
const date=t=>new Date(t).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'})+' МСК'
function book(d){
 const el=$('template').content.firstElementChild.cloneNode(true)
 $('#books').append(el)
 const q=s=>el.querySelector(s),edit=q('textarea'),past=q('.past'),slider=q('input'),play=q('.play'),back=q('.prev'),next=q('.next'),restore=q('.restore'),now=q('.now')
 edit.id='text-'+d;slider.id='history-'+d
 edit.setAttribute('aria-label',q('h2').textContent=d?'Общий блокнот':'Случайные фрагменты мыслей')
 let dirty=false
 let rows=[],index=[],version=-1,rev=0,cap=0,playing=false,timer,rate=1,token=0,base=-1
 let pending=[],history=[],busy=false,connected=false,composing=false,peers=[],blocked=false
 el.classList.add(d?'shared':'author')
 if(d)q('.pencil').onclick=()=>{
  edit.focus({preventScroll:true})
  edit.setSelectionRange(edit.value.length,edit.value.length)
  followCaret()
 }
 const cache=new Map()
 const stamps=document.createElement('div')
 if(d){
  stamps.className='stamps'
  stamps.setAttribute('role','group')
  stamps.setAttribute('aria-label','Оставить штамп в конце блокнота')
  q('.paper').append(stamps)
  for(const face of ['(◉_◉)','ʕ•ᴥ•ʔ','(░_░)','(•ө•)','(◌_◌)','(█_█)']){
   const button=document.createElement('button')
   button.textContent=face
   button.title='Добавить в конец '+face
   button.setAttribute('aria-label',button.title)
   button.onclick=()=>{
    if(rev||edit.readOnly||composing||blocked)return
    const end=edit.value.length
    edit.setRangeText(stampLine(edit.value,face,new Date()),end,end,'end')
    input()
    const bottom=edit.getBoundingClientRect().bottom
    const limit=q('footer').getBoundingClientRect().top
    if(bottom>limit)scrollBy(0,bottom-limit+12)
   }
   stamps.append(button)
  }
 }
 function height(){
  if(!edit.offsetWidth)return
  const paper=q('.paper')
  paper.style.minHeight=paper.offsetHeight+'px'
  edit.style.height='0px';edit.style.height=edit.scrollHeight+2+'px'
  paper.style.minHeight=''
 }
 function followCaret(){
  if(document.activeElement!==edit||edit.selectionStart!==edit.selectionEnd)return
  const mirror=q('.mirror'),point=document.createElement('span')
  point.textContent='\u200b'
  mirror.replaceChildren(edit.value.slice(0,edit.selectionEnd),point)
  const box=point.getBoundingClientRect(),bottom=q('footer').getBoundingClientRect().top-12
  const top=mobile.matches?$('#tabs').getBoundingClientRect().bottom+10:10
  if(box.bottom>bottom)scrollBy(0,box.bottom-bottom)
  else if(box.top<top)scrollBy(0,box.top-top)
  paint()
 }
 function position(offset){return Array.from(edit.value.slice(0,offset)).length}
 function anchor(offset){return M.visible(rows)[position(offset)-1]?.[0]||''}
 function offset(id){
  if(!id)return 0
  let n=0
  for(const [k,c,t] of rows){if(!t.length)n+=c.length;if(id===k)return n}
  return n
 }
 function paint(){
  const m=q('.mirror');m.replaceChildren()
  if(!peers.length||rev)return
  let start=0
  for(const p of peers.map(offset).sort((a,b)=>a-b)){
   m.append(edit.value.slice(start,p),document.createElement('i'));start=p
  }
  m.append(edit.value.slice(start))
 }
 function draw(){
  const c=q('canvas'),ctx=c.getContext('2d'),n=Math.min(index.length,+slider.max)
  const w=c.clientWidth
  if(!w)return
  c.width=w*2;c.height=88;ctx.scale(2,2)
  ctx.fillStyle='#ccc';ctx.fillRect(7,22,w-14,1)
  for(const {x,big} of timelineMarks(index,n,w)){
   ctx.fillStyle=big?'#151515':'#aaa'
   ctx.fillRect(x,big?10:17,1,big?18:10)
  }
 }
 function render(){
  const n=rev?cap:index.length
  edit.readOnly=version<0||(!d&&!owner)
  q('.status').textContent=blocked?'Правка отклонена':!connected?'Нет связи':pending.length?'Сохраняю':'Сохранено'
  stamps.hidden=!!rev||edit.readOnly||blocked
  const count=rev&&d?index[rev-1][4]:0
  const suffix=count%10===1&&count%100!==11?'':count%10>=2&&count%10<=4&&!(count%100>=12&&count%100<=14)?'а':'ов'
  const stamp=rev?date(index[rev-1][1])+(count?' · '+count+' участник'+suffix:' · №'+rev):''
  q('.date').textContent=stamp
  slider.max=n||1;slider.value=rev||n
  slider.setAttribute('aria-valuetext',stamp||(n?'Сейчас · '+date(index[n-1][1]):'Загрузка'))
  slider.disabled=play.disabled=n<2
  back.disabled=n<2||rev===1;next.disabled=!rev||rev===n
  play.textContent=playing?'Ⅱ':'▶'
  play.setAttribute('aria-label',playing?'Пауза':'Воспроизвести')
  now.classList.toggle('fresh',!!rev&&(version!==base||index.length>cap))
  now.setAttribute('aria-label',now.classList.contains('fresh')?'Сейчас, есть новые правки':'Сейчас')
  restore.hidden=!owner||!rev
  restore.disabled=!!pending.length||!connected
  q('.pencil').hidden=!d||!!rev||edit.readOnly
  edit.hidden=!!rev;past.hidden=!rev
  draw()
 }
 function replace(newRows){
  const value=M.text(newRows)
  if(value!==edit.value){
   const start=anchor(edit.selectionStart),end=anchor(edit.selectionEnd)
   rows=newRows;edit.value=value;edit.setSelectionRange(offset(start),offset(end));height()
  }else rows=newRows
 }
 async function sync(){
  if(busy||composing){dirty=true;return}
  dirty=false
  busy=true
  let changed=true
  const op=pending[0]
  try{
   const r=await request({d,client,op:blocked?undefined:op,v:version,n:index.length,cursor:document.activeElement===edit&&!edit.readOnly?anchor(edit.selectionEnd):null})
   if(!local)r.peers=peers
   if(composing)return
   if(connected&&!op&&version===r.version&&index.length===(r.index?.length??index.length)&&owner===r.owner&&edit.readOnly===(!d&&!r.owner)&&JSON.stringify(peers)===JSON.stringify(r.peers)){changed=false;return}
   connected=true;auth(r.owner)
   if(blocked&&r.owner&&!d)blocked=false
   else if(op&&!blocked)pending.shift()
   if(r.index){
    if(!local&&r.rows){
     const tail=r.index.length
     if(!rev||tail>cap)if(cache.size>12)cache.delete(cache.keys().next().value)
     if(!rev||tail>cap)cache.set(tail,Promise.resolve(M.text(r.rows)))
    }
    index=r.index
   }
   if(r.rows){
    let live=r.rows
    for(const p of pending)live=M.apply(live,p)
    replace(live)
   }
   version=r.version;peers=r.peers;paint()
  }catch(e){
   if(e===403){auth(false);blocked=!!op}
   else if(e===422||e===400){
    pending=[];history=[];version=-1
    alert(e===422?'Превышен лимит документа':'Сервер отклонил правку')
   }
   else connected=false
  }finally{busy=false;if(changed)render()}
  if(dirty||pending.length&&connected&&!blocked)setTimeout(sync,0)
 }
 function submit(op){
  rows=M.apply(rows,op);pending.push(op);height();render();followCaret();sync()
 }
 function input(){
  if(composing||edit.readOnly)return
  const op=M.splice(rows,edit.value,crypto.randomUUID(),position(edit.selectionStart))
  if(op.add||op.del.length){history.push(op);submit(op)}
 }
 edit.oncompositionstart=()=>composing=true
 edit.oncompositionend=()=>{composing=false;input()}
 edit.oninput=input
 edit.onkeyup=followCaret
 visualViewport?.addEventListener("resize",()=>requestAnimationFrame(followCaret))
 function undo(e){
  e.preventDefault()
  if(!history.length||edit.readOnly)return
  const p=history.pop(),op={id:crypto.randomUUID(),undo:p.id,after:'',del:p.del,add:''}
  replace(M.apply(rows,op));pending.push(op);render();sync()
 }
 edit.onbeforeinput=e=>{if(e.inputType==='historyUndo')undo(e);if(e.inputType==='historyRedo')e.preventDefault()}
 edit.onkeydown=e=>{if((e.metaKey||e.ctrlKey)&&e.code==='KeyZ')undo(e)}
 function pause(){clearTimeout(timer);playing=false;render()}
 function load(r){
  if(!cache.has(r)){
   if(cache.size>12)cache.delete(cache.keys().next().value)
   cache.set(r,request({d,read:r}).then(x=>x.text).catch(e=>{cache.delete(r);throw e}))
  }
  return cache.get(r)
 }
 async function show(r,auto=false){
  if(!auto)pause()
  if(!rev){cap=index.length;base=version}
  rev=Math.max(1,Math.min(cap,r))
  const ticket=++token
  render();paint()
  try{
   const value=await load(rev)
   if(token!==ticket)return
   const previous=past.textContent
   past.textContent=value
   if(auto&&previous&&value!==previous&&el.offsetWidth&&past.offsetHeight>innerHeight){
    let i=0
    while(i<value.length&&previous[i]===value[i])i++
    const range=document.createRange()
    range.setStart(past.firstChild,i);range.collapse(true)
    const y=range.getBoundingClientRect().top
    if(y<55||y>q('footer').getBoundingClientRect().top-40)scrollBy(0,y-innerHeight*.4)
   }
   for(const near of [rev-1,rev+1])if(near>=1&&near<=cap)load(near).catch(()=>{})
   if(playing&&rev<cap){
    const delay=Math.max(400,Math.min(2000,index[rev][1]-index[rev-1][1]))
    timer=setTimeout(()=>show(rev+1,true),delay/rate)
   }else pause()
  }catch{if(token===ticket){past.textContent='Нет связи';pause()}}
 }
 slider.oninput=()=>show(+slider.value)
 slider.onpointerdown=()=>{if(index.length>1&&!rev)show(index.length);else pause()}
 back.onclick=()=>show((rev||index.length)-1)
 next.onclick=()=>show(rev+1)
 play.onclick=()=>{if(playing)return pause();playing=true;show(!rev||rev===cap?1:rev,true)}
 q('.speed').onclick=e=>{rate=rate===1?4:1;e.target.textContent=rate+'×';if(playing){clearTimeout(timer);show(rev,true)}}
 now.onclick=()=>{token++;rev=0;if(!local)cache.delete(index.length);pause();height();paint();sync()}
 restore.onclick=async()=>{
  pause()
  const selected=rev,expected=base
  if(!confirm('Восстановить '+date(index[selected-1][1])+' (№'+selected+') как новую версию?'))return
  try{await request({d,client,restore:selected,base:expected});history=[];now.click()}
  catch(e){alert(e===409?'Текст изменился. Вернитесь в «Сейчас» и выберите версию заново.':e===403?'Войдите как автор':'Нет связи')}
 }
 q('.wide').onclick=e=>{
  const wide=el.classList.toggle('expanded')
  e.target.textContent=wide?'↙':'↗';e.target.title=wide?'Свернуть':'Развернуть на всю ширину'
  books[1-d].pause()
 }
 new ResizeObserver(()=>{height();draw()}).observe(q('.title'))
 if(local)setInterval(sync,350)
 else{
  setInterval(()=>{if(!document.hidden&&(!remote?.ready()||!connected||dirty))sync()},5000)
  if(d)setInterval(()=>{
   if(!remote)return
   const other=remote.caret(document.activeElement===edit&&!document.hidden?anchor(edit.selectionEnd):null)
   if(JSON.stringify(peers)!==JSON.stringify(other)){peers=other;paint()}
  },300)
 }
 sync()
 return {el,sync,pause,height,y:0}
}
const books=[book(0),book(1)]
function layout(){
 books.forEach((b,i)=>{
  if(mobile.matches)b.el.classList.remove('expanded')
  b.el.classList.toggle('active',i===active)
  $('#tabs').children[i].toggleAttribute('aria-current',i===active)
  if(mobile.matches&&i!==active)b.pause()
  b.height()
 })
}
Array.from($('#tabs').children).forEach((tab,i)=>tab.onclick=()=>{
 books[active].y=scrollY;active=i;layout();scrollTo(0,books[i].y)
})
mobile.onchange=layout;layout()
visualViewport?.addEventListener('resize',()=>document.body.style.setProperty('--kb',Math.max(0,innerHeight-visualViewport.height-visualViewport.offsetTop)+'px'))


// Only the visual ticks are grouped. Playback and seeking retain every revision.
function timelineMarks(index,n,width){
 const marks=[],day=t=>Math.floor((t+10800000)/86400000)
 for(let i=0;i<n;i++){
  const t=index[i][1],big=!i||day(t)!==day(index[i-1][1])
  const current=index[i],prev=index[i-1]
  const boundary=!i||current[2]||prev[2]||t-prev[1]>=300000||
   (current[3]!=null&&prev[3]!=null&&current[3]!==prev[3])
  if(!boundary)continue
  const x=7+Math.round(i*(width-14)/Math.max(1,n-1))
  const last=marks.at(-1)
  if(last&&x-last.x<48){
   if(!big||last.big)continue
   marks.pop()
  }
  marks.push({x,big})
 }
 return marks
}

function stampLine(value,face,when){
 const parts=new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',
  day:'2-digit',month:'2-digit',year:'2-digit',hour:'2-digit',second:'2-digit',minute:'2-digit',hourCycle:'h23'
 }).formatToParts(when)
 const {day,month,year,hour,minute,second}=Object.fromEntries(parts.map(p=>[p.type,p.value]))
 const prefix=value&&!value.endsWith('\n')?'\n':''
 return prefix+face+'  '+day+'.'+month+'.'+year+' '+hour+':'+minute+':'+second
}

})();