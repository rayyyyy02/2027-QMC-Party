import {PUBLIC_URL} from './firebase-config.js';
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const vals=o=>Object.values(o||{});
let data=null,timer=null,inFlight=false,epoch=0,controller=null,page=0,batch='',lastRotate=0;
const isLive=!!$('stage');
const active=()=>!document.hidden&&(isLive||$('rafflePanel')?.open);
const time=()=>new Date().toLocaleTimeString('zh-TW',{timeZone:'Asia/Taipei',hour12:false});
function render(){
 if(isLive){renderScreen();return}
 const p=$('raffleResults');if(!p)return;
 if(!data?.enabled){p.innerHTML='<div class="loading-note">即時中獎資訊尚未開放。<br>活動開始後請留意公告。</div>';return}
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
 const s=$('stage');if(!data?.enabled){s.innerHTML='<div class="empty">精彩抽獎即將開始</div><h2>LUCKY DRAW</h2><p class="gifttext">祝大家好運！</p>'; $('screenProgress').textContent='尚未開放';$('pager').textContent='';return}
 const winners=vals(data.winners).sort((a,b)=>b.drawTime-a.drawTime||a.employeeId.localeCompare(b.employeeId)),awards=data.awards||{},total=vals(awards).reduce((n,a)=>n+a.qty,0);$('screenProgress').textContent='已抽出 '+winners.length+' / '+total+' 名';
 const latest=winners[0];if(!latest){s.innerHTML='<div class="empty">抽獎資訊已開放</div><h2>好運即將降臨</h2>';$('pager').textContent='';return}
 if(batch!==latest.batchId){batch=latest.batchId;page=0;lastRotate=Date.now()}
 const people=winners.filter(w=>w.batchId===batch),pages=Math.max(1,Math.ceil(people.length/8));if(Date.now()-lastRotate>7500&&pages>1){page=(page+1)%pages;lastRotate=Date.now()}
 const a=awards[latest.awardId]||{};s.innerHTML=`<div class="gifttext">恭喜中獎 · CONGRATULATIONS</div><h2>${esc(a.name||'')}</h2><div class="gifttext">${esc(a.gift||'')}</div><div class="names">${people.slice(page*8,page*8+8).map(w=>`<div class="nameplate">${esc(w.name)}<small>${esc(w.employeeId)} · ${esc(w.department)} · ${esc(w.site)}</small></div>`).join('')}</div>`;
 $('pager').textContent='本批 '+people.length+' 人｜'+(page+1)+' / '+pages+' 頁';
}
function status(x){const el=$('syncStatus');if(el)el.textContent=x}
async function refresh(){
 if(!active()||inFlight)return;
 inFlight=true;let own=epoch;controller=new AbortController();const mine=controller;const timeout=setTimeout(()=>mine.abort(),9000);
 try{const r=await fetch(PUBLIC_URL,{cache:'no-store',signal:mine.signal});if(!r.ok)throw Error('HTTP '+r.status);const result=await r.json();if(own!==epoch||!active())return;data=result;render();status('● 已同步 '+time()+'（約 5 秒更新）')}
 catch(e){if(own!==epoch||!active())return;data=null;if(isLive){$('stage').innerHTML='<div class="empty">連線暫時中斷，正在重新連線</div>';$('pager').textContent='';$('screenProgress').textContent='資料未確認'}else $('raffleResults').innerHTML='<p class="loading-note">暫時無法取得中獎資訊，將自動重試。</p>';status('連線中斷 · 自動重試')}
 finally{clearTimeout(timeout);inFlight=false;if(active())timer=setTimeout(refresh,5000)}
}
function startStop(){clearTimeout(timer);epoch++;controller?.abort();if(active()){if(!inFlight)refresh()}else{data=null;if(!isLive)$('raffleResults').innerHTML='<p class="loading-note">正在取得資料…</p>'}}
if(isLive){$('fullscreen').onclick=()=>{if(document.fullscreenElement)document.exitFullscreen?.();else document.documentElement.requestFullscreen?.()};$('prev').onclick=()=>{if(!data?.enabled)return;let p=vals(data.winners).filter(w=>w.batchId===batch);page=(page-1+Math.max(1,Math.ceil(p.length/8)))%Math.max(1,Math.ceil(p.length/8));lastRotate=Date.now();renderScreen()};$('next').onclick=()=>{if(!data?.enabled)return;let p=vals(data.winners).filter(w=>w.batchId===batch);page=(page+1)%Math.max(1,Math.ceil(p.length/8));lastRotate=Date.now();renderScreen()}}
else{$('rafflePanel').addEventListener('toggle',startStop);$('raffleResults').addEventListener('input',e=>{if(e.target.id==='publicSearch')render()});$('raffleResults').addEventListener('change',e=>{if(['publicSite','publicDept'].includes(e.target.id))render()})}
document.addEventListener('visibilitychange',startStop);startStop();
