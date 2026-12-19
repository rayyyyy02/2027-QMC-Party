import {api} from "./gashapon-api.js";
const $=id=>document.getElementById(id);
const params=new URLSearchParams(location.search);
if(params.get("demo")==="1"){location.replace("gashapon_demo.html")}
else{
const mode=params.get("rehearsal")==="1"?"rehearsal":"production";
const client=api(),state={id:"",photos:[null,null,null],busy:false,played:false,open:false,reading:false};
const labels=["同事合照","跨桌／跨部門","主管或團體照"];
if(mode==="rehearsal"){document.querySelector(".demo-badge").textContent="彩排模式 · 非正式獎品";document.querySelector(".hero .date").textContent="彩排專用 · TN / JN"}
function message(id,t,bad=false){$(id).textContent=t;$(id).classList.toggle("error",bad)}
function error(e){return e?.message||"連線失敗，請再試"};
function paint(){
 const n=state.photos.filter(Boolean).length;$("count").textContent=n+" / 3";$("progress").style.width=n/3*100+"%";$("progressBox").setAttribute("aria-valuenow",n);
 const ready=state.open&&state.id===$("emp").value&&/^\d{8}$/.test(state.id)&&n===3&&$("consent").checked&&!state.busy&&!state.played&&!state.reading;
 $("play").disabled=!ready;$("play").textContent=state.played?"本次扭蛋已完成":state.busy?"處理中，請勿關閉網頁…":ready?"轉動扭蛋！達摩出發":"🔒 完成任務後解鎖扭蛋";
 $("verify").disabled=state.busy||state.played;$("emp").disabled=state.busy||state.played;$("consent").disabled=state.busy||state.played;
 const c=$("photos");c.replaceChildren();
 state.photos.forEach((p,i)=>{
  const slot=document.createElement("div");slot.className="slot";const input=document.createElement("input");input.type="file";input.accept="image/*";input.className="hidden";
  const b=document.createElement("button");b.type="button";b.className="photobtn"+(p?" filled":"");b.disabled=state.busy||state.played||state.reading||!state.open;b.setAttribute("aria-label","選取第"+(i+1)+"張照片");
  if(p){const im=document.createElement("img");im.src=p.src;im.alt="合照預覽";b.append(im)}else{const cam=document.createElement("i");cam.className="camera";b.append(cam,document.createTextNode("＋ 選取照片"))}
  b.onclick=()=>input.click();input.onchange=()=>choose(i,input.files[0]);slot.append(input,b);
  if(p){const rm=document.createElement("button");rm.className="remove";rm.type="button";rm.textContent="×";rm.disabled=state.busy||state.played||state.reading;rm.onclick=()=>{state.photos[i]=null;paint()};slot.append(rm)}
  const l=document.createElement("div");l.className="slot-label";l.textContent=labels[i];const status=document.createElement("div");status.className="photo-status";status.textContent=p?"✓ 已選取":"任選合照";slot.append(l,status);c.append(slot);
 });
}
async function check(){try{await client.start();const r=await client.request(mode,"status");state.open=r.status==="open";message("officialState",({open:mode==="rehearsal"?"彩排已開放":"活動進行中",early:"🔒 活動尚未開始",ended:"活動已結束",closed:"🔒 主辦尚未開放"})[r.status]||"尚未開放");document.body.classList.add("gacha-ready");paint()}catch(e){state.open=false;message("officialState","連線失敗："+error(e),true);paint()}}
$("emp").oninput=()=>{$("emp").value=$("emp").value.replace(/\D/g,"").slice(0,8);state.id="";paint()};
$("verify").onclick=async()=>{const id=$("emp").value;if(!/^\d{8}$/.test(id)){message("idMsg","請輸入8位數工號",true);return}state.busy=true;paint();try{const r=await client.request(mode,"verify",{id});state.id=id;if(r.result){show(r.result,false)}else{message("idMsg","✓ 工號符合活動資格")}}catch(e){message("idMsg",error(e),true)}finally{state.busy=false;paint()}};
$("consent").onchange=paint;
async function choose(i,file){if(!file||state.reading||state.busy||state.played)return;state.reading=true;paint();try{if(file.size>20*1024*1024)throw Error("照片不能超過20MB");
 const src=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(file)});
 const im=await new Promise((ok,no)=>{const a=new Image();a.onload=()=>ok(a);a.onerror=no;a.src=src});
 const scale=Math.min(1,1600/Math.max(im.naturalWidth,im.naturalHeight)),canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(im.naturalWidth*scale));canvas.height=Math.max(1,Math.round(im.naturalHeight*scale));const ctx=canvas.getContext("2d");ctx.fillStyle="white";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(im,0,0,canvas.width,canvas.height);
 let out;for(const q of [.85,.7,.55,.4,.3]){out=canvas.toDataURL("image/jpeg",q);if(out.length<1380000)break}if(out.length>=1380000)throw Error("照片太大，請改選其他照片");
 if(state.photos.some((p,j)=>j!==i&&p?.src===out))throw Error("請勿重複上傳同一張照片");
 state.photos[i]={src:out};let hint="✓ 已選取，請自行確認至少兩人";if("FaceDetector" in window){try{const faces=await new FaceDetector({maxDetectedFaces:10,fastMode:true}).detect(canvas);hint=faces.length>=2?"✓ 初步偵測到至少兩張臉":"提醒：請確認為兩人以上合照（不阻擋遊戲）"}catch{}}
 message("photoMsg",hint);
 }catch(e){message("photoMsg",error(e)+"；若無法預覽請使用 JPG 或 PNG。",true)}finally{state.reading=false;paint()}}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function show(r,scroll=true){state.played=true;state.photos=[null,null,null];paint();$("runner").className="runner "+(r.win?"win":"lose");$("gameText").textContent=r.win?"成功闖關！":"差一點就到了！";
 const result=$("result");result.className="result show "+(r.win?"win":"lose");result.replaceChildren();const h=document.createElement("h3");h.textContent=r.win?"恭喜！好運到手":"差一點！下次好運";const cap=document.createElement("div");cap.className="capsule";cap.textContent=r.win?"🎁":"福";result.append(cap,h);
 const p=document.createElement("p");p.textContent=r.win?r.gift:"謝謝你一起留下美好回憶！";result.append(p);
 if(r.win){const t=document.createElement("div");t.className="ticket";const caption=document.createElement("small");caption.textContent=mode==="rehearsal"?"彩排券 · 不可兌換":r.claimed?"已領取":"請向主辦人員出示此券及員工證";const code=document.createElement("strong");code.textContent=r.ticket;const sub=document.createElement("small");sub.textContent="工號 "+r.employeeId;t.append(caption,code,sub);result.append(t)}
 message("gameStatus","本次活動每人限一次。若重新開啟請使用原本瀏覽器。");if(scroll)result.scrollIntoView({behavior:"smooth",block:"nearest"})}
$("play").onclick=async()=>{if($("play").disabled)return;state.busy=true;paint();message("gameStatus","照片上傳及確認中，請不要關閉頁面");
 try{const r=await client.request(mode,"submit",{id:state.id,consent:true,photos:state.photos.map(p=>p.src.split(",")[1])});if(!r.result)throw Error("未取得結果，請重新確認工號");
 $("runner").style.setProperty("--end",r.result.win?"74%":"50%");$("runner").className="runner running";message("gameText","達摩出發！");await wait(4000);show(r.result);
 }catch(e){message("gameStatus",error(e),true)}finally{state.busy=false;paint()}};
paint();check();document.addEventListener("visibilitychange",()=>{if(!document.hidden&&!state.busy&&!state.played)check()});
}
