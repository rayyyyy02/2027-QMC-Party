import {firebaseConfig,ADMIN_UID,SDK,ROOT} from './firebase-config.js';
/* V2.1 is read-only, authenticated and hard-wired to the rehearsal projection.
   It never reads production or changes data. */
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const vals=o=>Object.values(o||{});
const isLive=new URLSearchParams(location.search).get('view')==='screen';
const PREVIEW_PATH=ROOT+'/rehearsal/public';
let data=null,page=0,batch='',lastRotate=0;
let authApi,dbApi,auth,db,authorized=false,online=false,ready=false;
let unsubscribeData=null,unsubscribeConnection=null,generation=0,denied=false,loginBusy=false;
const time=()=>new Date().toLocaleTimeString('zh-TW',{timeZone:'Asia/Taipei',hour12:false});
function render(){
 if(isLive){renderScreen();return}
 const p=$('raffleResults');if(!p)return;
 if(!data?.enabled){p.innerHTML='<div class="loading-note">彩排中獎資訊尚未開放。<br>請於工作人員後台開放彩排中獎資訊。</div>';return}
 const awards=Object.entries(data.awards||{}).map(([id,a])=>({...a,id})).sort((a,b)=>a.order-b.order||a.id.localeCompare(b.id)),winners=vals(data.winners).sort((a,b)=>b.drawTime-a.drawTime||a.employeeId.localeCompare(b.employeeId));
 const total=awards.reduce((n,a)=>n+a.qty,0),n=winners.length,latest=winners[0];
 const q=$('publicSearch')?.value||'',site=$('publicSite')?.value||'ALL',dep=$('publicDept')?.value||'ALL';
 // Render static controls once, retaining focus and filters on polling.
 if(!$('publicSearch'))p.innerHTML='<div id="pubMetrics"></div><div id="pubLatest"></div><div class="searches"><input id="publicSearch" placeholder="搜尋姓名或工號" autocomplete="off" aria-label="搜尋姓名或工號"><select id="publicSite" aria-label="Site"><option value="ALL">全部 Site</option><option>TN</option><option>JN</option></select><select id="publicDept" aria-label="部門"><option value="ALL">全部部門</option></select></div><div id="pubAwards"></div>';
 $('pubMetrics').innerHTML='<div class="metrics">'+[[total,'總名額'],[n,'已中獎'],[Math.max(0,total-n),'待抽出']].map(([v,l])=>`<div class="metric"><b>${v}</b><small>${l}</small></div>`).join('')+'</div><div class="progress"><i style="width:'+Math.min(100,total?n/total*100:0)+'%"></i></div>';
 const latestAward=awards.find(a=>a.id===latest?.awardId);
 const batchW=latest?winners.filter(w=>w.batchId===latest.batchId):[];
 $('pubLatest').innerHTML=latest?`<div class="latest"><small>最新中獎快訊</small><b>${esc(latestAward?.name||'')} · 恭喜 ${batchW.length} 人</b><p>${esc(latestAward?.gift||'')}</p><p>${batchW.slice(0,4).map(w=>esc(w.name)).join('、')}${batchW.length>4?' 等':''}</p></div>`:'<div class="latest"><b>好運即將降臨！</b><p>尚無中獎紀錄</p></div>';
 const depts=[...new Set(winners.map(w=>w.department))].sort();$('publicDept').innerHTML='<option value="ALL">全部部門</option>'+depts.map(d=>`<option>${esc(d)}</option>`).join('');$('publicDept').value=depts.includes(dep)?dep:'ALL';
 let matched=0;
 $('pubAwards').innerHTML=awards.map(a=>{const all=winners.filter(w=>w.awardId===a.id),list=all.filter(w=>(site==='ALL'||site===w.site)&&($('publicDept').value==='ALL'||$('publicDept').value===w.department)&&(!q||[w.employeeId,w.name].some(x=>String(x).toLowerCase().includes(q.trim().toLowerCase()))));matched+=list.length;return `<section class="award-group"><div class="award-head"><div><strong>${esc(a.name)}</strong><p>${esc(a.gift||'')}</p></div><span class="tag">${all.length} / ${a.qty} 名</span></div>${list.map(w=>`<div class="person-card"><div><strong>${esc(w.name)}</strong><small>${esc(w.employeeId)}｜${esc(w.department)}｜${esc(w.site)}</small></div><span class="tag ${w.claimed?'yes':''}">${w.claimed?'已領取':'未領取'}</span></div>`).join('')||'<small>目前無符合紀錄</small>'}</section>`}).join('')||'<p class="loading-note">獎項尚未公布</p>';
 if((q||site!=='ALL'||dep!=='ALL')&&!matched)$('pubAwards').insertAdjacentHTML('afterbegin','<p class="loading-note">找不到符合條件的中獎人。</p>');
}
function renderScreen(){
 const s=$('stage');if(!data?.enabled){s.innerHTML='<div class="empty">彩排中獎資訊尚未開放</div><h2>LUCKY DRAW</h2><p class="gifttext">請於彩排模式開放中獎資訊。</p>'; $('screenProgress').textContent='尚未開放';$('pager').textContent='';return}
 const winners=vals(data.winners).sort((a,b)=>b.drawTime-a.drawTime||a.employeeId.localeCompare(b.employeeId)),awards=data.awards||{},total=vals(awards).reduce((n,a)=>n+a.qty,0);$('screenProgress').textContent='已抽出 '+winners.length+' / '+total+' 名';
 const latest=winners[0];if(!latest){s.innerHTML='<div class="empty">抽獎資訊已開放</div><h2>好運即將降臨</h2>';$('pager').textContent='';return}
 if(batch!==latest.batchId){batch=latest.batchId;page=0;lastRotate=Date.now()}
 const people=winners.filter(w=>w.batchId===batch),pages=Math.max(1,Math.ceil(people.length/8));page=Math.min(page,pages-1);if(Date.now()-lastRotate>7500&&pages>1){page=(page+1)%pages;lastRotate=Date.now()}
 const a=awards[latest.awardId]||{};s.innerHTML=`<div class="gifttext">恭喜中獎 · CONGRATULATIONS</div><h2>${esc(a.name||'')}</h2><div class="gifttext">${esc(a.gift||'')}</div><div class="names">${people.slice(page*8,page*8+8).map(w=>`<div class="nameplate">${esc(w.name)}<small>${esc(w.employeeId)} · ${esc(w.department)} · ${esc(w.site)}</small></div>`).join('')}</div>`;
 $('pager').textContent='本批 '+people.length+' 人｜'+(page+1)+' / '+pages+' 頁';
}
function status(text,kind=''){
 const el=$(isLive?'screenStatus':'mobileStatus');el.textContent=text;el.dataset.kind=kind;
}
function message(text,kind=''){
 const el=$('message');el.hidden=false;el.textContent=text;el.className='notice '+kind;
}
function buttons(){
 if(!isLive)return;
 const n=data?.enabled?vals(data.winners).filter(w=>w.batchId===batch).length:0;
 $('prev').disabled=n<=8;$('next').disabled=n<=8;
}
function clearDisplay(text,kind=''){
 data=null;page=0;batch='';lastRotate=0;
 // text is rendered as textContent, never as HTML.
 if(isLive){$('stage').replaceChildren();const node=document.createElement('div');node.className='empty';node.textContent=text;$('stage').appendChild(node);$('screenProgress').textContent='資料未確認';$('pager').textContent=''}
 else {$('raffleResults').replaceChildren();const node=document.createElement('p');node.className='loading-note';node.textContent=text;$('raffleResults').appendChild(node)}
 status(text,kind);buttons();
}
function stopData(){
 generation++;
 if(unsubscribeData){unsubscribeData();unsubscribeData=null}
 ready=false;
}
function stopAll(){
 stopData();if(unsubscribeConnection){unsubscribeConnection();unsubscribeConnection=null}
 online=false;authorized=false;clearDisplay('請登入彩排預覽');
}
function connectData(){
 if(!authorized||!online||unsubscribeData)return;
 const own=++generation;
 clearDisplay('正在同步彩排資料…');ready=false;
 unsubscribeData=dbApi.onValue(dbApi.ref(db,PREVIEW_PATH),snap=>{
   if(!authorized||!online||own!==generation)return;
   data=snap.val();ready=true;
   if(!data?.enabled){page=0;batch='';lastRotate=0}
   render();buttons();
   status('● 彩排資料已同步 '+time(),'ok');$('message').hidden=true;
 },error=>{
   if(own!==generation)return;
   stopData();clearDisplay('無法讀取彩排資料','error');message('彩排資料讀取失敗，請確認管理者權限並重新整理。'+(error?.code?' ('+error.code+')':''),'err');
 });
}
function onAuth(user){
 stopAll();
 $('previewApp').hidden=true;$('previewLogin').hidden=false;$('previewLogout').hidden=true;
 $('previewLoginBtn').disabled=loginBusy;
 if(!user){message(denied?'此帳號沒有管理者權限。':'請登入原本的工作人員帳號',denied?'err':'');denied=false;return}
 if(user.uid!==ADMIN_UID){denied=true;message('此帳號沒有管理者權限。','err');authApi.signOut(auth).catch(()=>{});return}
 authorized=true;$('previewLogin').hidden=true;$('previewApp').hidden=false;$('previewLogout').hidden=false;
 message('已登入 · 正在讀取彩排資料');clearDisplay('準備連線 Firebase…');
 unsubscribeConnection=dbApi.onValue(dbApi.ref(db,'.info/connected'),snap=>{
   if(!authorized)return;
   online=snap.val()===true;
   if(online){connectData()}
   else{stopData();clearDisplay('彩排連線中斷，正在重新連線…','error');message('等待 Firebase 連線，將自動重新同步。')}
 },()=>{if(!authorized)return;online=false;stopData();clearDisplay('連線狀態無法取得','error');message('無法取得連線狀態，請重新整理。','err')});
}
function switchPage(direction){
 if(!authorized||!online||!ready||!data?.enabled||!isLive)return;
 const n=vals(data.winners).filter(w=>w.batchId===batch).length,pages=Math.max(1,Math.ceil(n/8));page=(page+direction+pages)%pages;lastRotate=Date.now();renderScreen();buttons();
}
$('previewLoginForm').onsubmit=async ev=>{
 ev.preventDefault();if(!auth||loginBusy)return;
 loginBusy=true;$('previewLoginBtn').disabled=true;message('登入中…');
 try{await authApi.signInWithEmailAndPassword(auth,$('previewEmail').value.trim(),$('previewPassword').value);$('previewPassword').value=''}
 catch(e){message('登入失敗，請確認 Email、密碼及 Firebase 設定。'+(e?.code?' ('+e.code+')':''),'err')}
 finally{loginBusy=false;$('previewLoginBtn').disabled=false}
};
$('previewLogout').onclick=async()=>{
 // Hide data immediately, even before the remote sign-out completes.
 stopAll();$('previewApp').hidden=true;$('previewLogin').hidden=false;$('previewLogout').hidden=true;$('previewLoginBtn').disabled=true;message('登出中…');
 try{await authApi.signOut(auth)}
 catch(e){message('登出未完成。請關閉此分頁，或重新整理後再登出。','err')}
};
$('prev').onclick=()=>switchPage(-1);$('next').onclick=()=>switchPage(1);
$('fullscreen').onclick=async()=>{
 try{if(document.fullscreenElement||document.webkitFullscreenElement){const exit=document.exitFullscreen||document.webkitExitFullscreen;if(exit)await exit.call(document)}
 else{const enter=document.documentElement.requestFullscreen||document.documentElement.webkitRequestFullscreen;if(enter)await enter.call(document.documentElement);else status('此裝置／瀏覽器不支援全螢幕')}
 }catch(e){status('無法進入全螢幕，可使用瀏覽器全螢幕功能','error')}
};
$('raffleResults').addEventListener('input',e=>{if(e.target.id==='publicSearch'&&authorized&&online&&ready)render()});
$('raffleResults').addEventListener('change',e=>{if(['publicSite','publicDept'].includes(e.target.id)&&authorized&&online&&ready)render()});
$('screenView').hidden=!isLive;$('mobileView').hidden=isLive;
$('loginTitle').textContent=isLive?'彩排投影登入':'彩排手機預覽登入';
$('mobileLink').className=isLive?'btn secondary':'btn';$('screenLink').className=isLive?'btn':'btn secondary';
if(isLive){
 document.body.classList.add('screen');$('previewRoot').classList.add('rehearsal-screen');
 if(!document.documentElement.requestFullscreen&&!document.documentElement.webkitRequestFullscreen){$('fullscreen').disabled=true;$('fullscreen').textContent='不支援全螢幕'}
 // Automatic pagination for large batches, using the latest authenticated snapshot.
 setInterval(()=>{if(authorized&&online&&ready&&data?.enabled&&!document.hidden&&Date.now()-lastRotate>=7500){const n=vals(data.winners).filter(w=>w.batchId===batch).length;if(n>8){renderScreen();buttons()}}},1000)
}
buttons();
async function start(){
 try{
   const [appApi,a,d]=await Promise.all([import(SDK+'firebase-app.js'),import(SDK+'firebase-auth.js'),import(SDK+'firebase-database.js')]);
   authApi=a;dbApi=d;
   // A named app separates preview login from the administrator tab's session.
   const app=appApi.initializeApp(firebaseConfig,'qmc-rehearsal-preview');
   auth=a.getAuth(app);db=d.getDatabase(app);
   await a.setPersistence(auth,a.browserSessionPersistence);
   a.onAuthStateChanged(auth,onAuth,()=>{stopAll();message('登入驗證失敗，請重新整理。','err')});
 }catch(e){stopAll();message('Firebase SDK 連線失敗：'+e.message,'err')}
}
start();
