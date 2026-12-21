/* STYLING TEAM OS — 실제 버전 (2026-12-20)
   로그인: 이메일 → 6자리 코드 (클레임·현장지원포털과 같은 Supabase). 스타일링팀만 들어온다(is_styling).
   저장: styling_items 한 표. kind 별로 한 줄 = 고객 1명 / 계약 1건 / 견적 1장 … 내용은 data(jsonb).
   내 컴퓨터에서 http://localhost:8770/app/?demo 로 열면 로그인 없이 예시 데이터로 본다(저장 안 됨). */
(()=>{
"use strict";
const CFG=window.STYLING_CONFIG||{};
const DEMO=new URLSearchParams(location.search).has("demo")&&/^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const sb=!DEMO&&window.supabase&&CFG.supabaseUrl?window.supabase.createClient(CFG.supabaseUrl,CFG.supabaseAnonKey):null;
const BUCKET="styling-files";

const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=t=>String(t??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const won=n=>Math.round(n||0).toLocaleString("ko-KR");
const man=n=>Math.round((n||0)/10000).toLocaleString("ko-KR")+"만";
const pad=n=>String(n).padStart(2,"0");
const iso=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const today=()=>iso(new Date());
const md=s=>s?`${s.slice(5,7)}.${s.slice(8,10)}`:"";
const ymd=s=>s?s.slice(0,10).replace(/-/g,"."):"";
const dday=s=>s?Math.round((new Date(s.slice(0,10)+"T00:00")-new Date(today()+"T00:00"))/864e5):null;
const WD="일월화수목금토";
const dtText=s=>{if(!s)return"";const d=new Date(s);if(isNaN(d))return s;const h=d.getHours();
  return `${d.getFullYear()}년 ${d.getMonth()+1}월 ${d.getDate()}일 ${h<12?"AM":"PM"} ${h%12||12}:${pad(d.getMinutes())}`;};
const dtShort=s=>s?`${md(s)}${s.length>10?" "+s.slice(11,16):""}`:"";
const yymm=()=>today().slice(2,4)+today().slice(5,7);
function toast(t){$$(".toast").forEach(x=>x.remove());const d=document.createElement("div");d.className="toast";d.textContent=t;document.body.appendChild(d);setTimeout(()=>d.remove(),2800);}

/* ───────── 자료 ───────── */
const KINDS=["customer","contract","quote","po","as","vendor","portfolio","member","setting"];
const D={};KINDS.forEach(k=>D[k]=[]);
const S={email:"",name:"",admin:false,ready:false,emp:[],hasEmp:false,extra:[]};
const byId=(k,id)=>D[k].find(x=>x._id===id);
const clean=x=>{const o={};for(const k in x)if(k[0]!=="_")o[k]=x[k];return o;};
const setting=(key,def="")=>{const r=D.setting.find(x=>x.key===key);return r?r.value:def;};

const real={
  async access(){
    const a=await sb.rpc("is_styling");if(a.error)return {error:a.error};
    const b=await sb.rpc("is_admin");return {ok:!!a.data,admin:!!b.data};
  },
  async loadAll(){let from=0,out=[];for(;;){
    const {data,error}=await sb.from("styling_items").select("id,kind,data,updated_at").order("created_at").range(from,from+999);
    if(error)throw error;out=out.concat(data);if(data.length<1000)break;from+=1000;}return out;},
  async employees(){const {data,error}=await sb.from("employees").select("email,name,dept,title,status").eq("status","재직");if(error)throw error;return data;},
  async insert(kind,data){const {data:r,error}=await sb.from("styling_items").insert({kind,data}).select("id,updated_at").single();if(error)throw error;return r;},
  async update(id,data){const {data:r,error}=await sb.from("styling_items").update({data}).eq("id",id).select("updated_at").single();if(error)throw error;return r;},
  async remove(id){const {error}=await sb.from("styling_items").delete().eq("id",id);if(error)throw error;},
  async upload(path,blob,type){const {error}=await sb.storage.from(BUCKET).upload(path,blob,{contentType:type,upsert:false});if(error)throw error;},
  async url(path){const {data,error}=await sb.storage.from(BUCKET).createSignedUrl(path,3600);if(error)throw error;return data.signedUrl;},
  async removeFiles(paths){if(paths.length)await sb.storage.from(BUCKET).remove(paths);},
  async allowed(){const {data,error}=await sb.from("styling_members").select("email,added_at").order("added_at");if(error)throw error;return data;},
  async allow(email){const {error}=await sb.from("styling_members").insert({email,added_by:S.email});if(error)throw error;},
  async disallow(email){const {error}=await sb.from("styling_members").delete().eq("email",email);if(error)throw error;},
  listen(){
    if(real._on)return;real._on=true;
    sb.channel("styling-items").on("postgres_changes",{event:"*",schema:"public",table:"styling_items"},p=>{
      if(p.eventType==="DELETE"){const id=p.old&&p.old.id;if(!id)return;let hit=false;
        KINDS.forEach(k=>{const i=D[k].findIndex(x=>x._id===id);if(i>=0){D[k].splice(i,1);hit=true;}});if(hit)softRender();return;}
      const r=p.new;if(!r||!D[r.kind])return;const x=byId(r.kind,r.id);
      if(x){if(x._at===r.updated_at||x._busy||timers.has(x._id))return;   /* 내가 방금 저장한 것 · 저장 중인 것은 그대로 */
        for(const k in x)if(k[0]!=="_")delete x[k];Object.assign(x,r.data,{_at:r.updated_at});}
      else{if(inserting>0){late.push(r);return;}D[r.kind].push(Object.assign({},r.data,{_id:r.id,_at:r.updated_at}));}
      softRender();
    }).subscribe();
  },
  async signOut(){await sb.auth.signOut();}
};
let inserting=0;const late=[];

/* 미리보기(?demo): 메모리에만 */
let dseq=0;
const demo={
  async access(){return {ok:true,admin:true};},
  async loadAll(){return demoRows();},
  async employees(){return [{email:"a@x",name:"A 프로",dept:"스타일링팀"},{email:"b@x",name:"B 프로",dept:"스타일링팀"},{email:"c@x",name:"C 프로",dept:"스타일링팀"},{email:"d@x",name:"D 프로",dept:"서울8팀"},{email:"e@x",name:"E 프로",dept:"서울1팀"}];},
  async insert(){return {id:"n"+(++dseq),updated_at:new Date().toISOString()};},
  async update(){return {updated_at:new Date().toISOString()};},
  async remove(){}, async upload(){}, async url(p){return p;}, async removeFiles(){},
  async allowed(){return [{email:"d@x"}];}, async allow(){}, async disallow(){}, listen(){}, async signOut(){location.search="";}
};
const api=DEMO?demo:real;

/* 저장: 줄마다 순서대로. lazy 는 입력이 멈추고 0.7초 뒤 */
const timers=new Map();let busy=0,failed=false;
function saveLabel(){const el=$("#saveSt");if(!el)return;
  el.classList.toggle("err",failed&&!busy&&!timers.size);
  el.textContent=busy||timers.size?"저장 중…":failed?"저장 안 됨 · 연결 확인":S.saved?"저장됨":"";}
function saveNow(x){
  clearTimeout(timers.get(x._id));timers.delete(x._id);busy++;x._busy=(x._busy||0)+1;saveLabel();
  x._q=(x._q||Promise.resolve()).then(async()=>{
    try{const r=await api.update(x._id,clean(x));x._at=r.updated_at;failed=false;S.saved=true;}
    catch(e){console.error(e);failed=true;toast("저장하지 못했습니다. 연결을 확인하고 다시 고쳐 주세요.");}
    finally{busy--;x._busy--;saveLabel();}
  });
  return x._q;
}
function save(x,lazy){
  if(!lazy)return saveNow(x);
  clearTimeout(timers.get(x._id));timers.set(x._id,setTimeout(()=>saveNow(x),700));saveLabel();
}
function flush(){[...timers.keys()].forEach(id=>{for(const k of KINDS){const x=byId(k,id);if(x){saveNow(x);break;}}});}
addEventListener("beforeunload",e=>{if(timers.size||busy){flush();e.preventDefault();e.returnValue="";}});
document.addEventListener("visibilitychange",()=>{if(document.hidden)flush();});
async function add(kind,data){
  inserting++;
  try{const r=await api.insert(kind,data);const x=Object.assign({},data,{_id:r.id,_at:r.updated_at});D[kind].push(x);S.saved=true;saveLabel();return x;}
  catch(e){console.error(e);toast("저장하지 못했습니다. 연결을 확인해 주세요.");throw e;}
  finally{inserting--;if(!inserting){late.splice(0).forEach(r=>{if(!byId(r.kind,r.id))D[r.kind].push(Object.assign({},r.data,{_id:r.id,_at:r.updated_at}));});}}
}
async function del(kind,x){
  try{await api.remove(x._id);const i=D[kind].indexOf(x);if(i>=0)D[kind].splice(i,1);return true;}
  catch(e){console.error(e);toast("지우지 못했습니다. 연결을 확인해 주세요.");return false;}
}

/* 다른 사람이 저장한 것이 들어왔을 때: 입력 중이면 끝난 뒤에 다시 그린다 */
let wantRender=false;
function softRender(){
  const a=document.activeElement;
  if(!$("#modal").hidden||(a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))){wantRender=true;return;}
  renderAll();renderQuote();
}
document.addEventListener("focusout",()=>setTimeout(()=>{if(wantRender&&!(document.activeElement&&/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName))&&$("#modal").hidden){wantRender=false;renderAll();renderQuote();}},150));

/* 사진·첨부 */
const urls=new Map();
async function fileUrl(p){if(!urls.has(p))urls.set(p,api.url(p).catch(()=>""));return urls.get(p);}
function hydrate(root=document){root.querySelectorAll("img[data-p]:not([src])").forEach(async im=>{const u=await fileUrl(im.dataset.p);if(u)im.src=u;});}
async function shrink(file){
  if(file.size<400*1024)return null;
  const bm=await createImageBitmap(file),k=Math.min(1,1800/Math.max(bm.width,bm.height));
  const c=document.createElement("canvas");c.width=Math.round(bm.width*k);c.height=Math.round(bm.height*k);
  c.getContext("2d").drawImage(bm,0,0,c.width,c.height);
  return new Promise(r=>c.toBlob(r,"image/jpeg",.85));
}
async function putFile(folder,file){
  let blob=file,type=file.type||"application/octet-stream",ext=((file.name||"").split(".").pop()||"bin").toLowerCase().replace(/[^a-z0-9]/g,"")||"bin";
  if(/^image\//.test(type)&&type!=="image/gif"){try{const r=await shrink(file);if(r){blob=r;type="image/jpeg";ext="jpg";}}catch(e){}}
  if(blob.size>20*1024*1024){toast("파일 하나는 20MB까지 올릴 수 있습니다.");return null;}
  if(DEMO){const u=URL.createObjectURL(blob);return {path:u,name:file.name,size:blob.size,at:today(),by:S.name};}
  const path=`${folder}/${Date.now()}-${Math.random().toString(36).slice(2,8)}.${ext}`;
  try{await api.upload(path,blob,type);}catch(e){console.error(e);toast("파일을 올리지 못했습니다.");return null;}
  return {path,name:file.name,size:blob.size,at:today(),by:S.name};
}
async function openFile(p){const u=await fileUrl(p);if(u)window.open(u,"_blank","noopener");else toast("파일을 열지 못했습니다.");}

/* ───────── 담당자 ───────── */
const isTeamEmp=e=>(e.dept||"").includes("스타일링")||S.extra.includes(e.email);
function team(){
  const list=S.emp.filter(isTeamEmp).map(e=>({email:e.email,name:e.name}));
  D.member.forEach(m=>{const t=list.find(x=>x.email===m.email);
    if(t){t.tel=m.tel;if(m.show===false)t.hide=true;}
    else if(m.show)list.push({email:m.email,name:m.name,tel:m.tel});});
  return list.filter(x=>!x.hide);
}
function whoList(keep){const names=team().map(t=>t.name);
  if(!names.length&&S.name)names.push(S.name);
  if(keep&&!names.includes(keep))names.push(keep);return names;}
const telOf=name=>{const t=team().find(x=>x.name===name)||D.member.find(m=>m.name===name);return t&&t.tel||"";};
const inTeam=()=>team().some(t=>t.name===S.name);

/* ───────── 입력 창 ───────── */
function closeModal(){$("#modal").hidden=true;$("#modal").innerHTML="";if(wantRender){wantRender=false;renderAll();renderQuote();}}
function openForm({title,fields,init={},ok="저장",onOk,onDel,delLabel="지우기",extra=[]}){
  const m=$("#modal");
  const fld=f=>{
    if(f.sect)return `<div class="sect">${esc(f.sect)}</div>`;
    const v=init[f.k]??f.def,id="f_"+f.k,full=f.full||f.t==="textarea"||f.t==="checks"?" full":"";
    const lab=`${esc(f.l)}${f.req?" *":""}`,hint=f.hint?`<small>${esc(f.hint)}</small>`:"";
    if(f.t==="images")return `<div class="fld full">${lab}<div class="thumbs pick" id="${id}"></div><div class="files"><label class="btn sm upl">+ 사진 고르기<input type="file" accept="image/*" multiple data-imgs="${f.k}"></label></div>${hint}</div>`;
    if(f.t==="checks")return `<div class="fld${full}">${lab}<div class="checks" id="${id}">${f.opts.map(o=>`<label><input type="checkbox" value="${esc(o)}" ${(v||[]).includes(o)?"checked":""}>${esc(o)}</label>`).join("")}</div>${hint}</div>`;
    let inp;
    if(f.t==="select")inp=`<select id="${id}">${f.opts.map(o=>{const [val,txt]=Array.isArray(o)?o:[o,o];return `<option value="${esc(val)}" ${String(v??"")===String(val)?"selected":""}>${esc(txt)}</option>`}).join("")}</select>`;
    else if(f.t==="textarea")inp=`<textarea id="${id}" placeholder="${esc(f.ph||"")}">${esc(v??"")}</textarea>`;
    else if(f.t==="image")inp=`<input type="file" id="${id}" accept="image/*">${v?`<small>올린 사진이 있습니다. 새로 고르면 바뀝니다.</small>`:""}`;
    else{const type={number:"number",date:"date",datetime:"datetime-local",tel:"tel"}[f.t]||"text";
      inp=`<input type="${type}" id="${id}" value="${esc(v??"")}" placeholder="${esc(f.ph||"")}" ${f.t==="number"?'step="any" inputmode="decimal"':""} ${f.ro?"readonly":""}>`;}
    return `<label class="fld${full}">${lab}${inp}${hint}</label>`;
  };
  m.innerHTML=`<form class="mform" novalidate><h3>${esc(title)}</h3><div class="flds">${fields.map(fld).join("")}</div>
    <footer>${onDel?`<button type="button" class="btn danger" data-del>${esc(delLabel)}</button>`:""}${extra.map((x,i)=>`<button type="button" class="btn" data-x="${i}">${esc(x.label)}</button>`).join("")}
      <span class="sp"></span><button type="button" class="btn" data-cancel>닫기</button>${onOk?`<button type="submit" class="btn primary">${esc(ok)}</button>`:""}</footer></form>`;
  m.hidden=false;
  const form=m.querySelector("form");
  /* 여러 장 사진 칸: 올려 둔 사진(keep)과 새로 고른 사진(add)을 따로 들고 있다가 저장할 때 넘긴다 */
  const imgs={};
  const drawImgs=k=>{const st=imgs[k],box=form.querySelector("#f_"+k);
    box.innerHTML=st.keep.map((p,i)=>`<a data-img-open="${i}" title="크게 보기"><img data-p="${esc(p)}" alt=""><button type="button" class="rm" data-img-rm="k${i}" title="빼기" aria-label="사진 빼기">×</button></a>`).join("")
      +st.add.map((x,i)=>`<a class="new" title="새로 고른 사진"><img src="${x.url}" alt=""><button type="button" class="rm" data-img-rm="a${i}" title="빼기" aria-label="사진 빼기">×</button></a>`).join("");
    box.dataset.k=k;box.hidden=!(st.keep.length+st.add.length);hydrate(box);};
  fields.filter(f=>f.t==="images").forEach(f=>{imgs[f.k]={keep:[...(init[f.k]??f.def??[])],add:[]};drawImgs(f.k);});
  form.addEventListener("change",e=>{const k=e.target.dataset&&e.target.dataset.imgs;if(!k)return;
    for(const file of e.target.files)imgs[k].add.push({file,url:URL.createObjectURL(file)});
    e.target.value="";drawImgs(k);});
  const first=form.querySelector("input:not([readonly]),select,textarea");if(first&&!matchMedia("(max-width:760px)").matches)first.focus();
  form.addEventListener("click",async e=>{
    if(e.target.closest("[data-cancel]")){closeModal();return;}
    const rm=e.target.closest("[data-img-rm]");
    if(rm){e.preventDefault();const k=rm.closest(".thumbs").dataset.k,w=rm.dataset.imgRm;imgs[k][w[0]==="k"?"keep":"add"].splice(+w.slice(1),1);drawImgs(k);return;}
    const op=e.target.closest("[data-img-open]");
    if(op){openFile(imgs[op.closest(".thumbs").dataset.k].keep[+op.dataset.imgOpen]);return;}
    const x=e.target.closest("[data-x]");if(x){extra[+x.dataset.x].fn();return;}
    if(e.target.closest("[data-del]")){if(await onDel()!==false)closeModal();}
  });
  form.addEventListener("submit",async e=>{
    e.preventDefault();const vals={};
    for(const f of fields){if(f.sect)continue;const el=form.querySelector("#f_"+f.k);
      if(f.t==="checks")vals[f.k]=[...el.querySelectorAll("input:checked")].map(x=>x.value);
      else if(f.t==="image")vals[f.k]=el.files[0]||null;
      else if(f.t==="images"){vals[f.k]={keep:imgs[f.k].keep.slice(),add:imgs[f.k].add.map(x=>x.file)};continue;}
      else if(f.t==="number")vals[f.k]=el.value===""?null:parseFloat(el.value);
      else vals[f.k]=el.value.trim();
      if(f.req&&(vals[f.k]===""||vals[f.k]==null)){toast(`'${f.l}' 칸을 채워 주세요.`);el.focus&&el.focus();return;}}
    const btn=form.querySelector("[type=submit]");btn.disabled=true;
    try{if(await onOk(vals)!==false)closeModal();}catch(err){console.error(err);}
    finally{btn.disabled=false;}
  });
}
$("#modal").addEventListener("mousedown",e=>{if(e.target===e.currentTarget)closeModal();});
addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("#modal").hidden)closeModal();});

/* 고객 고르기: 있는 고객을 고르거나 새 이름을 넣는다 */
const cuFields=(cuId)=>[
  {k:"cuId",l:"고객",t:"select",def:cuId||"",opts:[["","새 고객 · 아래에 이름 입력"],...D.customer.slice().sort((a,b)=>a.name.localeCompare(b.name,"ko")).map(u=>[u._id,`${u.name}${u.tel?" · "+u.tel.slice(-4):""}`])]},
  {k:"cuName",l:"새 고객 이름",ph:"목록에 없을 때만"},
];
async function resolveCu(v,who){
  if(v.cuId)return byId("customer",v.cuId);
  if(!v.cuName){toast("고객을 고르거나 새 고객 이름을 넣어 주세요.");return null;}
  return add("customer",{name:v.cuName,tel:v.cuTel||"",src:"",who:who||S.name,first:today(),last:today(),fam:"",pet:"",addr:"",taste:[],memo:"",consent:"대기",log:[[today(),S.name,"고객 등록"]],meetAt:"",place:""});
}

/* ───────── 화면 전환 ───────── */
const STAGES=["상담","제안","계약","발주","배송·설치","촬영","정산 완료"];
const TITLES={today:"오늘",customers:"고객 관리",quote:"견적서",contracts:"매출·계약가",board:"진행 보드",orders:"발주서",as:"AS·접수 관리",vendors:"업체 정리",portfolio:"포트폴리오"};
const ADD={customers:["+ 고객 등록",()=>editCustomer()],contracts:["+ 계약 등록",()=>editContract()],orders:["+ 발주서 작성",()=>editPO()],as:["+ AS 접수",()=>editAS()],vendors:["+ 업체 등록",()=>editVendor()],portfolio:["+ 포트폴리오 등록",()=>editPF()]};
let view="today";
function route(){
  let v=(location.hash.slice(1)||"today");
  $("#moreSheet").hidden=v!=="more";
  if(v==="more")return;
  if(!TITLES[v])v="today";view=v;
  Object.keys(TITLES).forEach(k=>$("#v-"+k).hidden=k!==v);
  $$("a[data-v]").forEach(a=>a.setAttribute("aria-current",a.dataset.v===v?"page":"false"));
  const inMore=!["today","customers","quote","board"].includes(v);$("[data-more]").setAttribute("aria-current",inMore?"page":"false");
  $$(".detail.open").forEach(d=>{if(d.id!==keepSheet)d.classList.remove("open")});keepSheet=null;
  $("#title").textContent=TITLES[v];
  $("#addBtn").hidden=!ADD[v];$("#addBtn").textContent=ADD[v]?ADD[v][0]:"";
  scrollTo(0,0);
}
addEventListener("hashchange",route);
$("#addBtn").addEventListener("click",()=>{if(ADD[view])ADD[view][1]();});
const isPhone=()=>matchMedia("(max-width:760px)").matches;
let keepSheet=null;
function openSheet(id){if(isPhone()){$("#"+id).classList.add("open");$("#"+id).scrollTop=0;}}
document.addEventListener("click",e=>{if(e.target.closest("[data-back]"))e.target.closest(".detail").classList.remove("open");});
const BACK=`<button class="back" data-back>‹ 목록</button>`;
const EMPTY=(t,n)=>`<tr><td colspan="${n}" class="empty">${t}</td></tr>`;
const whoOpts=keep=>whoList(keep).map(n=>[n,n]);

/* 어디서든 그 건으로 가기 */
function go(kind,id){
  if(kind==="customer")openCustomer(id);
  else if(kind==="contract")openContract(id);
  else if(kind==="quote"){qSel=id;renderQuote();location.hash="quote";}
  else if(kind==="po"){poSel=id;poFilt="all";syncSeg("#poSeg","all");renderOrders();keepSheet="poDetail";openSheet("poDetail");location.hash="orders";}
  else if(kind==="as"){asSel=id;asFilt="all";syncSeg("#asSeg","all");renderAS();keepSheet="asDetail";openSheet("asDetail");location.hash="as";}
}
const syncSeg=(sel,f)=>$$(sel+" button").forEach(x=>x.setAttribute("aria-pressed",x.dataset.f===f));
document.addEventListener("click",e=>{const g=e.target.closest("[data-go]");if(!g||e.target.closest("button,a,input,select"))return;const [k,id]=g.dataset.go.split(":");if(id)go(k,id);else location.hash=k;});

/* ───────── 계산 공통 ───────── */
const ctsOf=u=>D.contract.filter(c=>c.cuId===u._id);
function cuStatus(u){const cs=ctsOf(u);
  if(cs.some(c=>c.stage>=2&&c.stage<6))return "계약 고객";
  if(cs.some(c=>c.stage<2))return cs.some(c=>c.stage===6)?"재문의":"상담 중";
  return cs.length?"완료 고객":"상담 중";}
const payNames=c=>c.of===3?["계약금","중도금","잔금"]:c.kind==="커튼·블라인드"?["선수금","잔금"]:["계약금","잔금"];
const payRatio=c=>c.of===3?[.3,.4,.3]:c.kind==="커튼·블라인드"?[.7,.3]:[.5,.5];
const payAmt=(c,i)=>{const r=payRatio(c);if(i<r.length-1)return Math.round(c.price*r[i]/10000)*10000;
  return c.price-r.slice(0,-1).reduce((a,x)=>a+Math.round(c.price*x/10000)*10000,0);};
const paidN=c=>(c.pays||[]).filter(Boolean).length;
const gotAmt=c=>(c.pays||[]).reduce((a,p,i)=>a+(p?payAmt(c,i):0),0);
const poSum=p=>(p.items||[]).reduce((a,i)=>a+(+i.qty||0)*(+i.price||0),0);
function costOf(c){const ps=D.po.filter(p=>p.ct===c._id);
  if(!ps.length&&!c.costIn)return null;return ps.reduce((a,p)=>a+poSum(p),0)+(c.costIn||0);}
const asFree=a=>{if(!a.installed)return null;return new Date(today())-new Date(a.installed)<=365*864e5;};
const freeChip=a=>{const f=asFree(a);return `<span class="chip ${f?"gold":"line"}">${f==null?"설치일 확인":f?"무상":"유상"}</span>`;};
function nextNo(kind,prefix,field="id"){const n=D[kind].map(x=>String(x[field]||"")).filter(s=>s.startsWith(prefix)).map(s=>parseInt(s.slice(prefix.length),10)||0);
  return prefix+pad((n.length?Math.max(...n):0)+1);}

/* ───────── 오늘 ───────── */
function renderToday(){
  const C=D.contract,Q=D.quote,PO=D.po,AS=D.as,t=today();
  const d=new Date();$("#todayLbl").textContent=`${d.getFullYear()}년 ${d.getMonth()+1}월 ${d.getDate()}일 ${WD[d.getDay()]}요일`;
  $("#k-active").textContent=C.filter(c=>c.stage>=2&&c.stage<=5).length+"곳";
  const ym=t.slice(0,7),pm=iso(new Date(d.getFullYear(),d.getMonth()-1,1)).slice(0,7);
  const mine=C.filter(c=>(c.date||"").startsWith(ym)),prev=C.filter(c=>(c.date||"").startsWith(pm)).length;
  $("#k-month").textContent=mine.length+"건";
  $("#k-month2").textContent=`${man(mine.reduce((a,c)=>a+c.price,0))} · 전월 ${prev}건`;
  const sent=Q.filter(q=>q.status==="보냄"),old=sent.filter(q=>q.sentAt&&dday(q.sentAt)<=-3).length;
  $("#k-q").textContent=sent.length+"건";$("#k-q2").textContent=old?`보낸 지 3일 넘은 건 ${old}`:"보낸 뒤 회신 전";
  $("#k-po").textContent=PO.filter(p=>p.status==="작성 중").length+"건";
  $("#k-po2").textContent=`입고 기다림 ${PO.filter(p=>p.status==="발주함").length}건`;
  const ao=AS.filter(a=>a.status!=="종결");$("#k-as").textContent=ao.length+"건";
  $("#k-as2").textContent=`무상 ${ao.filter(a=>asFree(a)).length} · 유상 ${ao.filter(a=>asFree(a)===false).length}`;
  const max=Math.max(1,...STAGES.map((_,i)=>C.filter(c=>c.stage===i).length));
  $("#stageBars").innerHTML=STAGES.map((s,i)=>{const n=C.filter(c=>c.stage===i).length;
    return `<div class="stg"><span>${s}</span><span class="bar"><i style="width:${n/max*100}%"></i></span><b>${n}</b></div>`}).join("");

  /* 일정: 오늘부터 7일 */
  const ev=[];
  D.customer.forEach(u=>{if(u.meetAt)ev.push({at:u.meetAt,kind:"미팅",cls:"",title:`${u.name} 님`,sub:u.place||"상담 미팅",who:u.who,go:"customer:"+u._id});});
  C.forEach(c=>{if(c.nextDate&&c.stage<6)ev.push({at:c.nextDate,kind:STAGES[c.stage],cls:c.stage===4?"dark":"line",title:`${c.site} · ${c.name}`,sub:c.next||"다음 일정",who:c.who,go:"contract:"+c._id});});
  AS.forEach(a=>{if(a.visit&&a.status!=="종결")ev.push({at:a.visit,kind:"AS 방문",cls:"warn",title:`${a.cu} 님 · ${a.site||""}`,sub:a.what,who:a.who,go:"as:"+a._id});});
  PO.forEach(p=>{if(p.due&&p.status==="발주함")ev.push({at:p.due,kind:"입고",cls:"line",title:`${p.vendor} · ${p.site}`,sub:"입고 예정일",who:p.who||"",go:"po:"+p._id});});
  const days=ev.filter(e=>{const n=dday(e.at);return n>=0&&n<=7}).sort((a,b)=>a.at.localeCompare(b.at));
  const groups={};days.forEach(e=>(groups[e.at.slice(0,10)]=groups[e.at.slice(0,10)]||[]).push(e));
  $("#schedEl").innerHTML=Object.keys(groups).map(day=>{const n=dday(day),w=WD[new Date(day+"T00:00").getDay()];
    return `<div class="day">${n===0?"오늘 ":n===1?"내일 ":""}${md(day)} (${w})</div><ul class="sched">${groups[day].map(e=>
      `<li data-go="${e.go}"><time>${e.at.length>10?e.at.slice(11,16):"종일"}</time><span class="chip ${e.cls}">${esc(e.kind)}</span><div><b>${esc(e.title)}</b><p>${esc(e.sub)}</p></div><span class="who">${esc(e.who)}</span></li>`).join("")}</ul>`}).join("")
    ||`<p class="empty">7일 안에 잡힌 일정이 없습니다.<br>고객의 미팅 시간, 계약의 다음 일정, AS 방문 시간을 넣으면 여기에 모입니다.</p>`;

  /* 할 일: 내 담당 건(담당자가 아니면 팀 전체) */
  const me=inTeam(),mineOnly=x=>!me||x===S.name;
  $("#todoTitle").textContent=me?"내 할 일":"팀 할 일";
  const todo=[];
  PO.filter(p=>p.status==="작성 중"&&mineOnly(p.who)).forEach(p=>todo.push({t:`${p.site} · ${p.vendor} 발주서 보내기`,s:"발주서",due:p.due,go:"po:"+p._id}));
  sent.filter(q=>q.sentAt&&dday(q.sentAt)<=-3&&mineOnly(q.who)).forEach(q=>todo.push({t:`${q.cu} · 보낸 견적 회신 확인`,s:`견적서 · 보낸 지 ${-dday(q.sentAt)}일`,go:"quote:"+q._id}));
  AS.filter(a=>a.status==="접수"&&mineOnly(a.who)).forEach(a=>todo.push({t:`${a.cu} · AS 방문 일정 잡기`,s:"AS·접수",go:"as:"+a._id}));
  C.filter(c=>c.stage<6&&c.nextDate&&dday(c.nextDate)<=1&&mineOnly(c.who)).forEach(c=>todo.push({t:`${c.site} · ${c.next||"다음 일정"}`,s:`${STAGES[c.stage]} 단계`,due:c.nextDate,go:"contract:"+c._id}));
  C.filter(c=>c.stage===6&&paidN(c)<c.of&&mineOnly(c.who)).forEach(c=>todo.push({t:`${c.name} · ${payNames(c)[c.of-1]} 입금 확인`,s:"정산 완료 단계 · 받을 돈 남음",go:"contract:"+c._id}));
  $("#todoEl").innerHTML=todo.map(x=>{const n=x.due?dday(x.due):null;
    return `<li data-go="${x.go}"><span class="dot"></span><div><p>${esc(x.t)}</p><small>${esc(x.s)}</small></div>${n==null?"":`<span class="chip ${n<=0?"warn":""} due">${n<0?"지남":n===0?"오늘":n===1?"내일":md(x.due)}</span>`}</li>`}).join("")
    ||`<li><div><small>지금 챙길 일이 없습니다. 보내기 전 발주서, 회신 없는 견적, 일정 전 AS, 오늘·내일 일정이 여기에 모입니다.</small></div></li>`;
}

/* ───────── 고객 ───────── */
const SIGN="HOMELUDENS.\nStandard of Living Space";
const meetBlock=x=>`일정 변경 또는 조정이 필요하신 경우,\n담당 디자이너에게 연락 부탁드립니다.\n\n▮ 디자이너: ${x.who}\n▮ 전화번호: ${x.wtel}\n▮ 상담주소: ${x.place||"(상담 장소)"}`;
const SMS=[
 ["사전 안내",x=>`안녕하세요, ${x.name}님.\n홈루덴스 상담 신청이 완료되었습니다.\n\n담당 디자이너가 배정되어 곧 유선으로 일정 안내드리겠습니다.\n\n▮ 담당: ${x.who} (${x.wtel})\n\n감사합니다.\n\n${SIGN}`],
 ["부재중 안내",x=>`안녕하세요, ${x.name}님. 홈루덴스입니다.\n\n상담 안내차 연락드렸으나 부재중이시어 문자 남깁니다. 편하신 시간에 답장이나 전화 주시면 안내 도와드리겠습니다.\n\n▮ 담당: ${x.who} (${x.wtel})`],
 ["미팅 사전 안내",x=>`안녕하세요, ${x.name}님.\n\n${x.meet||"(미팅 시간)"}에 ${x.name}님의 인테리어 상담이 예정되어 있습니다.\n\n${meetBlock(x)}\n\n공간에 대한 생각과 바람을 편하게 들려주세요.\n\n${SIGN}`],
 ["미팅 확정 안내",x=>`안녕하세요, ${x.name}님.\n\n${x.meet||"(미팅 시간)"}에 ${x.name}님의 인테리어 상담이 확정되었습니다.\n\n${meetBlock(x)}\n\n${SIGN}`],
];
let smsSel=0;
const proName=n=>!n?"":/프로$/.test(n)?n:n+" 프로";
const smsText=u=>SMS[smsSel][1]({name:u.name,who:proName(u.who),wtel:telOf(u.who)||"(담당자 전화번호)",meet:dtText(u.meetAt),place:u.place});
let cuFilt="all",cuSel=null;
function cuRows(){
  const q=$("#cuQ").value.trim();
  return D.customer.filter(u=>{
    if(q&&!(u.name+(u.tel||"")+(u.tel||"").replace(/\D/g,"")+(u.addr||"")+ctsOf(u).map(c=>c.site).join("")).includes(q))return false;
    const s=cuStatus(u);
    if(cuFilt==="상담 중")return s==="상담 중"||s==="재문의";
    if(cuFilt!=="all")return s===cuFilt;
    return true;}).sort((a,b)=>(b.last||"").localeCompare(a.last||""));
}
const stChip=s=>`<span class="chip ${s==="계약 고객"?"gold":s==="완료 고객"?"":"line"}">${s}</span>`;
function renderCustomers(){
  const list=cuRows();
  if(list.length&&!list.some(u=>u._id===cuSel))cuSel=list[0]._id;
  $("#cuBody").innerHTML=list.map(u=>{const cs=ctsOf(u),sum=cs.reduce((a,c)=>a+c.price,0);
    return `<tr data-cu="${u._id}" aria-selected="${u._id===cuSel}">
    <td><b>${esc(u.name)}</b><div class="addr">${esc(cs[0]?cs[0].site.split(" · ")[0]:u.addr||"계약 전")}</div></td>
    <td class="tel m-hide">${esc(u.tel)}</td>
    <td class="m-hide"><span class="sub">${esc(u.src)}</span></td>
    <td>${stChip(cuStatus(u))}</td>
    <td class="num">${cs.length?`${cs.length}건<div class="sub">${man(sum)}</div>`:`<span class="sub">-</span>`}</td>
    <td class="m-hide"><span class="sub">${md(u.last)}</span></td>
    <td>${esc(u.who)}</td></tr>`}).join("")||EMPTY(D.customer.length?"조건에 맞는 고객이 없습니다":"아직 등록한 고객이 없습니다.<br>위의 <b>+ 고객 등록</b>으로 첫 고객을 넣어 주세요.",7);
  if(!list.length){$("#cuDetail").innerHTML=`<div class="empty">고객을 고르면 여기에 자세히 나옵니다</div>`;return;}
  renderCuDetail();
}
function renderCuDetail(){
  const u=byId("customer",cuSel);if(!u)return;const cs=ctsOf(u),tel=(u.tel||"").replace(/\D/g,"");
  $("#cuDetail").innerHTML=`
   ${BACK}<header><div><h3>${esc(u.name)} 님</h3><div class="meta">첫 문의 ${ymd(u.first)}${u.src?" · "+esc(u.src):""}</div></div><span class="sp"></span><div class="hbtns">${stChip(cuStatus(u))}<button class="btn sm" data-cu-edit>수정</button></div></header>
   <div class="body"><dl class="dl">
     <dt>연락처</dt><dd>${u.tel?`${esc(u.tel)} <a class="linkbtn" href="tel:${tel}">전화</a> <button class="linkbtn" data-sms-go>문자 보내기</button>`:`<span class="sub">아직 없음</span>`}</dd>
     <dt>주소</dt><dd>${esc(u.addr||(cs[0]&&cs[0].addr)||"아직 없음")}</dd>
     <dt>가족</dt><dd>${esc(u.fam||"-")}${u.pet?` · 반려동물 ${esc(u.pet)}`:""}</dd>
     <dt>담당</dt><dd>${esc(u.who||"-")}</dd></dl></div>
   <div class="sec sms" id="smsSec"><h4>고객 안내 문자</h4>
     <p class="hint">버튼을 누르면 <b>담당자 휴대폰 문자 앱</b>이 고객 번호와 문안이 채워진 채로 열립니다. 담당자가 확인하고 직접 보냅니다. 고객 답장이 담당자 번호로 오게 하기 위해서입니다.</p>
     <div class="files"><button class="btn primary" data-sms-send>문자 앱으로 보내기</button><button class="btn" data-sms-copy>문안 복사</button></div>
     <div class="tpl">${SMS.map((m,i)=>`<button data-sms="${i}" aria-pressed="${i===smsSel}">${m[0]}</button>`).join("")}</div>
     <div class="when"><label>미팅 시간<input id="smsMeet" type="datetime-local" value="${esc(u.meetAt||"")}"></label><label>상담 장소<input id="smsPlace" value="${esc(u.place||"")}" placeholder="주소·아파트 이름"></label></div>
     <pre id="smsPre">${esc(smsText(u))}</pre>
     <p class="to">받는 사람 ${esc(u.name)} 님 ${esc(u.tel||"(연락처 없음)")}${telOf(u.who)?"":" · 담당자 전화번호는 왼쪽 아래 '내 정보'에서 넣습니다"}</p></div>
   <div class="sec"><h4>취향</h4><div class="files">${(u.taste||[]).map((t,i)=>`<span class="chip">${esc(t)}<button class="x" data-tag-del="${i}" title="빼기">×</button></span>`).join("")}<input class="tagin" id="tagIn" placeholder="+ 태그" maxlength="20"></div>
     ${u.memo?`<div class="memo">${esc(u.memo).replace(/\n/g,"<br>")}</div>`:""}</div>
   <div class="sec"><h4>계약 <small>${cs.length}건</small></h4>
     ${cs.length?cs.map(c=>`<div class="cu-ct" data-ct="${c._id}"><div>${esc(c.site)}<small>${esc(c.id)} · ${esc(c.pkg)}</small></div><span class="num">${man(c.price)}</span><span class="chip ${c.stage===6?"":"line"}">${STAGES[c.stage]}</span></div>`).join("")
       :`<p style="margin:0;color:var(--ink-3);font-size:13px">아직 계약이 없습니다.</p>`}
     <div class="files" style="margin-top:8px"><button class="btn sm" data-cu-quote>+ 견적서</button><button class="btn sm" data-cu-ct>+ 계약 등록</button></div></div>
   <div class="sec"><h4>포트폴리오 사용 <small>${u.consent==="동의"?"사진 공개 동의 받음":u.consent==="미동의"?"외부 공개 안 함":"아직 묻지 않음"}</small></h4>
     <div class="seg" style="font-size:12px">${["동의","대기","미동의"].map(s=>`<button data-consent="${s}" aria-pressed="${u.consent===s}">${s==="대기"?"묻기 전":s}</button>`).join("")}</div></div>
   <div class="sec"><h4>상담·연락 기록</h4>
     <div class="addlog" style="margin:0 0 8px"><input id="logIn" placeholder="통화·문자·방문 내용 남기기"><button class="btn sm" id="logBtn">기록</button></div>
     <ul class="log">${(u.log||[]).map(l=>`<li><time>${md(l[0])}</time>${esc(l[1])} · ${esc(l[2])}</li>`).join("")}</ul></div>`;
}
function cuLog(u,text){u.log=u.log||[];u.log.unshift([today(),S.name,text]);u.last=today();}
function editCustomer(u){
  openForm({title:u?"고객 정보 수정":"고객 등록",init:u||{who:S.name,first:today(),consent:"대기"},fields:[
    {k:"name",l:"이름",req:1},{k:"tel",l:"연락처",t:"tel",ph:"010-0000-0000"},
    {k:"src",l:"유입 경로",t:"select",opts:["","인스타그램","블로그","오늘의집","회사 홈페이지","지인 소개","기존 고객","기타"]},
    {k:"who",l:"담당",t:"select",opts:whoOpts(u&&u.who)},
    {k:"first",l:"첫 문의일",t:"date"},{k:"fam",l:"가족",ph:"예: 부부 + 초등 자녀 1"},
    {k:"pet",l:"반려동물",ph:"예: 고양이 1"},{k:"addr",l:"주소",ph:"시·구·동, 아파트 이름"},
    {k:"memo",l:"메모",t:"textarea",ph:"취향·주의할 점·예산 등"}],
   onOk:async v=>{
     if(u){Object.assign(u,v);await save(u);}
     else{const x=await add("customer",Object.assign({taste:[],consent:"대기",last:v.first||today(),log:[[today(),S.name,"고객 등록"]],meetAt:"",place:""},v));cuSel=x._id;cuFilt="all";syncSeg("#cuSeg","all");$("#cuQ").value="";}
     renderAll();if(!u)openSheet("cuDetail");},
   onDel:u&&(async()=>{
     if(ctsOf(u).length||D.quote.some(q=>q.cuId===u._id)){toast("계약이나 견적서가 붙은 고객은 지울 수 없습니다.");return false;}
     if(!confirm(`${u.name} 님 고객 정보를 지웁니다. 되돌릴 수 없습니다.`))return false;
     if(await del("customer",u)){cuSel=null;renderAll();$("#cuDetail").classList.remove("open");}else return false;})});
}
$("#cuBody").addEventListener("click",e=>{const tr=e.target.closest("tr[data-cu]");if(!tr)return;cuSel=tr.dataset.cu;renderCustomers();openSheet("cuDetail");});
$("#cuQ").addEventListener("input",renderCustomers);
$("#cuSeg").addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;cuFilt=b.dataset.f;syncSeg("#cuSeg",cuFilt);renderCustomers();});
$("#cuDetail").addEventListener("input",e=>{const u=byId("customer",cuSel);if(!u)return;
  if(e.target.id==="smsMeet")u.meetAt=e.target.value;else if(e.target.id==="smsPlace")u.place=e.target.value;else return;
  $("#smsPre").textContent=smsText(u);save(u,true);});
$("#cuDetail").addEventListener("keydown",e=>{
  if(e.key!=="Enter"||e.isComposing)return;const u=byId("customer",cuSel);
  if(e.target.id==="tagIn"){const v=e.target.value.trim();if(!v)return;u.taste=u.taste||[];if(!u.taste.includes(v))u.taste.push(v);save(u);renderCuDetail();$("#tagIn").focus();}
  if(e.target.id==="logIn")$("#logBtn").click();});
$("#cuDetail").addEventListener("click",e=>{
  const u=byId("customer",cuSel);if(!u)return;
  if(e.target.closest("[data-cu-edit]")){editCustomer(u);return;}
  if(e.target.closest("[data-sms-go]")){$("#smsSec").scrollIntoView({behavior:"smooth",block:"start"});return;}
  const tp=e.target.closest("[data-sms]");if(tp){smsSel=+tp.dataset.sms;renderCuDetail();return;}
  if(e.target.closest("[data-sms-copy]")){navigator.clipboard&&navigator.clipboard.writeText(smsText(u)).catch(()=>{});toast("문안을 복사했습니다");return;}
  if(e.target.closest("[data-sms-send]")){const num=(u.tel||"").replace(/\D/g,"");if(!num){toast("고객 연락처가 없습니다. '수정'에서 넣어 주세요.");return;}
    const body=smsText(u);cuLog(u,`${SMS[smsSel][0]} 문자 보냄`);save(u);renderCustomers();
    toast(`문자 앱을 엽니다 · ${u.name} 님`);
    if(!window.NO_SMS)location.href=`sms:${num}?&body=${encodeURIComponent(body)}`;return;}
  const td=e.target.closest("[data-tag-del]");if(td){u.taste.splice(+td.dataset.tagDel,1);save(u);renderCuDetail();return;}
  if(e.target.closest("[data-cu-quote]")){newQuote(u);return;}
  if(e.target.closest("[data-cu-ct]")){editContract(null,u);return;}
  const ct=e.target.closest("[data-ct]");if(ct){openContract(ct.dataset.ct);return;}
  const cn=e.target.closest("[data-consent]");if(cn){u.consent=cn.dataset.consent;save(u);renderCuDetail();return;}
  if(e.target.id==="logBtn"){const v=$("#logIn").value.trim();if(!v)return;cuLog(u,v);save(u);renderCustomers();}
});
function openContract(id){sel=id;filt="all";$("#q").value="";$("#mine").checked=false;syncSeg("#segFilter","all");
  renderContracts();keepSheet="detail";openSheet("detail");location.hash="contracts";}
function openCustomer(id){cuSel=id;cuFilt="all";$("#cuQ").value="";syncSeg("#cuSeg","all");
  renderCustomers();keepSheet="cuDetail";openSheet("cuDetail");location.hash="customers";}

/* ───────── 계약 ───────── */
let filt="all",sel=null;
function rows(){
  const q=$("#q").value.trim(),mine=$("#mine").checked;
  return D.contract.filter(c=>{
    if(q&&!(c.name+c.site+(c.addr||"")+(c.who||"")+c.id).includes(q))return false;
    if(mine&&c.who!==S.name)return false;
    if(filt==="active")return c.stage>=2&&c.stage<6;
    if(filt==="money")return paidN(c)<c.of;
    if(filt==="done")return c.stage===6&&paidN(c)===c.of;
    return true;}).sort((a,b)=>(b.date||"").localeCompare(a.date||"")||b.id.localeCompare(a.id));
}
const margin=c=>{const k=costOf(c);return k==null||!c.price?null:Math.round((1-k/c.price)*100);};
function renderContracts(){
  const list=rows();
  if(list.length&&!list.some(c=>c._id===sel))sel=list[0]._id;
  $("#ctBody").innerHTML=list.map(c=>`<tr data-id="${c._id}" aria-selected="${c._id===sel}">
    <td class="id">${esc(c.id)}</td>
    <td><b>${esc(c.name)}</b><div class="addr">${esc(c.site)}</div></td>
    <td><span class="chip ${c.kind==="커튼·블라인드"?"gold":""}">${esc(c.kind)}</span></td>
    <td class="num">${won(c.price)}</td>
    <td class="num m-hide">${margin(c)==null?`<span class="sub">원가 전</span>`:margin(c)+"%"}</td>
    <td><div class="pay">${Array.from({length:c.of},(_,i)=>`<i class="${(c.pays||[])[i]?"on":""}"></i>`).join("")}</div></td>
    <td><span class="chip ${c.stage===6?"":"line"}">${STAGES[c.stage]}</span></td>
    <td>${esc(c.who)}</td></tr>`).join("")||EMPTY(D.contract.length?"조건에 맞는 계약이 없습니다":"아직 계약이 없습니다.<br>견적서에서 <b>계약으로 넘기기</b>를 누르거나 <b>+ 계약 등록</b>으로 넣습니다.",8);
  if(!list.length){$("#detail").innerHTML=`<div class="empty">계약을 고르면 여기에 자세히 나옵니다</div>`;return;}
  renderDetail();
}
function renderDetail(){
  const c=byId("contract",sel);if(!c)return;const names=payNames(c),k=costOf(c),ps=D.po.filter(p=>p.ct===c._id);
  $("#detail").innerHTML=`
   ${BACK}<header><div><h3>${esc(c.name)} 님</h3><div class="meta">${esc(c.id)} · ${esc(c.site)}</div><button class="linkbtn" data-cu-open="${c.cuId}">고객 정보 보기</button></div><span class="sp"></span><button class="btn sm" data-ct-edit>수정</button></header>
   <div class="body"><dl class="dl">
     <dt>주소</dt><dd>${esc(c.addr||"-")}</dd><dt>내용</dt><dd>${esc(c.kind)}${c.pkg?" · "+esc(c.pkg):""}</dd>
     <dt>계약일</dt><dd>${ymd(c.date)||"-"}</dd>
     <dt>계약가</dt><dd><b>${won(c.price)}원</b> <span class="sub">VAT 포함</span></dd>
     <dt>원가</dt><dd>${k==null?`<span class="sub">아직 없음 · 발주서나 '수정'의 원가 칸</span>`:`${won(k)}원 <span class="sub">${ps.length?`발주서 ${ps.length}건`:""}${ps.length&&c.costIn?" + ":""}${c.costIn?"직접 입력":""}</span>`}</dd>
     <dt>남는 돈</dt><dd>${k==null?"-":`<b>${won(c.price-k)}원</b> · ${margin(c)}%`}</dd><dt>담당</dt><dd>${esc(c.who||"-")}</dd>
     <dt>다음 할 일</dt><dd>${esc(c.next||"-")}${c.nextDate?` <span class="sub">${dtShort(c.nextDate)}</span>`:""}</dd></dl></div>
   <div class="sec"><h4>진행 단계 <small>${STAGES[c.stage]} · 막대를 눌러 바꿉니다</small></h4>
     <div class="steps pick">${STAGES.map((s,i)=>`<i class="${i<c.stage?"on":i===c.stage?"now":""}" data-stage-set="${i}" title="${s}"></i>`).join("")}</div>
     <div class="steplbl"><span>상담</span><span>계약</span><span>설치</span><span>정산</span></div></div>
   <div class="sec"><h4>결제 <small>${paidN(c)}/${c.of}회 받음 · ${won(gotAmt(c))}원</small></h4>
     ${names.map((n,i)=>{const p=(c.pays||[])[i];return `<div class="payrow"><span>${n}</span><span class="num">${won(payAmt(c,i))}원</span>
       <span class="chip ${p?"dark":""}">${p?`${md(p)} 입금`:"예정"}</span><button class="btn sm" data-pay="${i}">${p?"취소":"입금 기록"}</button></div>`}).join("")}</div>
   ${ps.length?`<div class="sec"><h4>발주서 <small>${ps.length}건 · ${won(ps.reduce((a,p)=>a+poSum(p),0))}원</small></h4>${ps.map(p=>`<div class="cu-ct" data-go="po:${p._id}"><div>${esc(p.vendor)}<small>${esc(p.id)}</small></div><span class="num">${man(poSum(p))}</span>${poChip(p.status)}</div>`).join("")}</div>`:""}
   <div class="sec"><h4>첨부 <small>계약서·실측서·평면도 등</small></h4><div class="files">${(c.files||[]).map((f,i)=>`<a class="chip line filechip" data-file="${i}">${esc(f.name)}<button class="x" data-file-del="${i}" title="지우기">×</button></a>`).join("")}
     <label class="btn sm upl">+ 파일<input type="file" multiple data-ct-file></label></div></div>
   <div class="sec"><h4>기록</h4>
     <div class="addlog" style="margin:0 0 8px"><input id="ctLogIn" placeholder="진행 내용 남기기"><button class="btn sm" id="ctLogBtn">기록</button></div>
     <ul class="log">${(c.log||[]).map(l=>`<li><time>${md(l[0])}</time>${esc(l[1])} · ${esc(l[2])}</li>`).join("")}</ul></div>`;
}
const ctLog=(c,t)=>{c.log=c.log||[];c.log.unshift([today(),S.name,t]);};
function setStage(c,i){if(c.stage===i)return;c.stage=i;ctLog(c,`단계 '${STAGES[i]}'(으)로`);save(c);renderAll();}
function editContract(c,u){
  const init=c?Object.assign({},c):{cuId:u?u._id:"",kind:"홈스타일링",of:3,who:(u&&u.who)||S.name,date:today(),stage:2,addr:u?u.addr:""};
  openForm({title:c?"계약 수정":"계약 등록",init,fields:[
    ...(c?[]:cuFields(init.cuId)),
    {k:"site",l:"현장 이름",req:1,ph:"예: 반포 래미안 34평"},{k:"addr",l:"주소"},
    {k:"kind",l:"구분",t:"select",opts:["홈스타일링","커튼·블라인드"]},{k:"pkg",l:"패키지·내용",ph:"예: 홈스타일링 풀 / 커튼 4창"},
    {k:"price",l:"계약가 (VAT 포함, 원)",t:"number",req:1},{k:"of",l:"결제 횟수",t:"select",opts:[[2,"2회"],[3,"3회 (계약금·중도금·잔금)"]]},
    {k:"date",l:"계약일",t:"date"},{k:"who",l:"담당",t:"select",opts:whoOpts(c&&c.who)},
    {k:"stage",l:"진행 단계",t:"select",opts:STAGES.map((s,i)=>[i,s])},{k:"costIn",l:"원가 직접 입력 (원)",t:"number",hint:"발주서로 잡히지 않는 원가. 발주서 합계에 더해집니다."},
    {k:"next",l:"다음 할 일",ph:"예: 소파 입고 확인"},{k:"nextDate",l:"다음 일정",t:"datetime",hint:"'오늘' 화면 일정과 보드 날짜에 나옵니다."}],
   onOk:async v=>{
     v.of=+v.of;v.stage=+v.stage;
     if(c){const was=c.stage;Object.assign(c,v);c.pays=(c.pays||[]).slice(0,c.of);if(was!==c.stage)ctLog(c,`단계 '${STAGES[c.stage]}'(으)로`);await save(c);}
     else{const cu=await resolveCu(v,v.who);if(!cu)return false;delete v.cuId;delete v.cuName;
       const x=await add("contract",Object.assign(v,{id:nextNo("contract",yymm()+(v.kind==="홈스타일링"?"s":"f")),cuId:cu._id,name:cu.name,pays:[],files:[],log:[[today(),S.name,"계약 등록"]]}));sel=x._id;}
     renderAll();if(!c)openContract(sel);},
   onDel:c&&(async()=>{
     if(D.po.some(p=>p.ct===c._id)){toast("발주서가 붙은 계약은 지울 수 없습니다. 발주서를 먼저 지워 주세요.");return false;}
     if(!confirm(`${c.name} 님 · ${c.site} 계약을 지웁니다. 되돌릴 수 없습니다.`))return false;
     const paths=(c.files||[]).map(f=>f.path);
     if(await del("contract",c)){api.removeFiles(paths);D.quote.filter(q=>q.ctId===c._id).forEach(q=>{q.status="보냄";delete q.ctId;save(q);});sel=null;renderAll();renderQuote();$("#detail").classList.remove("open");}else return false;})});
}
$("#ctBody").addEventListener("click",e=>{const tr=e.target.closest("tr[data-id]");if(!tr)return;sel=tr.dataset.id;renderContracts();openSheet("detail");});
$("#detail").addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.isComposing&&e.target.id==="ctLogIn")$("#ctLogBtn").click();});
$("#detail").addEventListener("change",async e=>{
  if(!e.target.matches("[data-ct-file]"))return;const c=byId("contract",sel),files=[...e.target.files];if(!files.length)return;
  toast("파일을 올리는 중…");
  for(const f of files){const r=await putFile("contract/"+c._id,f);if(r){c.files=c.files||[];c.files.push(r);}}
  await save(c);renderDetail();
});
$("#detail").addEventListener("click",async e=>{
  const c=byId("contract",sel);if(!c)return;
  const b=e.target.closest("[data-cu-open]");if(b){openCustomer(b.dataset.cuOpen);return;}
  if(e.target.closest("[data-ct-edit]")){editContract(c);return;}
  const st=e.target.closest("[data-stage-set]");if(st){setStage(c,+st.dataset.stageSet);return;}
  const p=e.target.closest("[data-pay]");if(p){const i=+p.dataset.pay;c.pays=c.pays||[];while(c.pays.length<c.of)c.pays.push(null);
    if(c.pays[i]){if(!confirm(`${payNames(c)[i]} 입금 기록을 취소합니다.`))return;c.pays[i]=null;ctLog(c,`${payNames(c)[i]} 입금 기록 취소`);}
    else{c.pays[i]=today();ctLog(c,`${payNames(c)[i]} ${won(payAmt(c,i))}원 입금 확인`);}
    save(c);renderAll();return;}
  const fd=e.target.closest("[data-file-del]");if(fd){e.preventDefault();e.stopPropagation();const f=c.files[+fd.dataset.fileDel];
    if(!confirm(`'${f.name}' 파일을 지웁니다.`))return;c.files.splice(+fd.dataset.fileDel,1);api.removeFiles([f.path]);save(c);renderDetail();return;}
  const fo=e.target.closest("[data-file]");if(fo){openFile(c.files[+fo.dataset.file].path);return;}
  if(e.target.id==="ctLogBtn"){const v=$("#ctLogIn").value.trim();if(!v)return;ctLog(c,v);save(c);renderDetail();}
});
$("#q").addEventListener("input",renderContracts);
$("#mine").addEventListener("change",renderContracts);
$("#segFilter").addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;filt=b.dataset.f;syncSeg("#segFilter",filt);renderContracts();});

/* ───────── 보드 ───────── */
let boardStage=0;
function renderBoard(){
  const C=D.contract;
  $("#stageBar").innerHTML=STAGES.map((s,i)=>`<button data-stage="${i}" aria-pressed="${i===boardStage}">${s}<b>${C.filter(c=>c.stage===i).length}</b></button>`).join("");
  $("#boardEl").innerHTML=STAGES.map((s,i)=>{const cs=C.filter(c=>c.stage===i);
    return `<div class="col ${i===boardStage?"on":""}" data-s="${i}"><h3>${s}<span>${cs.length}</span></h3>${cs.length?"":`<p class="empty-col">이 단계에 있는 현장이 없습니다</p>`}${cs.map(c=>{const n=c.stage<6?dday(c.nextDate):null;return `
      <div class="tk" draggable="true" data-id="${c._id}">
        <div class="row"><b>${esc(c.name)}</b>${n==null?"":`<span class="dd ${n<=1?"soon":""}">${n<0?"지남":n===0?"오늘":"D-"+n}</span>`}</div>
        <p>${esc(c.site)} · ${man(c.price)}</p>
        <div class="row"><small>${esc(c.next||"")}</small><small>${esc(c.who||"")}</small></div>
        ${i<6?`<button class="nextbtn" data-next="${c._id}">${STAGES[i+1]} 단계로 넘기기 →</button>`:""}
      </div>`}).join("")}</div>`}).join("");
}
$("#stageBar").addEventListener("click",e=>{const b=e.target.closest("[data-stage]");if(!b)return;boardStage=+b.dataset.stage;renderBoard();
  $(`#stageBar [data-stage="${boardStage}"]`).scrollIntoView({inline:"center",block:"nearest",behavior:"smooth"});});
$("#boardEl").addEventListener("click",e=>{const b=e.target.closest("[data-next]");
  if(b){const c=byId("contract",b.dataset.next);setStage(c,Math.min(6,c.stage+1));return;}
  const tk=e.target.closest(".tk");if(tk)openContract(tk.dataset.id);});
let drag=null;
$("#boardEl").addEventListener("dragstart",e=>{const t=e.target.closest&&e.target.closest(".tk");drag=t?t.dataset.id:null;});
$("#boardEl").addEventListener("dragover",e=>{if(e.target.closest(".col"))e.preventDefault();});
$("#boardEl").addEventListener("drop",e=>{const col=e.target.closest(".col");if(!col||!drag)return;e.preventDefault();
  const c=byId("contract",drag);drag=null;if(c)setStage(c,+col.dataset.s);});

/* ───────── 포트폴리오 ───────── */
const F={size:["전체","20평대 이하","30평대","40평대","50평 이상"],style:["전체","모던","내추럴","모던 클래식","미드센추리"],space:["전체","거실","다이닝","침실","서재","아이방","원룸"],open:["전체","공개","내부용","동의 대기"]};
const CHS=["인스타","블로그","오늘의집"];
const pick={size:"전체",style:"전체",space:"전체",open:"전체"};
function renderFilters(){
  $$("[data-g]").forEach(sp=>{const g=sp.dataset.g;
    sp.outerHTML=`<span data-g="${g}" style="display:contents">${F[g].map(v=>`<button class="fbtn" data-g="${g}" data-v="${v}" aria-pressed="${pick[g]===v}">${v}</button>`).join("")}</span>`;});
}
document.addEventListener("click",e=>{const b=e.target.closest(".fbtn");if(!b)return;pick[b.dataset.g]=b.dataset.v;
  $$(`.fbtn[data-g="${b.dataset.g}"]`).forEach(x=>x.setAttribute("aria-pressed",x===b));renderGallery();});
/* 사진 목록. 예전 자료는 after 한 장만 있다 */
const pfPhotos=p=>p.photos||[p.after].filter(Boolean);
function renderGallery(){
  const list=D.portfolio.filter(p=>(pick.size==="전체"||p.size===pick.size)&&(pick.style==="전체"||p.style===pick.style)&&(pick.space==="전체"||(p.space||[]).includes(pick.space))&&(pick.open==="전체"||p.open===pick.open));
  $("#gallery").innerHTML=list.map(p=>`<article class="pf" data-pf="${p._id}">
    <div class="ph">${(ps=>`${ps[0]?`<img data-p="${esc(ps[0])}" alt="">`:`<span class="none">사진 없음</span>`}${ps.length>1?`<span class="cnt">사진 ${ps.length}장</span>`:""}`)(pfPhotos(p))}
      ${p.open!=="공개"?`<span class="lock">${esc(p.open)}</span>`:""}</div>
    <div class="in"><b>${esc(p.site)}</b><p>${esc(p.size)} · ${esc(p.style)}</p>
      <div class="tags">${(p.space||[]).map(s=>`<span class="chip">${esc(s)}</span>`).join("")}</div>
      <div class="ch">${CHS.map(c=>`<span class="${(p.ch||[]).includes(c)?"on":""}">${c}</span>`).join("")}</div></div>
  </article>`).join("")||`<p class="empty" style="grid-column:1 / -1">${D.portfolio.length?"조건에 맞는 사례가 없습니다":"아직 등록한 사례가 없습니다. <b>+ 포트폴리오 등록</b>으로 넣어 주세요."}</p>`;
  hydrate($("#gallery"));
}
function editPF(p){
  openForm({title:p?"포트폴리오 수정":"포트폴리오 등록",init:p||{open:"동의 대기",size:"30평대",style:"모던"},fields:[
    {k:"site",l:"표기 이름",req:1,ph:"예: 서OO · 용인 수지 자이",hint:"고객 이름은 성만 남겨 적습니다."},
    {k:"size",l:"평형",t:"select",opts:F.size.slice(1)},{k:"style",l:"스타일",t:"select",opts:F.style.slice(1)},
    {k:"open",l:"공개",t:"select",opts:F.open.slice(1),hint:"고객 동의를 받은 뒤 '공개'로 바꿉니다."},
    {k:"space",l:"공간",t:"checks",opts:F.space.slice(1)},{k:"ch",l:"올린 곳",t:"checks",opts:CHS},
    {k:"pics",l:"사진",t:"images",def:p?pfPhotos(p):[],hint:"여러 장을 한 번에 고를 수 있습니다. 맨 앞 사진이 목록에 보입니다."}],
   onOk:async v=>{
     const pics=v.pics;delete v.pics;
     const x=p||await add("portfolio",Object.assign({photos:[]},v));if(p)Object.assign(p,v);
     const old=pfPhotos(x),list=pics.keep.slice();
     if(pics.add.length)toast(`사진 ${pics.add.length}장을 올리는 중…`);
     for(const f of pics.add){const r=await putFile("pf/"+x._id,f);if(r)list.push(r.path);}
     x.photos=list;delete x.after;
     await save(x);api.removeFiles(old.filter(q=>!list.includes(q)));renderAll();},
   onDel:p&&(async()=>{if(!confirm(`'${p.site}' 사례를 지웁니다. 사진도 함께 지워집니다.`))return false;
     const paths=[p.before,...pfPhotos(p)].filter(Boolean);if(await del("portfolio",p)){api.removeFiles(paths);renderAll();}else return false;})});
}
$("#gallery").addEventListener("click",e=>{const a=e.target.closest("[data-pf]");if(a)editPF(byId("portfolio",a.dataset.pf));});

/* ───────── 매출·계약가 숫자 ───────── */
function renderSales(){
  const C=D.contract,ym=today().slice(0,7),m=C.filter(c=>(c.date||"").startsWith(ym)),sum=m.reduce((a,c)=>a+c.price,0);
  const got=C.reduce((a,c)=>a+gotAmt(c),0),all=C.reduce((a,c)=>a+c.price,0);
  const wc=C.filter(c=>costOf(c)!=null),pr=wc.reduce((a,c)=>a+c.price,0),co=wc.reduce((a,c)=>a+costOf(c),0);
  $("#salesKpis").innerHTML=`
   <div class="kpi"><small>이번 달 계약가</small><strong>${man(sum)}</strong><span>${m.length}건 · 홈스타일링 ${m.filter(c=>c.kind==="홈스타일링").length} · 커튼·블라인드 ${m.filter(c=>c.kind!=="홈스타일링").length}</span></div>
   <div class="kpi"><small>받은 돈</small><strong>${man(got)}</strong><span>전체 계약가 ${man(all)} 중</span></div>
   <div class="kpi"><small>받을 돈</small><strong>${man(all-got)}</strong><span>${C.filter(c=>paidN(c)<c.of).length}건 남음</span></div>
   <div class="kpi dark"><small>원가 잡힌 현장 평균 마진</small><strong>${pr?Math.round((1-co/pr)*100)+"%":"-"}</strong><span>${wc.length}건 · 남는 돈 ${man(pr-co)}</span></div>`;
}

/* ───────── 견적서 ─────────
   계산은 '상담_패브릭 소비자가 계산기' 수식 그대로. 가공 단가는 고정값(소폭 폭당 8,000 · 대폭 yd당 6,000 · 웨이브 yd당 11,000).
   원단 단가는 직접 넣는다. */
const up=x=>Math.ceil(x-1e-9), r3=x=>Math.round(x/1000)*1000;
const RAILP={"양개":[189200,256300,333300,404800,471900,550000,619300],"편개":[169400,238700,317900,385000,456500,532400,601700,671000,749100,839300,940500]};
const TYPES={
 "소폭":{f:[["w","실측 가로(m)",2.1],["h","실측 천고(m)",2.5],["fold","주름 배수",2],["fw","원단 폭(m)",1.5],["u","원단 단가(yd)",0]],
   calc:l=>{const pok=up(l.w*l.fold/(l.fw||1.5)),yd=up(pok*(l.h+.3)/.9),fab=yd*l.u,shape=pok*8000,sew=pok*8000+50000;
     return {t:r3((fab+shape+sew)*1.22),shape,yd,d:`${pok}폭 · ${yd}yd · 원단 ${won(fab)} + 형상 ${won(shape)} + 가공 ${won(sew)}`};}},
 "대폭":{f:[["w","실측 가로(m)",5],["h","실측 천고(m)",2.4],["fold","주름 배수",2],["u","원단 단가(yd)",0]],
   calc:l=>{const yd=up((l.w*l.fold+.4)/.9),fab=yd*l.u,shape=yd*6000,sew=yd*6000+50000;
     return {t:r3((fab+shape+sew)*1.22),shape,yd,d:`${yd}yd · 원단 ${won(fab)} + 형상 ${won(shape)} + 가공 ${won(sew)}`};}},
 "웨이브":{f:[["rail","레일 길이(cm)",500],["u","원단 단가(yd)",0]],
   calc:l=>{const car=up(l.rail/2/8/2)*2,roll=car*2,yd=up((roll*16+50)/90),fab=yd*l.u,sew=yd*11000+300000;
     return {t:r3((fab+sew)*1.22),yd,d:`캐리어 ${car} · 로라 ${roll} · ${yd}yd · 원단 ${won(fab)} + 가공·레일 ${won(sew)}`};}},
 "블라인드":{f:[["w","가로(m)",1.6],["h","세로(m)",1.5],["u","㎡당 소비자가",40000],["opt","옵션 · 직접 입력",0],["motor","전동 · 직접 입력",0],["remote","리모컨 · 직접 입력",0]],
   calc:l=>{const a=l.w*l.h,make=Math.round(a*l.u),o=l.opt+l.motor+l.remote;
     return {t:r3((make+o+10000)*1.22),d:`${a.toFixed(2)}㎡ · 제작 ${won(make)}${o?` + 옵션·전동·리모컨 ${won(o)}`:""}`};}},
 "전동레일":{f:[["rail","레일 길이(m)",4.5],["open","여는 방식","양개",[["양개","양개"],["편개","편개"]]],["motor","모터",299200,[[299200,"Movelite 35 RTS"],[254100,"Movelite 35 WT · DCT"],[0,"모터 없음"]]],["remote","리모컨 · 직접 입력",0]],
   calc:l=>{const tb=RAILP[l.open]||RAILP["양개"],k=Math.min(Math.max(Math.floor(l.rail),1),tb.length),rp=tb[k-1];
     return {t:r3(rp+l.motor+l.remote),d:`${l.open} ${k}m대 레일 ${won(rp)} + 모터 ${won(l.motor)}${l.remote?` + 리모컨 ${won(l.remote)}`:""}${l.rail>=tb.length+1?" · 이 길이는 업체 문의":""}`};}},
};
const CURTAIN=["소폭","대폭","웨이브"];
const SPEC0={"소폭":"2배 나비주름 / 양개","대폭":"2배 나비주름 / 양개","웨이브":"웨이브 16cm 간격 / 양개","블라인드":"","전동레일":"모터·레일 포함"};
const TLABEL={"소폭":"커튼 소폭","대폭":"커튼 대폭","웨이브":"웨이브 커튼","블라인드":"블라인드","전동레일":"전동 커튼 레일"};
function newLine(type,room){const l={type,room:room||"",side:"겉지",spec:SPEC0[type],note:"",img:"",fabV:"",fabN:"",bv:""};TYPES[type].f.forEach(([k,,d])=>l[k]=d);return l;}
const insCost=i=>r3(i.region+11000*i.c+88000*i.ec+5500*i.b+55000*i.eb+24000*i.cargo);
function qTotal(q){const items=q.lines.reduce((a,l)=>a+TYPES[l.type].calc(l).t,0),ins=insCost(q.ins),sup=items+ins+(q.consult||0)+(q.etc||0),vat=Math.round(sup*.1);
  return {items,ins,sup,vat,all:sup+vat};}
const vendorsOf=cat=>D.vendor.filter(v=>v.cat===cat).map(v=>v.n);
let qSel=null,docMode="cust";
const curQ=()=>byId("quote",qSel);
const qChip=s=>`<span class="chip ${s==="계약됨"?"dark":s==="보냄"?"gold":"line"}">${s}</span>`;
function renderQuoteList(){
  const live=D.quote.filter(q=>q.status!=="계약됨").sort((a,b)=>b.id.localeCompare(a.id)),done=D.quote.filter(q=>q.status==="계약됨").sort((a,b)=>b.id.localeCompare(a.id));
  if(!curQ())qSel=live[0]?live[0]._id:done[0]?done[0]._id:null;
  $("#qSeg").innerHTML=live.map(q=>`<button data-q="${q._id}" aria-pressed="${q._id===qSel}">${esc(q.cu)} · ${esc(q.status)}</button>`).join("");
  $("#qSeg").hidden=!live.length;
  const o=$("#qOld");o.hidden=!done.length;
  o.innerHTML=`<option value="">계약된 견적 ${done.length}건</option>`+done.map(q=>`<option value="${q._id}" ${q._id===qSel?"selected":""}>${esc(q.cu)} · ${esc(q.site)} · ${md(q.date)}</option>`).join("");
}
function fieldHTML(l,i,[k,lab,,opts],dis){
  if(opts)return `<label>${lab}<select data-i="${i}" data-k="${k}" ${dis}>${opts.map(([v,t])=>`<option value="${esc(v)}" ${l[k]==v?"selected":""}>${esc(t)}</option>`).join("")}</select></label>`;
  return `<label>${lab}<input type="number" step="any" inputmode="decimal" data-i="${i}" data-k="${k}" value="${k==="u"&&!l[k]?"":esc(l[k])}" ${k==="u"?'placeholder="직접 입력"':""} ${dis}></label>`;
}
function renderQuote(){
  if(!S.ready)return;
  renderQuoteList();
  const q=curQ(),grid=$(".qgrid");
  grid.hidden=!q;
  let em=$("#qEmpty");if(!em){em=document.createElement("p");em.id="qEmpty";em.className="empty";grid.before(em);}
  em.hidden=!!q;em.innerHTML=`아직 견적서가 없습니다. <b>+ 새 견적</b>으로 시작합니다.`;
  if(!q)return;
  const lock=q.status==="계약됨",dis=lock?"disabled":"";
  $("#qHead").textContent=`${q.id} · ${q.cu} 님 · ${q.site}`;
  $(".qadd").hidden=lock;
  const cv=vendorsOf("커튼 원단"),bvs=vendorsOf("블라인드");
  $("#qLines").innerHTML=(lock?`<div class="body"><div class="memo" style="margin:0">계약으로 넘긴 견적입니다. 금액은 바뀌지 않게 잠겨 있습니다. 계약을 지우면 다시 고칠 수 있습니다.</div></div>`:"")+
   (q.lines.map((l,i)=>{const T=TYPES[l.type],cur=CURTAIN.includes(l.type);
    return `<div class="ql"><div class="qh"><span class="no">${i+1}</span>
      <select data-i="${i}" data-k="type" ${dis}>${Object.keys(TYPES).map(t=>`<option value="${t}" ${t===l.type?"selected":""}>${TLABEL[t]}</option>`).join("")}</select>
      <input class="room" data-i="${i}" data-k="room" value="${esc(l.room)}" placeholder="공간" ${dis}>
      ${cur?`<select data-i="${i}" data-k="side" ${dis}><option ${l.side==="겉지"?"selected":""}>겉지</option><option ${l.side==="속지"?"selected":""}>속지</option></select>
        <select class="fabv" data-i="${i}" data-k="fabV" ${dis}><option value="">원단 업체</option>${[...new Set([...cv,l.fabV].filter(Boolean))].map(n=>`<option ${l.fabV===n?"selected":""}>${esc(n)}</option>`).join("")}</select>
        <input class="fabn" data-i="${i}" data-k="fabN" value="${esc(l.fabN)}" placeholder="원단 이름 (내부용 · 발주서에 들어감)" list="fab_${i}" ${dis}><datalist id="fab_${i}">${fabOptions(l.fabV)}</datalist>`
        :l.type==="블라인드"?`<select class="fab" data-i="${i}" data-k="bv" ${dis}><option value="">블라인드 업체</option>${[...new Set([...bvs,l.bv].filter(Boolean))].map(b=>`<option ${l.bv===b?"selected":""}>${esc(b)}</option>`).join("")}</select>`
        :`<span class="sub" style="flex:1;font-size:12px;color:var(--ink-3)">솜피 Movelite · 길이를 넣으면 레일 값이 정해집니다</span>`}
      ${lock?"":`<button class="del" data-del="${i}">빼기</button>`}</div>
      <div class="qf">${T.f.map(f=>fieldHTML(l,i,f,dis)).join("")}</div>
      <div class="qx"><label>사양 · 고객 견적서에 나옴<input type="text" data-i="${i}" data-k="spec" value="${esc(l.spec)}" placeholder="예: 2배 나비주름, 리드밴드 / 양개" ${dis}></label>
        <label>비고<input type="text" data-i="${i}" data-k="note" value="${esc(l.note)}" placeholder="예: 거실 코너는 편개" ${dis}></label>
        <label class="photo"><input type="file" accept="image/*" data-photo="${i}">${l.img?`<img data-p="${esc(l.img)}" alt="">사진 바꾸기`:"+ 사진 첨부"}</label></div>
      <div class="qr"><span data-d="${i}"></span><b data-t="${i}"></b></div></div>`}).join("")||`<div class="body" style="color:var(--ink-3)">아래에서 품목을 추가하세요</div>`);
  const I=q.ins;
  $("#qInstall").innerHTML=`<div class="qi">
    <label>지역<select data-ins="region" ${dis}><option value="50000" ${I.region==50000?"selected":""}>서울</option><option value="60000" ${I.region==60000?"selected":""}>경기</option></select></label>
    <label>커튼 창<input type="number" data-ins="c" value="${esc(I.c)}" ${dis}></label>
    <label>전동커튼 창<input type="number" data-ins="ec" value="${esc(I.ec)}" ${dis}></label>
    <label>수동 블라인드<input type="number" data-ins="b" value="${esc(I.b)}" ${dis}></label>
    <label>전동 블라인드<input type="number" data-ins="eb" value="${esc(I.eb)}" ${dis}></label>
    <label>화물<input type="number" data-ins="cargo" value="${esc(I.cargo)}" ${dis}></label>
    <label>실측·상담비<input type="number" data-ins="consult" value="${esc(q.consult)}" ${dis}></label>
    <label>기타 금액 · 직접 입력<input type="number" data-ins="etc" value="${esc(q.etc||"")}" placeholder="0" ${dis}></label>
    <label style="grid-column:span 2">기타 내용<input type="text" data-ins="etcName" value="${esc(q.etcName)}" placeholder="예: 기존 커튼 철거" ${dis}></label></div>
    <div class="qr"><span>시공비 = 지역 + 창 수 × 단가 + 화물</span><b id="qInsT"></b></div>`;
  calcQuote();
}
function fabOptions(vn){const v=D.vendor.find(x=>x.n===vn);return v?v.items.slice(0,600).map(i=>`<option value="${esc(i[0])}">${esc(i[1]||"")}</option>`).join(""):"";}
const kindOf=l=>CURTAIN.includes(l.type)?`커튼 · ${l.side||"겉지"}`:l.type==="블라인드"?"블라인드":"전동 커튼 레일";
function calcQuote(){
  const q=curQ();if(!q)return;const I=q.ins;
  q.lines.forEach((l,i)=>{const r=TYPES[l.type].calc(l);const d=$(`[data-d="${i}"]`);if(d){d.textContent=r.d;$(`[data-t="${i}"]`).textContent=won(r.t)+"원";}});
  const t=qTotal(q);$("#qInsT")&&($("#qInsT").textContent=won(t.ins)+"원");
  const insSub=[I.c&&`수동 커튼 ${I.c}`,I.ec&&`전동 커튼 ${I.ec}`,I.b&&`수동 블라인드 ${I.b}`,I.eb&&`전동 블라인드 ${I.eb}`].filter(Boolean).join(", ");
  const foot=n=>`<tfoot><tr><td colspan="${n}">공급가액</td><td class="num">${won(t.sup)}</td></tr>
      <tr><td colspan="${n}">부가세</td><td class="num">${won(t.vat)}</td></tr>
      <tr class="tot"><td colspan="${n}">총 합계 (VAT 포함)</td><td class="num">${won(t.all)}원</td></tr>
      <tr><td colspan="${n}" class="sub">선수금 70% · 계약 당일</td><td class="num sub">${won(Math.round(t.all*.7))}</td></tr>
      <tr><td colspan="${n}" class="sub">잔금 30% · 시공 당일</td><td class="num sub">${won(t.all-Math.round(t.all*.7))}</td></tr></tfoot>`;
  const custTable=`<table class="et"><thead><tr><th>No.</th><th>공간</th><th>사진</th><th>품목</th><th class="num">금액</th></tr></thead><tbody>
      ${q.lines.map((l,i)=>{const r=TYPES[l.type].calc(l),sh=r.shape||0;
        return `<tr class="${sh?"haschild":""}"><td>${i+1}</td><td>${esc(l.room)||"-"}</td><td class="ph"><label class="tph" title="${l.img?"눌러서 사진 바꾸기":"눌러서 사진 올리기"}"><input type="file" accept="image/*" data-photo="${i}">${l.img?`<img class="thumb" data-p="${esc(l.img)}" alt="">`:`<span class="thumb none">+</span>`}</label></td>
          <td>${kindOf(l)}${l.spec?`<div class="sub">${esc(l.spec)}</div>`:""}${l.note?`<div class="sub">비고 · ${esc(l.note)}</div>`:""}</td><td class="num">${won(r.t-sh)}</td></tr>`
          +(sh?`<tr class="subrow"><td></td><td></td><td></td><td>형상가공</td><td class="num">${won(sh)}</td></tr>`:"")}).join("")}
      <tr><td></td><td colspan="3">시공비${insSub?`<div class="sub">${insSub}</div>`:""}</td><td class="num">${won(t.ins)}</td></tr>
      <tr><td></td><td colspan="3">실측 및 상담비</td><td class="num">${won(q.consult)}</td></tr>
      ${q.etc?`<tr><td></td><td colspan="3">${esc(q.etcName)||"기타"}</td><td class="num">${won(q.etc)}</td></tr>`:""}</tbody>${foot(4)}</table>`;
  let cost=0;
  const inTable=`<table class="et"><thead><tr><th>공간</th><th>원단 · 업체</th><th class="num">소요</th><th class="num">원단 원가</th><th class="num">고객가</th></tr></thead><tbody>
      ${q.lines.map(l=>{const r=TYPES[l.type].calc(l),cur=CURTAIN.includes(l.type),c=cur?r.yd*l.u:0;cost+=c;
        return `<tr><td>${esc(l.room)||"-"}<div class="sub">${cur?esc(l.side):""}</div></td><td>${cur?`${esc(l.fabN||"원단 미정")}<div class="sub">${esc(l.fabV||"업체 미정")} · ${l.type}</div>`:l.type==="블라인드"?`블라인드<div class="sub">${esc(l.bv||"업체 미정")} · ${esc(l.w)} × ${esc(l.h)}m</div>`:`전동 커튼 레일<div class="sub">SH테크원 (솜피) · ${esc(l.rail)}m ${esc(l.open)}</div>`}</td>
          <td class="num">${cur?r.yd+"yd":"-"}</td><td class="num">${cur?won(c):"-"}</td><td class="num">${won(r.t)}</td></tr>`}).join("")}</tbody>
      <tfoot><tr><td colspan="4">원단 원가 합계</td><td class="num">${won(cost)}</td></tr>
        <tr class="tot"><td colspan="4">고객 총 합계 (VAT 포함)</td><td class="num">${won(t.all)}원</td></tr></tfoot></table>
      <div class="terms">이 화면은 팀 안에서만 봅니다. 고객에게 보내는 PDF·카톡에는 <b>고객용 견적서</b>만 나갑니다.</div>`;
  const bank=setting("bank");
  $("#qDoc").innerHTML=`<div class="docseg"><div class="seg"><button data-doc="cust" aria-pressed="${docMode==="cust"}">고객용 견적서</button><button data-doc="in" aria-pressed="${docMode==="in"}">내부 확인용</button></div><span class="sp" style="flex:1"></span>${qChip(q.status)}</div>
   <div class="doc" id="qDocBody">
    <div class="dh"><div><img src="logo.png" alt="HOMELUDENS"></div><div><h3>견적서 · ESTIMATE</h3><small>${esc(q.id)} · ${ymd(q.date)}</small></div></div>
    <dl class="dl"><dt>고객</dt><dd>${esc(q.cu)} 님</dd><dt>현장</dt><dd>${esc(q.site)}</dd><dt>담당</dt><dd>${esc(proName(q.who))}${telOf(q.who)?` · ${esc(telOf(q.who))}`:""}</dd></dl>
    ${docMode==="cust"?custTable+`
    <div class="terms"><b>판매 약관</b><ol>
      <li>AS 기간은 1년이며, 이후에는 비용이 듭니다.</li><li>선수금이 들어오면 계약이 성립됩니다. 잔금은 시공 당일에 입금합니다.</li><li>납품일·수량·종류·색상이 바뀌면 일정과 금액을 다시 정합니다.</li>
      <li>대금이 모두 들어오기 전까지 물품 소유권은 회사에 있습니다.</li><li>수입품·설치 제품은 설치 후 교환·반품이 어렵습니다.</li><li>견적은 7일 동안 유효합니다.</li></ol>
      ${bank?`<div class="bank">입금 계좌 · ${esc(bank)}</div>`:`<div class="bank noprint">입금 계좌가 비어 있습니다. <button class="linkbtn" data-me>내 정보</button>에서 넣으면 여기에 나옵니다.</div>`}</div>`:inTable}</div>
    <footer><button class="btn sm" data-q-pdf>PDF 저장 · 인쇄</button><button class="btn sm" data-q-copy>카톡 문구 복사</button><span class="sp" style="flex:1"></span>
      ${q.status==="계약됨"?`<button class="btn sm" data-q-ct>계약 보기</button>`:`${q.status==="작성 중"?`<button class="btn sm" data-q-sent>보냈어요</button>`:`<button class="btn sm" data-q-unsent>작성 중으로</button>`}<button class="btn sm primary" data-contract>계약으로 넘기기</button>`}</footer>`;
  hydrate($("#v-quote"));
}
function quoteText(q){const t=qTotal(q),bank=setting("bank");
  return `[홈루덴스 견적 안내]\n${q.cu} 님, ${q.site} 견적입니다.\n\n`+q.lines.map((l,i)=>`${i+1}. ${l.room||"-"} · ${kindOf(l)}${l.spec?` (${l.spec})`:""} — ${won(TYPES[l.type].calc(l).t)}원`).join("\n")
    +`\n시공비 — ${won(t.ins)}원\n실측 및 상담비 — ${won(q.consult)}원${q.etc?`\n${q.etcName||"기타"} — ${won(q.etc)}원`:""}\n\n공급가액 ${won(t.sup)}원\n부가세 ${won(t.vat)}원\n총 합계 ${won(t.all)}원 (VAT 포함)\n\n선수금 70% ${won(Math.round(t.all*.7))}원 · 계약 당일\n잔금 30% ${won(t.all-Math.round(t.all*.7))}원 · 시공 당일${bank?`\n입금 계좌 · ${bank}`:""}\n\n견적은 7일 동안 유효합니다.\n담당 ${proName(q.who)}${telOf(q.who)?" "+telOf(q.who):""}`;}
function printNode(el,title,cls){const a=$("#printArea");a.className=cls||"";a.innerHTML="";const c=el.cloneNode(true);c.removeAttribute("id");
  c.querySelectorAll("input,button,.noprint").forEach(x=>x.remove());a.appendChild(c);const t=document.title;document.title=title;
  const imgs=[...a.querySelectorAll("img")].filter(i=>!i.complete);
  Promise.all(imgs.map(i=>new Promise(r=>{i.onload=i.onerror=r;}))).then(()=>{window.print();document.title=t;});}
function newQuote(u){
  openForm({title:"새 견적",ok:"만들기",init:{cuId:u?u._id:"",who:(u&&u.who)||S.name},fields:[
    ...cuFields(u&&u._id),{k:"cuTel",l:"새 고객 연락처",t:"tel",ph:"목록에 없을 때만"},{k:"who",l:"담당",t:"select",opts:whoOpts()},
    {k:"site",l:"현장 이름",req:1,full:1,ph:"예: 판교 봇들마을 32평"}],
   onOk:async v=>{const cu=await resolveCu(v,v.who);if(!cu)return false;
     const x=await add("quote",{id:nextNo("quote","Q-"+yymm()+"-"),cuId:cu._id,cu:cu.name,site:v.site,date:today(),status:"작성 중",who:v.who,
       lines:[newLine("소폭","거실")],ins:{region:50000,c:1,ec:0,b:0,eb:0,cargo:1},consult:200000,etc:0,etcName:""});
     qSel=x._id;renderAll();renderQuote();location.hash="quote";}});
}
function editQuoteInfo(){const q=curQ();if(!q)return;
  openForm({title:"견적 정보",init:q,fields:[{k:"site",l:"현장 이름",req:1,full:1},{k:"date",l:"견적일",t:"date"},{k:"who",l:"담당",t:"select",opts:whoOpts(q.who)}],
   onOk:async v=>{Object.assign(q,v);await save(q);renderAll();renderQuote();},
   onDel:q.status==="계약됨"?null:(async()=>{if(!confirm(`${q.cu} 님 견적서 ${q.id} 를 지웁니다. 되돌릴 수 없습니다.`))return false;
     const paths=q.lines.map(l=>l.img).filter(Boolean);if(await del("quote",q)){api.removeFiles(paths);qSel=null;renderAll();renderQuote();}else return false;})});
}
/* 계약으로 넘기기: 계약 1건 + 업체별 발주서 초안 */
async function contractQuote(q){
  const t=qTotal(q);
  if(!confirm(`${q.cu} 님 견적 ${won(t.all)}원(VAT 포함)을 계약으로 넘깁니다.\n계약 1건과 업체별 발주서 초안이 만들어지고, 이 견적은 잠깁니다.`))return;
  flush();await q._q;
  const cu=byId("customer",q.cuId);
  const c=await add("contract",{id:nextNo("contract",yymm()+"f"),cuId:q.cuId,name:q.cu,site:`${q.site} · 커튼·블라인드`,addr:cu&&cu.addr||"",kind:"커튼·블라인드",pkg:`${q.lines.length}개 품목`,
    price:t.all,of:2,stage:2,who:q.who,date:today(),next:"선수금 확인 → 발주서 보내기",nextDate:"",pays:[],files:[],qId:q._id,log:[[today(),S.name,`견적 ${q.id} 에서 계약으로`]]});
  const groups={};
  q.lines.forEach(l=>{const r=TYPES[l.type].calc(l),cur=CURTAIN.includes(l.type);
    const vn=cur?(l.fabV||"업체 미정"):l.type==="블라인드"?(l.bv||"업체 미정"):"SH테크원 (솜피)";
    const it=cur?{n:l.fabN||"원단 미정",code:"",loc:`${l.room||"-"} ${l.side}`,note:`${TLABEL[l.type]}${l.spec?" · "+l.spec:""}${l.note?" · "+l.note:""}`,qty:r.yd,unit:"yd",price:l.u||0}
      :l.type==="블라인드"?{n:"블라인드",code:"",loc:l.room||"-",note:`${l.w} × ${l.h}m${l.spec?" · "+l.spec:""}${l.note?" · "+l.note:""}`,qty:1,unit:"창",price:0}
      :{n:`전동 커튼 레일 ${l.open}`,code:"",loc:l.room||"-",note:`${l.rail}m${l.motor?" · 모터 포함":""}${l.note?" · "+l.note:""}`,qty:1,unit:"세트",price:0};
    if(cur){const v=D.vendor.find(x=>x.n===l.fabV),hit=v&&v.items.find(i=>i[0]===l.fabN);if(hit)it.code=hit[1]||"";}
    (groups[vn]=groups[vn]||[]).push(it);});
  for(const vn of Object.keys(groups))
    await add("po",{id:nextNo("po","PO-"+yymm()+"-"),vendor:vn,site:`${q.site} ${q.cu}`,cuName:q.cu,ct:c._id,date:today(),due:"",status:"작성 중",who:q.who,items:groups[vn],ship:"",note:"",log:[[today(),S.name,`견적 ${q.id} 에서 초안 작성`]]});
  q.status="계약됨";q.ctId=c._id;await save(q);
  renderAll();renderQuote();toast(`계약 ${c.id} 과 발주서 초안 ${Object.keys(groups).length}건을 만들었습니다`);
}
$("#qSeg").addEventListener("click",e=>{const b=e.target.closest("[data-q]");if(!b)return;qSel=b.dataset.q;renderQuote();});
$("#qOld").addEventListener("change",e=>{if(e.target.value){qSel=e.target.value;renderQuote();}});
$("#qEdit").addEventListener("click",editQuoteInfo);
$("#qNew").addEventListener("click",()=>newQuote());
$("#qLines").addEventListener("input",e=>{const el=e.target,i=el.dataset.i,k=el.dataset.k,q=curQ();if(i===undefined||!k||!q||q.status==="계약됨")return;const l=q.lines[i];
  if(k==="type"){q.lines[i]=Object.assign(newLine(el.value,l.room),{img:l.img,note:l.note});save(q,true);renderQuote();return;}
  if(k==="fabV"){l.fabV=el.value;$("#fab_"+i).innerHTML=fabOptions(l.fabV);save(q,true);calcQuote();return;}
  if(["room","spec","note","side","bv","fabN"].includes(k)){l[k]=el.value;save(q,true);calcQuote();return;}
  l[k]=el.tagName==="SELECT"&&isNaN(+el.value)?el.value:(parseFloat(el.value)||0);save(q,true);calcQuote();});
$("#v-quote").addEventListener("change",async e=>{const i=e.target.dataset&&e.target.dataset.photo;if(i===undefined||!e.target.files||!e.target.files[0])return;
  const q=curQ();if(!q)return;toast("사진을 올리는 중…");const r=await putFile("quote/"+q._id,e.target.files[0]);if(!r)return;
  const l=q.lines[i];if(l.img)api.removeFiles([l.img]);l.img=r.path;await save(q);renderQuote();});
$("#qLines").addEventListener("click",e=>{const d=e.target.closest("[data-del]");if(!d)return;const q=curQ(),l=q.lines[+d.dataset.del];
  if(l.img)api.removeFiles([l.img]);q.lines.splice(+d.dataset.del,1);save(q);renderQuote();});
$(".qadd").addEventListener("click",e=>{const b=e.target.closest("[data-add]");if(!b)return;const q=curQ();if(!q)return;q.lines.push(newLine(b.dataset.add,""));save(q);renderQuote();});
$("#qInstall").addEventListener("input",e=>{const k=e.target.dataset.ins,q=curQ();if(!k||!q||q.status==="계약됨")return;
  if(k==="etcName")q.etcName=e.target.value;else{const v=parseFloat(e.target.value)||0;if(k==="consult"||k==="etc")q[k]=v;else q.ins[k]=v;}
  save(q,true);calcQuote();});
$("#qDoc").addEventListener("click",e=>{const q=curQ();if(!q)return;
  const dm=e.target.closest("[data-doc]");if(dm){docMode=dm.dataset.doc;calcQuote();return;}
  if(e.target.closest("[data-me]")){openMe();return;}
  if(e.target.closest("[data-q-pdf]")){if(docMode!=="cust"){docMode="cust";calcQuote();}setTimeout(()=>printNode($("#qDocBody"),`홈루덴스 견적서_${q.cu}_${q.id}`,"est"),50);return;}
  if(e.target.closest("[data-q-copy]")){navigator.clipboard&&navigator.clipboard.writeText(quoteText(q)).catch(()=>{});toast("견적 문구를 복사했습니다");return;}
  if(e.target.closest("[data-q-sent]")){q.status="보냄";q.sentAt=today();save(q);const u=byId("customer",q.cuId);if(u){cuLog(u,`견적서 ${q.id} 보냄`);save(u);}renderAll();renderQuote();return;}
  if(e.target.closest("[data-q-unsent]")){q.status="작성 중";delete q.sentAt;save(q);renderAll();renderQuote();return;}
  if(e.target.closest("[data-q-ct]")){if(byId("contract",q.ctId))openContract(q.ctId);else toast("연결된 계약을 찾지 못했습니다.");return;}
  if(e.target.closest("[data-contract]")){if(!q.lines.length){toast("품목이 없습니다.");return;}contractQuote(q);}});

/* ───────── 발주서 ───────── */
let poFilt="all",poSel=null;
const poChip=s=>`<span class="chip ${s==="입고"?"":s==="발주함"?"gold":"line"}">${s==="작성 중"?"보내기 전":s==="발주함"?"입고 기다림":"입고 완료"}</span>`;
const poKind=v=>v.cat==="블라인드"?"블라인드 발주서":v.cat==="레일·전동"?"부자재 발주서":"원단 발주서";
function renderOrders(){
  const list=D.po.filter(p=>poFilt==="all"||p.status===poFilt).sort((a,b)=>b.id.localeCompare(a.id));
  if(list.length&&!list.some(p=>p._id===poSel))poSel=list[0]._id;
  $("#poBody").innerHTML=list.map(p=>`<tr data-po="${p._id}" aria-selected="${p._id===poSel}">
    <td class="id">${esc(p.id)}</td><td><b>${esc(p.vendor)}</b></td><td>${esc(p.site)}<div class="sub">${p.items.length}개 품목</div></td>
    <td class="num">${won(poSum(p))}</td><td class="m-hide"><span class="sub">${md(p.due)||"-"}</span></td><td>${poChip(p.status)}</td></tr>`).join("")||EMPTY(D.po.length?"해당하는 발주서가 없습니다":"아직 발주서가 없습니다.<br>견적을 계약으로 넘기면 초안이 만들어지고, <b>+ 발주서 작성</b>으로 직접 만들 수도 있습니다.",6);
  const p=byId("po",poSel);if(!p||!list.length){$("#poDetail").innerHTML=`<div class="empty">발주서를 고르면 여기에 자세히 나옵니다</div>`;return;}
  const v=D.vendor.find(x=>x.n===p.vendor)||{},ct=byId("contract",p.ct),draft=p.status==="작성 중";
  $("#poDetail").innerHTML=`${BACK}<header><div><h3>${esc(p.vendor)}</h3><div class="meta">${esc(p.id)} · ${esc(p.site)}${ct?` · 계약 ${esc(ct.id)}`:""}</div></div><span class="sp"></span><div class="hbtns">${poChip(p.status)}<button class="btn sm" data-po-edit>수정</button></div></header>
   <div class="body">${v.order?`<div class="memo" style="margin:0 0 12px">${esc(v.order)}</div>`:""}
    <div class="podoc" id="poDocBody"><h5>홈루덴스 ${poKind(v)}</h5>
     <dl class="dl" style="grid-template-columns:76px 1fr;font-size:12px;margin-bottom:10px"><dt>주문일</dt><dd>${ymd(p.date)}</dd><dt>수신처</dt><dd>${esc(p.vendor)}</dd><dt>담당</dt><dd>${esc(proName(p.who))}${telOf(p.who)?` · ${esc(telOf(p.who))}`:""}</dd><dt>현장명</dt><dd>${esc(p.cuName||p.site)} 님</dd><dt>도착 희망일</dt><dd>${ymd(p.due)||"-"}</dd><dt>화물 / 택배</dt><dd>${esc(p.ship||"-")}</dd></dl>
     <div class="memo" style="margin:0 0 10px;font-size:12px;text-align:center">★ 박스 겉면과 제품마다 현장명 + 현장 위치를 꼭 표기해 주세요 ★</div>
     <table class="et"><thead><tr><th>No.</th><th>현장 위치</th><th>품명</th><th class="num">${v.cat==="커튼 원단"?"소요량":"수량"}</th><th>특이사항</th></tr></thead><tbody>
      ${p.items.map((i,n)=>`<tr class="${draft?"pick":""}" data-po-item="${n}" title="${draft?"눌러서 고치기":""}"><td>${n+1}</td><td>${esc(i.loc)}</td><td>${esc(i.n)}${i.code?`<div class="sub">${esc(i.code)}</div>`:""}</td><td class="num">${esc(i.qty)}${esc(i.unit)}</td><td>${esc(i.note)}</td></tr>`).join("")||`<tr><td colspan="5" class="sub" style="padding:14px 4px">품목이 없습니다</td></tr>`}</tbody></table>
     ${p.note?`<p style="font-size:12px;color:var(--ink-2);margin:10px 0 0">${esc(p.note)}</p>`:""}</div>
    ${draft?`<div class="files" style="margin-top:10px"><button class="btn sm" data-po-add>+ 품목</button></div>`:""}
    <p style="font-size:12px;color:var(--ink-3);margin:10px 0 0">공급가 합계 ${won(poSum(p))}원${p.items.some(i=>!i.price)?" · 단가가 빈 품목이 있습니다":""} · 업체에 보내는 발주서에는 나오지 않고, 매출·계약가의 원가로 들어갑니다.</p></div>
   <div class="sec"><h4>보내기</h4><div class="files"><button class="btn sm" data-po-pdf>PDF 저장 · 인쇄</button><button class="btn sm" data-po-copy>카톡 문구 복사</button>
     ${draft?`<button class="btn sm primary" data-po-next>보냈어요</button>`:p.status==="발주함"?`<button class="btn sm primary" data-po-next>입고 확인</button><button class="btn sm" data-po-prev>보내기 전으로</button>`:`<button class="btn sm" data-po-prev>입고 기다림으로</button>`}</div></div>
   <div class="sec"><h4>기록</h4><ul class="log">${(p.log||[]).map(l=>`<li><time>${md(l[0])}</time>${esc(l[1])} · ${esc(l[2])}</li>`).join("")}</ul></div>`;
}
const poLog=(p,t)=>{p.log=p.log||[];p.log.unshift([today(),S.name,t]);};
function poText(p){return `[홈루덴스 발주]\n수신 ${p.vendor}\n현장명 ${p.cuName||p.site} 님\n도착 희망일 ${ymd(p.due)||"-"}\n화물/택배 ${p.ship||"-"}\n\n`+p.items.map((i,n)=>`${n+1}. ${i.n}${i.code?` (${i.code})`:""} · ${i.qty}${i.unit} · ${i.loc}${i.note?" · "+i.note:""}`).join("\n")
  +`\n\n★ 박스 겉면과 제품마다 현장명 + 현장 위치를 꼭 표기해 주세요 ★${p.note?"\n"+p.note:""}\n담당 ${proName(p.who)}${telOf(p.who)?" "+telOf(p.who):""}`;}
function editPO(p){
  const cts=D.contract.slice().sort((a,b)=>b.id.localeCompare(a.id)).map(c=>[c._id,`${c.id} · ${c.name} · ${c.site}`]);
  openForm({title:p?"발주서 수정":"발주서 작성",init:p||{date:today(),who:S.name},fields:[
    {k:"vendor",l:"업체",t:"select",opts:[...new Set([...D.vendor.map(v=>v.n),p&&p.vendor,"업체 미정"].filter(Boolean))],req:1},
    {k:"ct",l:"계약",t:"select",opts:[["","계약 연결 안 함"],...cts],hint:"연결하면 공급가 합계가 그 계약의 원가로 잡힙니다."},
    {k:"site",l:"현장 표기",ph:"계약을 고르면 비워 둬도 됩니다"},{k:"cuName",l:"현장명(고객 이름)",ph:"발주서에 '○○○ 님'으로 나감"},
    {k:"date",l:"주문일",t:"date"},{k:"due",l:"도착 희망일",t:"date"},
    {k:"ship",l:"화물 / 택배",ph:"예: 본사 봉제실 / 현장 직배송"},{k:"who",l:"담당",t:"select",opts:whoOpts(p&&p.who)},
    {k:"note",l:"메모 (발주서 아래에 나감)",t:"textarea"}],
   onOk:async v=>{const c=byId("contract",v.ct);
     if(!v.site){if(!c){toast("현장 표기를 넣거나 계약을 골라 주세요.");return false;}v.site=`${c.site.split(" · ")[0]} ${c.name}`;}
     if(!v.cuName&&c)v.cuName=c.name;
     if(p){Object.assign(p,v);await save(p);}
     else{const x=await add("po",Object.assign(v,{id:nextNo("po","PO-"+yymm()+"-"),status:"작성 중",items:[],log:[[today(),S.name,"발주서 작성"]]}));poSel=x._id;poFilt="all";syncSeg("#poSeg","all");}
     renderAll();if(!p)openSheet("poDetail");},
   onDel:p&&(async()=>{if(!confirm(`${p.vendor} 발주서 ${p.id} 를 지웁니다. 되돌릴 수 없습니다.`))return false;
     if(await del("po",p)){poSel=null;renderAll();$("#poDetail").classList.remove("open");}else return false;})});
}
function editPOItem(p,n){const it=n==null?{qty:1,unit:(D.vendor.find(x=>x.n===p.vendor)||{}).cat==="커튼 원단"?"yd":"개"}:p.items[n];
  openForm({title:n==null?"품목 추가":"품목 수정",init:it,fields:[
    {k:"n",l:"품명",req:1},{k:"code",l:"품번·색상"},{k:"loc",l:"현장 위치",ph:"예: 거실 겉지"},{k:"note",l:"특이사항",ph:"예: 소폭 나비주름"},
    {k:"qty",l:"수량·소요량",t:"number",req:1},{k:"unit",l:"단위",ph:"yd / 창 / 세트"},{k:"price",l:"공급 단가 (원)",t:"number",hint:"발주서에는 안 나가고 원가 계산에만 씁니다."}],
   onOk:async v=>{v.price=v.price||0;if(n==null)p.items.push(v);else p.items[n]=v;await save(p);renderAll();},
   onDel:n==null?null:(async()=>{p.items.splice(n,1);await save(p);renderAll();}),delLabel:"품목 빼기"});
}
$("#poSeg").addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;poFilt=b.dataset.f;syncSeg("#poSeg",poFilt);renderOrders();});
$("#poBody").addEventListener("click",e=>{const tr=e.target.closest("tr[data-po]");if(!tr)return;poSel=tr.dataset.po;renderOrders();openSheet("poDetail");});
$("#poDetail").addEventListener("click",e=>{const p=byId("po",poSel);if(!p)return;
  if(e.target.closest("[data-po-edit]")){editPO(p);return;}
  if(e.target.closest("[data-po-add]")){editPOItem(p,null);return;}
  const it=e.target.closest("[data-po-item]");if(it&&p.status==="작성 중"){editPOItem(p,+it.dataset.poItem);return;}
  if(e.target.closest("[data-po-pdf]")){printNode($("#poDocBody"),`홈루덴스 발주서_${p.vendor}_${p.id}`);return;}
  if(e.target.closest("[data-po-copy]")){navigator.clipboard&&navigator.clipboard.writeText(poText(p)).catch(()=>{});toast("발주 문구를 복사했습니다");return;}
  if(e.target.closest("[data-po-next]")){if(p.status==="작성 중"&&!p.items.length){toast("품목이 없습니다.");return;}
    p.status=p.status==="작성 중"?"발주함":"입고";poLog(p,p.status==="발주함"?"업체에 보냄":"입고 확인");save(p);renderAll();openSheet("poDetail");return;}
  if(e.target.closest("[data-po-prev]")){p.status=p.status==="입고"?"발주함":"작성 중";poLog(p,`상태를 '${p.status==="발주함"?"입고 기다림":"보내기 전"}'(으)로 되돌림`);save(p);renderAll();openSheet("poDetail");}
});

/* ───────── AS·접수 ───────── */
let asFilt="all",asSel=null;
const AS_ST=["접수","방문 예정","견적 보냄","종결"];
function renderAS(){
  const AS=D.as,open=AS.filter(a=>a.status!=="종결"),ym=today().slice(0,7);
  $("#asKpis").innerHTML=`<div class="kpi"><small>새로 들어옴</small><strong>${AS.filter(a=>a.status==="접수").length}건</strong><span>담당·일정 정하기 전</span></div>
   <div class="kpi"><small>처리 중</small><strong>${open.length}건</strong><span>방문 예정 ${AS.filter(a=>a.status==="방문 예정").length}</span></div>
   <div class="kpi"><small>무상 / 유상</small><strong>${open.filter(a=>asFree(a)).length} / ${open.filter(a=>asFree(a)===false).length}</strong><span>설치 1년 기준</span></div>
   <div class="kpi dark"><small>이번 달 끝낸 건</small><strong>${AS.filter(a=>a.status==="종결"&&(a.closedAt||"").startsWith(ym)).length}건</strong><span>종결로 바꾼 날 기준</span></div>`;
  const list=AS.filter(a=>asFilt==="all"||(asFilt==="open"?a.status!=="종결":a.status===asFilt)).sort((a,b)=>(b.date||"").localeCompare(a.date||"")||b.id.localeCompare(a.id));
  if(list.length&&!list.some(a=>a._id===asSel))asSel=list[0]._id;
  $("#asBody").innerHTML=list.map(a=>`<tr data-as="${a._id}" aria-selected="${a._id===asSel}">
    <td class="id">${md(a.date)}</td><td><b>${esc(a.cu)}</b> <span class="sub">${esc(a.site)}</span><div class="sub" style="white-space:normal">${esc(a.what)}</div></td>
    <td class="m-hide"><span class="sub">${esc(a.src)}</span></td><td>${freeChip(a)}</td>
    <td><span class="chip ${a.status==="종결"?"":"line"}">${esc(a.status)}</span></td><td class="m-hide">${esc(a.who)}</td></tr>`).join("")||EMPTY(AS.length?"해당하는 건이 없습니다":"아직 접수된 AS가 없습니다.<br>전화·카톡으로 받으면 <b>+ AS 접수</b>로 넣습니다.",6);
  const a=byId("as",asSel);if(!a||!list.length){$("#asDetail").innerHTML=`<div class="empty">건을 고르면 여기에 자세히 나옵니다</div>`;return;}
  const f=asFree(a);
  $("#asDetail").innerHTML=`${BACK}<header><div><h3>${esc(a.cu)} 님</h3><div class="meta">${esc(a.id)} · ${esc(a.site)} · ${esc(a.src)}</div></div><span class="sp"></span><div class="hbtns">${freeChip(a)}<button class="btn sm" data-as-edit>수정</button></div></header>
   <div class="body"><dl class="dl"><dt>내용</dt><dd>${esc(a.what)}</dd><dt>제품</dt><dd>${esc(a.item||"-")}</dd><dt>설치일</dt><dd>${a.installed?`${ymd(a.installed)} ${f?"(1년 안)":"(1년 지남)"}`:`<span class="sub">모름 · '수정'에서 넣으면 무상/유상이 정해집니다</span>`}</dd>
     <dt>연락처</dt><dd>${a.tel?`${esc(a.tel)} <a class="linkbtn" href="tel:${a.tel.replace(/\D/g,"")}">전화</a>`:"-"}</dd>
     <dt>담당</dt><dd>${esc(a.who||"-")}</dd></dl></div>
   <div class="sec"><h4>상태</h4><div class="seg" style="font-size:12px">${AS_ST.map(s=>`<button data-as-st="${s}" aria-pressed="${a.status===s}">${s}</button>`).join("")}</div>
     <div class="frow2" style="margin-top:10px"><label>방문 일시 <input type="datetime-local" id="asVisit" value="${esc(a.visit||"")}"></label></div></div>
   <div class="sec"><h4>사진</h4>${(a.photos||[]).length?`<div class="thumbs">${a.photos.map((p,i)=>`<a data-as-photo="${i}" title="크게 보기"><img data-p="${esc(p.path)}" alt=""></a>`).join("")}</div>`:""}
     <div class="files"><label class="btn sm upl">+ 사진<input type="file" accept="image/*" multiple data-as-file></label></div></div>
   <div class="sec"><h4>처리 기록</h4>
     <div class="addlog" style="margin:0 0 8px"><input id="asIn" placeholder="통화·방문·처리 내용 남기기"><button class="btn sm" id="asBtn">기록</button></div>
     <ul class="log">${(a.log||[]).map(l=>`<li><time>${md(l[0])}</time>${esc(l[1])} · ${esc(l[2])}</li>`).join("")}</ul></div>`;
  hydrate($("#asDetail"));
}
const asLog=(a,t)=>{a.log=a.log||[];a.log.unshift([today(),S.name,t]);};
function editAS(a){
  const init=a?Object.assign({},a):{date:today(),src:"전화",who:S.name,cuId:""};
  openForm({title:a?"AS 수정":"AS 접수",init,fields:[
    ...(a?[{k:"cu",l:"고객 이름",req:1}]:cuFields("")),{k:"tel",l:"연락처",t:"tel",hint:a?"":"고객을 고르면 비워 둬도 됩니다."},
    {k:"site",l:"현장",ph:"예: 용인 수지 자이"},{k:"src",l:"접수 경로",t:"select",opts:["전화","카톡","문자","방문","기타"]},
    {k:"what",l:"내용",t:"textarea",req:1,ph:"예: 거실 전동커튼이 닫힐 때 소리가 남"},
    {k:"item",l:"제품",ph:"예: 솜피 전동 커튼 레일"},{k:"installed",l:"설치일",t:"date",hint:"1년 안이면 무상으로 표시합니다."},
    {k:"date",l:"접수일",t:"date"},{k:"who",l:"담당",t:"select",opts:whoOpts(a&&a.who)}],
   onOk:async v=>{
     if(a){Object.assign(a,v);await save(a);}
     else{let cu=null;if(v.cuId)cu=byId("customer",v.cuId);else if(!v.cuName){toast("고객을 고르거나 이름을 넣어 주세요.");return false;}
       const cs=cu?ctsOf(cu):[];
       const x=await add("as",{id:nextNo("as","AS-"+yymm()+"-"),cuId:cu?cu._id:"",cu:cu?cu.name:v.cuName,tel:v.tel||(cu&&cu.tel)||"",site:v.site||(cs[0]?cs[0].site.split(" · ")[0]:""),src:v.src,what:v.what,item:v.item,installed:v.installed,date:v.date||today(),who:v.who,status:"접수",visit:"",photos:[],log:[[today(),S.name,`${v.src} 접수`]]});
       asSel=x._id;asFilt="all";syncSeg("#asSeg","all");}
     renderAll();if(!a)openSheet("asDetail");},
   onDel:a&&(async()=>{if(!confirm(`${a.cu} 님 AS 건 ${a.id} 를 지웁니다. 되돌릴 수 없습니다.`))return false;
     const paths=(a.photos||[]).map(p=>p.path);if(await del("as",a)){api.removeFiles(paths);asSel=null;renderAll();$("#asDetail").classList.remove("open");}else return false;})});
}
$("#asSeg").addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;asFilt=b.dataset.f;syncSeg("#asSeg",asFilt);renderAS();});
$("#asBody").addEventListener("click",e=>{const tr=e.target.closest("tr[data-as]");if(!tr)return;asSel=tr.dataset.as;renderAS();openSheet("asDetail");});
$("#asDetail").addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.isComposing&&e.target.id==="asIn")$("#asBtn").click();});
$("#asDetail").addEventListener("change",async e=>{const a=byId("as",asSel);if(!a)return;
  if(e.target.id==="asVisit"){a.visit=e.target.value;if(a.visit&&a.status==="접수")a.status="방문 예정";asLog(a,a.visit?`방문 ${dtShort(a.visit)} 로 잡음`:"방문 일시 지움");save(a);renderAll();openSheet("asDetail");return;}
  if(e.target.matches("[data-as-file]")){const files=[...e.target.files];if(!files.length)return;toast("사진을 올리는 중…");
    for(const f of files){const r=await putFile("as/"+a._id,f);if(r){a.photos=a.photos||[];a.photos.push(r);}}
    await save(a);renderAS();openSheet("asDetail");}});
$("#asDetail").addEventListener("click",e=>{const a=byId("as",asSel);if(!a)return;
  if(e.target.closest("[data-as-edit]")){editAS(a);return;}
  const ph=e.target.closest("[data-as-photo]");if(ph){openFile(a.photos[+ph.dataset.asPhoto].path);return;}
  const st=e.target.closest("[data-as-st]");
  if(st){if(a.status===st.dataset.asSt)return;a.status=st.dataset.asSt;if(a.status==="종결")a.closedAt=today();else delete a.closedAt;asLog(a,`상태를 '${a.status}'(으)로 바꿈`);save(a);renderAll();openSheet("asDetail");return;}
  if(e.target.id==="asBtn"){const v=$("#asIn").value.trim();if(!v)return;asLog(a,v);save(a);renderAS();openSheet("asDetail");}});

/* ───────── 업체 정리 ───────── */
const VCATS=["전체","커튼 원단","블라인드","레일·전동"];
let vCat="전체",vSel=null;
function renderVendors(){
  const V=D.vendor;
  $("#vSeg").innerHTML=VCATS.map(c=>`<button data-vc="${c}" aria-pressed="${c===vCat}">${c}</button>`).join("");
  const q=$("#vQ").value.trim().toLowerCase();
  const list=V.filter(v=>(vCat==="전체"||v.cat===vCat)&&(!q||(v.n+(v.book||"")+v.items.map(i=>i[0]+i[1]).join(" ")).toLowerCase().includes(q)));
  if(list.length&&!list.some(v=>v._id===vSel))vSel=list[0]._id;
  $("#vBody").innerHTML=list.map(v=>`<tr data-vn="${v._id}" aria-selected="${v._id===vSel}"><td><b>${esc(v.n)}</b>${v.book?`<div class="sub" style="white-space:normal">${esc(v.book)}</div>`:""}</td>
    <td><span class="chip">${esc(v.cat)}</span></td><td class="m-hide"><span class="sub" style="white-space:normal">${esc(v.rule)}</span></td>
    <td class="num">${v.items.length}개</td></tr>`).join("")||EMPTY(V.length?"찾는 업체가 없습니다":"아직 업체가 없습니다. 단가표를 넣기 전이거나 <b>+ 업체 등록</b>으로 넣습니다.",4);
  const v=byId("vendor",vSel);if(!v||!list.length){$("#vDetail").innerHTML=`<div class="empty">업체를 고르면 여기에 자세히 나옵니다</div>`;return;}
  const idx=v.items.map((it,n)=>[it,n]);
  const its=q&&!(v.n+(v.book||"")).toLowerCase().includes(q)?idx.filter(([i])=>(i[0]+i[1]+(i[4]||"")).toLowerCase().includes(q)):idx;
  const pos=D.po.filter(p=>p.vendor===v.n);
  $("#vDetail").innerHTML=`${BACK}<header><div><h3>${esc(v.n)}</h3><div class="meta">${esc(v.cat)}</div></div><span class="sp"></span><button class="btn sm" data-v-edit>수정</button></header>
   <div class="body"><dl class="dl"><dt>단가 기준</dt><dd>${esc(v.rule||"-")}</dd>${v.order?`<dt>주문</dt><dd>${esc(v.order)}</dd>`:""}${v.book?`<dt>샘플북</dt><dd>${esc(v.book)}</dd>`:""}${v.memo?`<dt>메모</dt><dd>${esc(v.memo)}</dd>`:""}<dt>연락처</dt><dd>${v.contact?esc(v.contact):`<span class="sub">'수정'에서 담당자·전화·카톡을 넣습니다</span>`}</dd></dl></div>
   <div class="sec"><h4>단가 <small>${its.length===v.items.length?`${v.items.length}개 · 위 검색칸으로 품목 찾기`:`${v.items.length}개 중 '${esc(q)}' ${its.length}개`}</small><span class="sp" style="flex:1"></span><button class="btn sm" data-v-add>+ 품목</button></h4>
    ${its.length?`<table class="et"><thead><tr><th>품목 <span class="sub">눌러서 고치기</span></th><th class="num">공급가</th><th class="num">소비자가</th></tr></thead><tbody>
     ${its.map(([i,n])=>`<tr class="pick" data-v-item="${n}"><td>${esc(i[0])}<div class="sub">${esc([i[1],i[4]].filter(Boolean).join(" · "))}</div></td><td class="num">${i[2]==null?"-":won(i[2])}</td><td class="num">${i[3]?won(i[3]):"-"}</td></tr>`).join("")}</tbody></table>`
     :`<p style="margin:0;font-size:13px;color:var(--ink-3)">찾는 품목이 없습니다</p>`}</div>
   <div class="sec"><h4>이 업체 발주</h4>${pos.map(p=>`<div class="cu-ct" data-go="po:${p._id}"><div>${esc(p.site)}<small>${esc(p.id)} · ${md(p.date)}</small></div><span class="num">${man(poSum(p))}</span>${poChip(p.status)}</div>`).join("")||`<p style="margin:0;font-size:13px;color:var(--ink-3)">아직 발주가 없습니다</p>`}</div>`;
}
function editVendor(v){
  openForm({title:v?"업체 수정":"업체 등록",init:v||{cat:"커튼 원단"},fields:[
    {k:"n",l:"업체 이름",req:1},{k:"cat",l:"분류",t:"select",opts:VCATS.slice(1)},
    {k:"rule",l:"단가 기준 · 소비자가 정하는 법",full:1,ph:"예: 공급가 × 약 2"},{k:"order",l:"주문 방법 · 마감",full:1,ph:"예: 오더 마감 매주 화요일"},
    {k:"book",l:"샘플북",full:1},{k:"contact",l:"연락처",full:1,ph:"담당자 · 전화 · 카톡"},{k:"memo",l:"메모",t:"textarea"}],
   onOk:async v2=>{
     if(D.vendor.some(x=>x!==v&&x.n===v2.n)){toast("같은 이름의 업체가 이미 있습니다.");return false;}
     if(v){const was=v.n;Object.assign(v,v2);await save(v);
       if(was!==v.n){D.po.filter(p=>p.vendor===was).forEach(p=>{p.vendor=v.n;save(p);});}}
     else{const x=await add("vendor",Object.assign(v2,{items:[]}));vSel=x._id;vCat="전체";$("#vQ").value="";}
     renderAll();renderQuote();},
   onDel:v&&(async()=>{if(!confirm(`'${v.n}' 업체와 단가 ${v.items.length}개를 지웁니다. 되돌릴 수 없습니다.`))return false;
     if(await del("vendor",v)){vSel=null;renderAll();renderQuote();$("#vDetail").classList.remove("open");}else return false;})});
}
function editVItem(v,n){const it=n==null?[]:v.items[n];
  openForm({title:n==null?"품목 추가":"품목 수정",init:{name:it[0],code:it[1],sup:it[2],con:it[3],memo:it[4]},fields:[
    {k:"name",l:"품목 이름",req:1},{k:"code",l:"품번 · 폭 · 단위"},{k:"sup",l:"공급가 (원)",t:"number"},{k:"con",l:"소비자가 (원)",t:"number"},{k:"memo",l:"메모",full:1}],
   onOk:async x=>{const row=[x.name,x.code,x.sup,x.con,x.memo];if(n==null)v.items.unshift(row);else v.items[n]=row;await save(v);renderVendors();},
   onDel:n==null?null:(async()=>{if(!confirm(`'${it[0]}' 품목을 지웁니다.`))return false;v.items.splice(n,1);await save(v);renderVendors();}),delLabel:"품목 지우기"});
}
$("#vSeg").addEventListener("click",e=>{const b=e.target.closest("[data-vc]");if(!b)return;vCat=b.dataset.vc;renderVendors();});
$("#vQ").addEventListener("input",renderVendors);
$("#vBody").addEventListener("click",e=>{const tr=e.target.closest("tr[data-vn]");if(!tr)return;vSel=tr.dataset.vn;renderVendors();openSheet("vDetail");});
$("#vDetail").addEventListener("click",e=>{const v=byId("vendor",vSel);if(!v)return;
  if(e.target.closest("[data-v-edit]")){editVendor(v);return;}
  if(e.target.closest("[data-v-add]")){editVItem(v,null);return;}
  const it=e.target.closest("[data-v-item]");if(it)editVItem(v,+it.dataset.vItem);});
$("#moreSheet").addEventListener("click",e=>{if(e.target===e.currentTarget)history.back();});

/* ───────── 내 정보 · 사용 권한 ───────── */
function openMe(){
  const m=D.member.find(x=>x.email===S.email),bankRow=D.setting.find(x=>x.key==="bank"),dept=S.emp.some(e=>e.email===S.email&&isTeamEmp(e));
  openForm({title:"내 정보",init:{name:S.name,email:S.email,tel:m?m.tel:"",show:m&&m.show!=null?(m.show?"y":"n"):(dept?"y":"n"),bank:bankRow?bankRow.value:""},fields:[
    {k:"name",l:"이름",ro:S.hasEmp,hint:S.hasEmp?"업무지원포털 직원 명단의 이름입니다.":"담당·기록에 이 이름으로 남습니다."},{k:"email",l:"로그인 이메일",ro:1},
    {k:"tel",l:"내 전화번호",t:"tel",ph:"010-0000-0000",hint:"고객 안내 문자·견적서·발주서의 담당 연락처로 나갑니다."},
    {k:"show",l:"담당자 목록에 표시",t:"select",opts:[["y","표시"],["n","표시 안 함"]],hint:"고객·계약의 담당 고르기에 내 이름이 나옵니다."},
    {sect:"팀 공통 설정"},
    {k:"bank",l:"견적서 입금 계좌",full:1,ph:"예: ○○은행 000-000000-00-000 (주)홈루덴스",hint:"고객용 견적서 약관 아래와 카톡 문구에 나갑니다. 누가 고쳐도 팀 전체에 적용됩니다."}],
   extra:[{label:"로그아웃",fn:async()=>{if(timers.size||busy){flush();toast("저장이 끝난 뒤 다시 눌러 주세요.");return;}closeModal();await api.signOut();}},
     ...(S.admin?[{label:"사용 권한",fn:openAccess}]:[])],
   onOk:async v=>{
     const data={email:S.email,name:v.name||S.name,tel:v.tel,show:v.show==="y"};
     if(m){Object.assign(m,data);await save(m);}else await add("member",data);
     S.name=data.name;
     if(v.bank!==(bankRow?bankRow.value:"")){if(bankRow){bankRow.value=v.bank;await save(bankRow);}else await add("setting",{key:"bank",value:v.bank});}
     paintMe();renderAll();renderQuote();toast("저장했습니다");}});
}
async function openAccess(){
  const m=$("#modal");let list=[];
  try{list=await api.allowed();}catch(e){console.error(e);toast("명단을 불러오지 못했습니다.");return;}
  const auto=S.emp.filter(e=>(e.dept||"").includes("스타일링"));
  const nameOf=em=>{const e=S.emp.find(x=>x.email===em);return e?`${e.name} · ${e.dept||""}`:"직원 명단에 없음 · 들어올 수 없음";};
  m.innerHTML=`<div class="mform"><h3>사용 권한</h3><div class="flds">
    <div class="sect" style="border:0;margin:0;padding:0">부서가 스타일링팀이라 자동으로 들어오는 사람 (${auto.length}명)</div>
    <ul class="mlist">${auto.map(e=>`<li><span>${esc(e.name)} · ${esc(e.email)}</span></li>`).join("")||`<li><span>없음 — 업무지원포털 직원 시트의 부서에 '스타일링'이 들어간 재직자가 없습니다. 아래에 직접 추가해 주세요.</span></li>`}</ul>
    <div class="sect">따로 추가한 사람 (${list.length}명) · 재직 중인 직원만 들어올 수 있습니다</div>
    <ul class="mlist">${list.map(x=>`<li><span>${esc(x.email)} · ${esc(nameOf(x.email))}</span><button class="btn sm danger" data-rm="${esc(x.email)}">빼기</button></li>`).join("")||`<li><span>없음</span></li>`}</ul>
    <label class="fld full">추가할 사람의 이메일 (업무지원포털과 같은 주소)<input type="text" id="accIn" inputmode="email" placeholder="name@homeludens.co.kr"></label></div>
    <footer><span class="sp"></span><button class="btn" data-cancel>닫기</button><button class="btn primary" data-add>추가</button></footer></div>`;
  m.hidden=false;
  m.querySelector(".mform").addEventListener("click",async e=>{
    if(e.target.closest("[data-cancel]")){closeModal();return;}
    const rm=e.target.closest("[data-rm]");
    try{
      if(rm){if(!confirm(`${rm.dataset.rm} 을(를) 뺍니다.`))return;await api.disallow(rm.dataset.rm);S.extra=S.extra.filter(x=>x!==rm.dataset.rm);wantRender=true;openAccess();return;}
      if(e.target.closest("[data-add]")){const em=$("#accIn").value.trim().toLowerCase();if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)){toast("이메일 주소를 확인해 주세요.");return;}
        if(list.some(x=>x.email===em)){toast("이미 추가한 사람입니다.");return;}await api.allow(em);S.extra.push(em);wantRender=true;openAccess();}
    }catch(err){console.error(err);toast("바꾸지 못했습니다. 관리자만 바꿀 수 있습니다.");}
  });
}
function paintMe(){$("#meName").textContent=S.name||S.email;$("#meSub").textContent=`${S.admin?"관리자 · ":""}내 정보 · 로그아웃`;}
$("#meBox").addEventListener("click",openMe);
$("#meBox").addEventListener("keydown",e=>{if(e.key==="Enter")openMe();});
$("#meMore").addEventListener("click",e=>{e.preventDefault();$("#moreSheet").hidden=true;history.replaceState(null,"","#"+view);openMe();});

/* ───────── 전체 다시 그리기 ───────── */
function renderAll(){
  if(!S.ready)return;
  const C=D.contract,Q=D.quote,PO=D.po,AS=D.as;
  $("#n-contracts").textContent=C.length;
  $("#n-board").textContent=C.filter(c=>c.stage<6).length;
  $("#n-pf").textContent=D.portfolio.length;
  $("#n-cu").textContent=D.customer.length;
  $("#t-cu").textContent=D.customer.filter(u=>["상담 중","재문의"].includes(cuStatus(u))).length||"";
  $("#t-q").textContent=Q.filter(q=>q.status!=="계약됨").length||"";
  $("#t-more").textContent=PO.filter(p=>p.status==="작성 중").length+AS.filter(a=>a.status==="접수").length||"";
  $("#n-q").textContent=Q.filter(q=>q.status!=="계약됨").length;$("#n-po").textContent=PO.filter(p=>p.status!=="입고").length;
  $("#n-as").textContent=AS.filter(a=>a.status!=="종결").length;$("#n-v").textContent=D.vendor.length;
  renderToday();renderCustomers();renderContracts();renderBoard();renderSales();renderOrders();renderAS();renderVendors();renderGallery();
}

/* ───────── 로그인 · 시작 ───────── */
function gate(html){$("#gate").hidden=false;$("#appEl").hidden=true;$(".tabbar").hidden=true;$("#moreSheet").hidden=true;$("#gateBody").innerHTML=html;}
function showLogin(){
  gate(`<p class="gmsg">스타일링팀 업무 화면입니다. 업무지원포털과 같은 이메일로 로그인합니다.</p>
    <form id="lf" novalidate><label>이메일<input type="text" id="loginEmail" inputmode="email" autocomplete="email" placeholder="name@homeludens.co.kr"></label>
      <button type="submit" class="btn primary" id="loginSend">로그인 코드 받기</button></form>
    <form id="cf" novalidate hidden><p class="gmsg" id="codeMsg"></p><label>메일로 받은 6자리 코드<input type="text" id="loginCode" inputmode="numeric" autocomplete="one-time-code" maxlength="10"></label>
      <button type="submit" class="btn primary" id="codeOk">확인</button><button type="button" class="linkbtn" id="codeBack">이메일 다시 입력</button></form>`);
  const lf=$("#lf"),cf=$("#cf");let email="";
  lf.addEventListener("submit",async e=>{e.preventDefault();
    email=$("#loginEmail").value.trim().toLowerCase();
    if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){toast("이메일 주소를 확인해 주세요.");return;}
    const b=$("#loginSend");b.disabled=true;b.textContent="보내는 중…";
    const {error}=await sb.auth.signInWithOtp({email,options:{shouldCreateUser:true}});
    b.disabled=false;b.textContent="로그인 코드 받기";
    if(error){toast(error.status===429?"잠시 후 다시 시도해 주세요. 코드는 1분에 한 번 보낼 수 있습니다.":"코드를 보내지 못했습니다. 이메일 주소를 확인해 주세요.");return;}
    lf.hidden=true;cf.hidden=false;
    $("#codeMsg").textContent=`${email}로 6자리 코드를 보냈습니다. 메일에 적힌 코드를 입력하세요. (몇 분 안에 안 오면 스팸함도 확인해 주세요)`;
    $("#loginCode").focus();});
  $("#codeBack").addEventListener("click",()=>{cf.hidden=true;lf.hidden=false;});
  cf.addEventListener("submit",async e=>{e.preventDefault();
    const token=$("#loginCode").value.replace(/\D/g,""),b=$("#codeOk");b.disabled=true;
    const {error}=await sb.auth.verifyOtp({email,token,type:"email"});b.disabled=false;
    if(error)toast("코드가 맞지 않거나 만료되었습니다. 새 코드를 받아 주세요.");});
}
const outBtn=`<button class="btn" id="outBtn">다른 계정으로 로그인</button>`;
document.addEventListener("click",async e=>{if(e.target.id==="outBtn"){await api.signOut();}if(e.target.id==="retryBtn")location.reload();});
async function onSession(session){
  if(!session){S.ready=false;S.email="";showLogin();return;}
  const email=(session.user.email||"").toLowerCase();
  if(S.ready&&S.email===email)return;
  S.email=email;
  gate(`<p class="gmsg">불러오는 중…</p>`);
  let a;try{a=await api.access();}catch(e){a={error:e};}
  if(a.error){console.error(a.error);gate(`<p class="gmsg"><b>아직 준비 중입니다.</b><br>저장소 설정이 끝나면 열립니다. 계속 이 화면이면 운영본부에 알려 주세요.</p><button class="btn primary" id="retryBtn">다시 시도</button>${outBtn}`);return;}
  if(!a.ok){gate(`<p class="gmsg"><b>${esc(email)}</b><br>이 계정은 스타일링팀 명단에 없습니다. 스타일링팀이 아닌데 봐야 한다면 운영본부에 요청해 주세요.</p>${outBtn}`);return;}
  S.admin=a.admin;
  try{await boot();}catch(e){console.error(e);gate(`<p class="gmsg"><b>자료를 불러오지 못했습니다.</b><br>연결을 확인하고 다시 시도해 주세요.</p><button class="btn primary" id="retryBtn">다시 시도</button>`);}
}
async function boot(){
  const [emp,rows,extra]=await Promise.all([api.employees(),api.loadAll(),api.allowed().catch(()=>[])]);
  S.extra=extra.map(x=>x.email);
  KINDS.forEach(k=>D[k]=[]);
  rows.forEach(r=>{if(D[r.kind])D[r.kind].push(Object.assign({},r.data,{_id:r.id,_at:r.updated_at}));});
  S.emp=emp;
  const me=emp.find(e=>e.email===S.email),mm=D.member.find(m=>m.email===S.email);
  S.hasEmp=!!me;S.name=me?me.name:mm&&mm.name?mm.name:S.email.split("@")[0];
  S.ready=true;
  $("#gate").hidden=true;$("#appEl").hidden=false;$(".tabbar").hidden=false;
  paintMe();renderFilters();renderAll();renderQuote();route();
  api.listen();
  if(!mm&&me&&isTeamEmp(me))setTimeout(()=>toast("왼쪽 아래 '내 정보'에서 전화번호를 넣어 주세요. 고객 안내 문자에 들어갑니다."),800);
}

/* 미리보기용 예시 (실명·실제 고객 없음) */
function demoRows(){
  const t=new Date(),dd=n=>iso(new Date(t.getFullYear(),t.getMonth(),t.getDate()+n)),R=[];let n=0;
  const put=(kind,data)=>{const id="d"+(++n);R.push({id,kind,data,updated_at:"x"});return id;};
  const cu=(name,tel,src,who,extra)=>put("customer",Object.assign({name,tel,src,who,first:dd(-40),last:dd(-2),fam:"부부",pet:"",addr:"서울 서초구 반포동",taste:["모던","웜톤"],memo:"",consent:"대기",log:[[dd(-2),who,"전화 상담"]],meetAt:"",place:""},extra));
  const a=cu("김서윤","010-0000-1245","인스타그램","A 프로",{meetAt:dd(0)+"T14:00",place:"서울 서초구 반포동 래미안",memo:"거실 TV 벽은 비워 두길 원함."}),
        b=cu("정하늘","010-0000-2529","오늘의집","B 프로",{meetAt:dd(1)+"T11:00",pet:"고양이 1"}),c=cu("박도윤","010-0000-2129","회사 홈페이지","A 프로",{consent:"동의"}),d=cu("임나래","010-0000-6620","블로그","B 프로",{});
  const c1=put("contract",{id:"2612s01",cuId:a,name:"김서윤",site:"반포 래미안 34평",addr:"서울 서초구 반포동",kind:"홈스타일링",pkg:"홈스타일링 풀",price:38500000,of:3,stage:4,who:"A 프로",date:dd(-20),next:"가구 설치",nextDate:dd(0)+"T10:00",pays:[dd(-20),dd(-8),null],files:[],costIn:23800000,log:[[dd(-20),"A 프로","계약 등록"]]});
  const c2=put("contract",{id:"2612f01",cuId:a,name:"김서윤",site:"반포 래미안 34평 · 커튼·블라인드",addr:"서울 서초구 반포동",kind:"커튼·블라인드",pkg:"4개 품목",price:5480000,of:2,stage:3,who:"A 프로",date:dd(-6),next:"원단 입고 확인",nextDate:dd(3),pays:[dd(-6),null],files:[],log:[]});
  put("contract",{id:"2611s02",cuId:c,name:"박도윤",site:"목동 하이페리온 45평",addr:"서울 양천구 목동",kind:"홈스타일링",pkg:"홈스타일링 풀",price:52000000,of:3,stage:6,who:"A 프로",date:dd(-50),next:"잔금 확인",nextDate:"",pays:[dd(-50),dd(-30),null],files:[],costIn:32000000,log:[]});
  put("contract",{id:"2612s02",cuId:b,name:"정하늘",site:"판교 봇들마을 32평",addr:"경기 성남시 분당구",kind:"홈스타일링",pkg:"거실·다이닝",price:16800000,of:2,stage:1,who:"B 프로",date:dd(-3),next:"1차 제안",nextDate:dd(1)+"T14:00",pays:[],files:[],log:[]});
  const L=(type,room,o)=>Object.assign(newLine(type,room),o);
  put("quote",{id:"Q-2612-02",cuId:b,cu:"정하늘",site:"판교 봇들마을 32평",date:dd(-1),status:"작성 중",who:"B 프로",lines:[L("소폭","거실",{w:3.4,h:2.3,u:53900,fabV:"까사인터네셔널",fabN:"KNOCKOUT",spec:"2배 나비주름, 생활암막 / 양개"}),L("소폭","거실",{w:3.4,h:2.3,side:"속지",u:23000,spec:"2배 나비주름, 리드밴드 / 양개",note:"거실 코너는 편개"}),L("블라인드","안방",{w:1.8,h:1.4,u:50000,opt:20000,bv:"덱스터"})],ins:{region:50000,c:2,ec:0,b:1,eb:0,cargo:1},consult:200000,etc:0,etcName:""});
  put("quote",{id:"Q-2612-01",cuId:d,cu:"임나래",site:"입주 예정 33평",date:dd(-5),sentAt:dd(-5),status:"보냄",who:"B 프로",lines:[L("대폭","거실",{w:4.2,h:2.3,u:24000}),L("전동레일","거실",{rail:4.2,remote:76120})],ins:{region:60000,c:1,ec:1,b:0,eb:0,cargo:1},consult:200000,etc:0,etcName:""});
  put("po",{id:"PO-2612-02",vendor:"까사인터네셔널",site:"반포 래미안 34평 김서윤",cuName:"김서윤",ct:c2,date:dd(-1),due:dd(6),status:"작성 중",who:"A 프로",items:[{n:"KNOCKOUT",code:"KNC204908",loc:"거실 겉지",note:"소폭 나비주름",qty:15,unit:"yd",price:53900},{n:"SEMI SHEER",code:"SEM212307",loc:"거실 속지",note:"소폭 나비주름",qty:15,unit:"yd",price:23000}],ship:"본사 봉제실",note:"오더베이스 · 화요일 마감 전에 보내기",log:[]});
  put("po",{id:"PO-2612-01",vendor:"윈텍",site:"반포 래미안 34평 김서윤",cuName:"김서윤",ct:c2,date:dd(-4),due:dd(2),status:"발주함",who:"A 프로",items:[{n:"허니콤 우드",code:"",loc:"드레스룸",note:"1.2 × 1.2m · 원코드",qty:1,unit:"창",price:58000}],ship:"현장 직배송",note:"",log:[]});
  put("as",{id:"AS-2612-02",cuId:c,cu:"박도윤",tel:"010-0000-2129",site:"목동 하이페리온",what:"거실 전동커튼이 닫힐 때 소리가 남",item:"솜피 전동 커튼 레일",installed:dd(-90),src:"카톡",status:"접수",who:"A 프로",date:dd(-1),visit:"",photos:[],log:[[dd(-1),"A 프로","카톡 접수"]]});
  put("as",{id:"AS-2612-01",cuId:"",cu:"이서아",tel:"",site:"잠실 엘스",what:"안방 블라인드 줄이 한쪽으로 기울어짐",item:"콤비 블라인드",installed:dd(-420),src:"전화",status:"방문 예정",who:"B 프로",date:dd(-3),visit:dd(2)+"T14:00",photos:[],log:[]});
  put("portfolio",{site:"서OO · 용인 수지 자이",size:"30평대",style:"내추럴",space:["거실","다이닝"],open:"공개",ch:["인스타","블로그"],photos:[]});
  put("portfolio",{site:"한OO · 성수 아크로",size:"20평대 이하",style:"모던",space:["원룸"],open:"동의 대기",ch:[],photos:[]});
  put("member",{email:"a@x",name:"A 프로",tel:"010-0000-1001",show:true});
  return fetch("../supabase/vendors.seed.json").then(r=>r.json()).then(V=>{V.forEach(v=>put("vendor",v));return R;}).catch(()=>R);
}

/* 시작 */
if(DEMO){S.email="a@x";onSession({user:{email:"a@x"}});}
else if(!sb){gate(`<p class="gmsg"><b>아직 설정되지 않았습니다.</b><br>config.js 에 Supabase 주소와 anon 키를 넣어 주세요.</p>`);}
else{sb.auth.onAuthStateChange((event,session)=>{if(event==="INITIAL_SESSION"||event==="SIGNED_IN"||event==="SIGNED_OUT")setTimeout(()=>onSession(session),0);});}
})();
