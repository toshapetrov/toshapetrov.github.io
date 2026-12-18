const $=s=>document.querySelector(s),exit=$('#exit')
const international=!!$('script[data-counter-id="114751481"]')
const paths=international?['/exhibitions.html','/ru/exhibitions.html','/zh/exhibitions.html']:['/exhibitions.html']
const ref=document.referrer&&new URL(document.referrer)
const reload=performance.getEntriesByType('navigation')[0]?.type==='reload'
const source=reload?history.state?.list:(ref?.origin===location.origin?ref.pathname:null)
const list=paths.includes(source)?source:null
const sourceLanguage=list?(list.split('/')[1].length===2?list.split('/')[1]:international?'en':'ru'):null
const query=new URLSearchParams(location.search).get('lang')
const language=['ru','en','zh'].includes(query)?query:sourceLanguage||(international?'en':'ru')
const en=language!=='ru'
document.documentElement.lang=en?'en':'ru'
history.replaceState({...history.state,list},'')
let launch
try{
 const stamp=sessionStorage.getItem('room-start')
 sessionStorage.removeItem('room-start')
 const v=JSON.parse(stamp)
 const age=performance.timeOrigin+performance.now()-v?.start
 if(!reload&&list&&v?.list===list&&age>=0&&age<60000)launch=v.start
}catch{}
const context={entry_source:reload?'reload':list?'secret':'direct',ui_language:en?'en':'ru',source_language:sourceLanguage||undefined}
let exited=false
function emit(type,data={}){
 window.dispatchEvent(new CustomEvent('room:'+type,{detail:{...context,...data}}))
}
window.addEventListener('room:frame',()=>{
 $('#loading')?.remove()
 emit('ready',launch?{elapsed_ms:Math.round(performance.timeOrigin+performance.now()-launch)}:{})
},{once:true})
window.addEventListener('room:transition',e=>emit('state',e.detail))
exit.href=list?list+'#room-entry':(international&&language!=='en'?'/'+language:'')+'/portfolio.html'
exit.addEventListener('click',e=>{
 if(exited||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return
 exited=true;emit('exit')
})
window.addEventListener('pageshow',e=>{if(e.persisted)exited=false})
const label=(el,ru,eng)=>el.setAttribute('aria-label',en?eng:ru)
label(exit,list?'Вернуться к списку':'Вернуться в портфолио',list?'Back to list':'Back to portfolio')
label($('input'),'Громкость','Volume')
label($('#close'),'Закрыть','Close')
label($('#reading button'),'Предыдущая страница','Previous page')
label($('#reading button:nth-child(2)'),'Следующая страница','Next page')
for(const [key,ru,eng] of [['a','Влево','Left'],['d','Вправо','Right'],['w','Вперёд','Forward'],['s','Назад','Back']])label($('[data-key='+key+']'),ru,eng)
$('#sound').textContent=en?'Sound on':'Включить звук'
exit.textContent=en?'Exit':'Выйти'
if(en){
 document.title='THE ROOM · Tosha Petrov'
 $('#crt>div').firstChild.data='Tosha Petrov'
 $('#crt button').textContent='Back to room'
 $('#reading button:last-of-type').textContent='Close'
}
function unavailable(message){
 $('#loading')?.remove()
 const p=document.createElement('p'),retry=document.createElement('button')
 p.textContent=message+' '
 retry.textContent=en?'Retry':'Повторить'
 retry.onclick=()=>location.reload()
 exit.style.color='inherit';exit.textContent=exit.getAttribute('aria-label')
 p.append(retry,' ',exit)
 $('main').replaceWith(p)
}
if(!$('canvas').getContext('webgl2'))unavailable(en?'THE ROOM requires WebGL 2.':'Для THE ROOM нужен WebGL 2.')
else import('./scene.mjs').catch(error=>{
 console.error(error)
 unavailable(en?'Could not load the room.':'Не удалось загрузить комнату.')
})
