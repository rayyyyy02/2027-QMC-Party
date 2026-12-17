/* Pure event state operations. Called inside one Firebase transaction per action. */
export const empty=()=>({settings:{publicEnabled:false},revision:0,public:{enabled:false,revision:0}});
export const values=o=>Object.values(o||{});
export const awardsOf=s=>Object.entries(s.awards||{}).map(([id,a])=>({...a,id})).sort((a,b)=>a.order-b.order||a.id.localeCompare(b.id));
export const winnerCount=(s,id)=>values(s.winners).filter(w=>w.awardId===id).length;
export const winnersOf=s=>values(s.winners).sort((a,b)=>b.drawTime-a.drawTime||a.employeeId.localeCompare(b.employeeId));
const fail=m=>{throw Error(m)};
const canonical=o=>o?JSON.stringify(Object.fromEntries(Object.entries(o).sort(([a],[b])=>a.localeCompare(b)))):'null';
const str=(v,max,required=true)=>{let x=String(v??'').trim();if((required&&!x)||x.length>max)fail('欄位空白或長度超過限制');return x};
export function normalizePerson(p){
 const employeeId=String(p.employeeId??'').trim();
 if(!/^\d{8}$/.test(employeeId))fail('工號必須為 8 位數字：'+employeeId);
 const site=String(p.site??'').trim().toUpperCase();if(!['TN','JN'].includes(site))fail('Site 必須為 TN 或 JN：'+employeeId);
 return {employeeId,name:str(p.name,80),department:str(p.department,80),site};
}
export function projection(s){
 const enabled=s.settings?.publicEnabled===true, revision=s.revision||0;
 if(!enabled)return {enabled:false,revision};
 const awards={};for(const a of awardsOf(s).filter(a=>a.visible)){const {id,...fields}=a;awards[id]=fields}
 const winners={};for(const w of winnersOf(s))if(awards[w.awardId])winners[w.employeeId]={employeeId:w.employeeId,name:w.name,department:w.department,site:w.site,awardId:w.awardId,claimed:w.claimed,drawTime:w.drawTime,batchId:w.batchId};
 return {enabled:true,revision,awards,winners};
}
function award(s,id){if(!s.awards[id])fail('此獎項已不存在');return s.awards[id]}
export function apply(old,op,actor,now,logId){
 const s=JSON.parse(JSON.stringify(old||empty()));
 s.settings||={publicEnabled:false};s.awards||={};s.participants||={};s.winners||={};s.auditLogs||={};
 let detail='';
 switch(op.type){
 case 'awardSave':{
  const id=op.id, previous=s.awards[id];if(op.before!==undefined&&canonical(previous||null)!==canonical(JSON.parse(op.before)))fail('獎項已被其他人修改，請重新編輯');
  const qty=Number(op.qty);if(!Number.isInteger(qty)||qty<1||qty>10000)fail('名額必須為 1 至 10000 的整數');
  const count=winnerCount(s,id);if(qty<count)fail('名額不可小於已中獎人數 '+count);if(count&&!op.visible)fail('已有中獎人，不能隱藏獎項');
  const order=previous?.order??(Math.max(0,...values(s.awards).map(a=>a.order))+1);
  s.awards[id]={name:str(op.name,100),gift:str(op.gift,200,false),qty,order,visible:!!op.visible,presenter:str(op.presenter,100,false),time:str(op.time,40,false)};detail=s.awards[id].name;break;}
 case 'awardDelete':{const a=award(s,op.id);if(winnerCount(s,op.id))fail('已有中獎紀錄，禁止刪除');detail=a.name;delete s.awards[op.id];break;}
 case 'awardMove':{award(s,op.id);const arr=awardsOf(s);const i=arr.findIndex(a=>a.id===op.id),j=i+op.direction;if(j<0||j>=arr.length)fail('已在最前或最後');[arr[i],arr[j]]=[arr[j],arr[i]];arr.forEach((a,k)=>s.awards[a.id].order=k+1);detail=op.id;break;}
 case 'import':{const rows=op.rows.map(normalizePerson);if(!rows.length)fail('沒有可匯入資料');const ids=new Set();for(const p of rows){if(ids.has(p.employeeId))fail('檔案內重複工號：'+p.employeeId);ids.add(p.employeeId);const w=s.winners[p.employeeId];if(w&&['name','department','site'].some(k=>w[k]!==p[k]))fail('已中獎人員資料不可變更：'+p.employeeId)}
  for(const p of rows)s.participants[p.employeeId]=p;detail='匯入 '+rows.length+' 筆';break;}
 case 'personDelete':{if(s.winners[op.id])fail('已中獎人員不可刪除');if(!s.participants[op.id])fail('人員已不存在');delete s.participants[op.id];detail=op.id;break;}
 case 'register':{const a=award(s,op.awardId),ids=[...new Set(op.ids)];if(!a.visible)fail('請先公開此獎項');if(!ids.length||ids.length!==op.ids.length)fail('未選取或重複選取工號');if(winnerCount(s,op.awardId)+ids.length>a.qty)fail('本獎項剩餘名額不足，請重新選取');for(const id of ids){if(!s.participants[id])fail('非參加者：'+id);if(s.winners[id])fail('已中獎：'+id)}
  for(const id of ids)s.winners[id]={...s.participants[id],awardId:op.awardId,claimed:false,drawTime:now,batchId:logId};detail=a.name+'：'+ids.join(', ');break;}
 case 'claim':{const w=s.winners[op.id];if(!w)fail('找不到中獎紀錄');if(w.claimed===op.claimed)fail('領獎狀態已更新');w.claimed=!!op.claimed;detail=op.id+(w.claimed?' 已領取':' 未領取');break;}
 case 'cancel':{const w=s.winners[op.id];if(!w)fail('找不到中獎紀錄');if(w.claimed)fail('請先撤銷領獎再取消中獎');detail=op.id+'：'+str(op.reason,200);delete s.winners[op.id];break;}
 case 'publish':s.settings.publicEnabled=!!op.enabled;detail=op.enabled?'開放公開中獎名單':'關閉公開中獎名單';break;
 case 'resetTest':{if(op.mode!=='rehearsal')fail('僅允許清空彩排資料');s.participants={};s.awards={};s.winners={};s.settings.publicEnabled=false;detail='清空彩排';break;}
 default:fail('不支援的操作');
 }
 s.revision=(Number(s.revision)||0)+1;s.auditLogs[logId]={type:op.type,actor,time:now,detail};s.public=projection(s);
 return s;
}
