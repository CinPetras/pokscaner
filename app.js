// Pokémon Card Value Tracker (no build tools)
const LS_KEYS = {
  API_KEY: "pctcg_api_key",
  COLLECTION: "pctcg_collection_v1",
  SETTINGS: "pctcg_settings_v1",
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function readLS(key, fallback) {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; }
  catch { return fallback; }
}
function writeLS(key, value) { localStorage.setItem(key, JSON.stringify(value)); }
function nowISO() { return new Date().toISOString(); }
function uuid() { return (crypto.randomUUID && crypto.randomUUID()) || `${Date.now()}-${Math.random().toString(16).slice(2)}`; }
function currency(n) {
  if (n == null || Number.isNaN(n)) return "—";
  try { return new Intl.NumberFormat(undefined,{style:"currency",currency:"USD",maximumFractionDigits:2}).format(n); }
  catch { return `$${Number(n).toFixed(2)}`; }
}
function priceFromCard(card) {
  const p = card?.tcgplayer?.prices || card?.cardmarket?.prices || {};
  const candidates = [
    p.holofoil?.market,
    p.reverseHolofoil?.market,
    p.normal?.market,
    p.firstEditionHolofoil?.market,
    p.unlimitedHolofoil?.market,
    p.averageSellPrice,
  ].filter((v) => typeof v === "number");
  return candidates.length ? candidates[0] : null;
}
function extractThumb(card) {
  return card?.images?.small || card?.images?.large || card?.imageUrlHiRes || card?.imageUrl || null;
}
function escapeQuery(s){ return `"${String(s).replaceAll('"','\\"')}"`; }

let state = {
  apiKey: "",
  autoTrack: true,
  collection: [],
  form: { imgDataUrl: null },
};

// DOM refs
const fileInput = $("#fileInput");
const cameraBtn = $("#cameraBtn");
const addBtn = $("#addBtn");
const nameInput = $("#nameInput");
const numberInput = $("#numberInput");
const setInput = $("#setInput");
const refreshBtn = $("#refreshBtn");
const exportBtn = $("#exportBtn");
const importInput = $("#importInput");
const cardsEl = $("#cards");
const totalValueEl = $("#totalValue");
const apiKeyBtn = $("#apiKeyBtn");
const apiDialog = $("#apiDialog");
const apiKeyInput = $("#apiKeyInput");
const autoTrackChk = $("#autoTrackChk");
const saveApiBtn = $("#saveApiBtn");
const photoPreview = $("#photoPreview");

const camDialog = $("#cameraDialog");
const camVideo = $("#cameraVideo");
const camSnap = $("#cameraSnap");
const camCancel = $("#cameraCancel");

init();

function init(){
  state.apiKey = readLS(LS_KEYS.API_KEY, "");
  state.collection = readLS(LS_KEYS.COLLECTION, []);
  const st = readLS(LS_KEYS.SETTINGS, { autoTrack: true });
  state.autoTrack = !!st.autoTrack;

  apiKeyInput.value = state.apiKey;
  autoTrackChk.checked = state.autoTrack;

  bindEvents();
  render();
}

function bindEvents(){
  fileInput.addEventListener("change", onPickFile);
  cameraBtn.addEventListener("click", openCamera);
  addBtn.addEventListener("click", addCard);
  refreshBtn.addEventListener("click", refreshPrices);
  exportBtn.addEventListener("click", exportJson);
  importInput.addEventListener("change", onImportJson);
  apiKeyBtn.addEventListener("click", ()=> apiDialog.showModal());
  saveApiBtn.addEventListener("click", saveApiSettings);
  camSnap.addEventListener("click", snapCamera);
  camCancel.addEventListener("click", closeCamera);
}

function onPickFile(e){
  const file = e.target.files?.[0];
  if(!file) return;
  const reader = new FileReader();
  reader.onload = ()=>{
    state.form.imgDataUrl = reader.result;
    showPreview(state.form.imgDataUrl);
  };
  reader.readAsDataURL(file);
}

function showPreview(dataUrl){
  if(!dataUrl){ photoPreview.classList.add("hidden"); photoPreview.innerHTML=""; return;}
  photoPreview.classList.remove("hidden");
  photoPreview.innerHTML = `<img src="${dataUrl}" alt="preview">`;
}

let camStream = null;
async function openCamera(){
  try{
    camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
    camVideo.srcObject = camStream;
    await camVideo.play();
    camDialog.showModal();
  }catch(err){
    alert("Camera not available. Use Upload instead.");
    console.error(err);
  }
}
function closeCamera(){
  if(camStream){
    camStream.getTracks().forEach(t=>t.stop());
    camStream = null;
  }
  camDialog.close();
}
function snapCamera(){
  if(!camVideo.videoWidth){ return; }
  const canvas = document.createElement("canvas");
  canvas.width = camVideo.videoWidth;
  canvas.height = camVideo.videoHeight;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(camVideo,0,0);
  const dataUrl = canvas.toDataURL("image/jpeg",0.9);
  state.form.imgDataUrl = dataUrl;
  showPreview(dataUrl);
  closeCamera();
}

function clearForm(){
  $("#nameInput").value = "";
  $("#numberInput").value = "";
  $("#setInput").value = "";
  state.form.imgDataUrl = null;
  fileInput.value = "";
  showPreview(null);
}

async function fetchFirstMatch({name, number, setName}){
  if(!state.apiKey) return null;
  const parts = [];
  if(name) parts.push(`name:${escapeQuery(name)}`);
  if(number) parts.push(`number:${escapeQuery(number)}`);
  if(setName) parts.push(`set.name:${escapeQuery(setName)}`);
  const url = `https://api.pokemontcg.io/v2/cards?q=${encodeURIComponent(parts.join(" "))}&orderBy=-set.releaseDate`;
  const res = await fetch(url, { headers: { "X-Api-Key": state.apiKey } });
  if(!res.ok) throw new Error(`API error ${res.status}`);
  const json = await res.json();
  return json?.data?.[0] || null;
}

async function addCard(){
  const name = nameInput.value.trim();
  const number = numberInput.value.trim();
  const setName = setInput.value.trim();

  let remote = null;
  if(state.apiKey && (name || number || setName)){
    try{ remote = await fetchFirstMatch({name, number, setName}); }
    catch(e){ console.warn("Lookup failed", e); alert("Lookup failed. You can still add manually."); }
  }
  const price = priceFromCard(remote);
  const card = {
    id: remote?.id || uuid(),
    name: remote?.name || name || "Unknown",
    number: remote?.number || number || "",
    set: remote?.set?.name || setName || remote?.set?.id || "",
    imgDataUrl: state.form.imgDataUrl || null,
    apiSource: remote ? "pokemontcg" : null,
    lastPrice: price ?? null,
    remoteThumb: extractThumb(remote),
    history: [{ t: nowISO(), price: price ?? null }],
  };
  state.collection = [card, ...state.collection];
  persist();
  clearForm();
  render();
}

function persist(){
  writeLS(LS_KEYS.API_KEY, state.apiKey);
  writeLS(LS_KEYS.COLLECTION, state.collection);
  writeLS(LS_KEYS.SETTINGS, { autoTrack: state.autoTrack });
}

function removeCard(id){
  state.collection = state.collection.filter(c=>c.id!==id);
  persist(); render();
}

function setManualPrice(id){
  const c = state.collection.find(x=>x.id===id);
  if(!c) return;
  const v = prompt(`Set price (USD) for ${c.name}`, c.lastPrice ?? "");
  if(v === null) return;
  const n = v==="" ? null : Number(v);
  c.lastPrice = Number.isFinite(n) ? n : null;
  (c.history ||= []).push({ t: nowISO(), price: c.lastPrice });
  persist(); render();
}

async function refreshPrices(){
  if(!state.apiKey){ alert("Add your PokémonTCG API key (top-right) to refresh prices."); return; }
  const updated = [];
  for(const card of state.collection){
    if(card.apiSource === "pokemontcg"){
      try{
        const res = await fetch(`https://api.pokemontcg.io/v2/cards/${card.id}`, { headers: { "X-Api-Key": state.apiKey } });
        if(!res.ok) throw new Error("fetch fail");
        const json = await res.json();
        const fresh = json?.data;
        const price = priceFromCard(fresh);
        const remoteThumb = extractThumb(fresh);
        const history = [...(card.history||[]), { t: nowISO(), price: price ?? null }];
        updated.push({ ...card, lastPrice: price ?? null, remoteThumb, history });
      }catch(e){
        console.warn("Update failed for", card.id, e);
        const history = [...(card.history||[]), { t: nowISO(), price: null }];
        updated.push({ ...card, history });
      }
    }else{
      const history = state.autoTrack ? [...(card.history||[]), { t: nowISO(), price: card.lastPrice ?? null }] : (card.history||[]);
      updated.push({ ...card, history });
    }
  }
  state.collection = updated;
  persist(); render();
}

function exportJson(){
  const blob = new Blob([JSON.stringify(state.collection, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `pokemon_cards_${new Date().toISOString().slice(0,10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function onImportJson(e){
  const file = e.target.files?.[0];
  if(!file) return;
  const reader = new FileReader();
  reader.onload = ()=>{
    try{
      const data = JSON.parse(reader.result);
      if(!Array.isArray(data)) throw new Error("Invalid data");
      state.collection = data;
      persist(); render();
      alert("Collection imported");
    }catch(err){
      alert("Import failed");
    }
  };
  reader.readAsText(file);
}

function saveApiSettings(e){
  e?.preventDefault();
  state.apiKey = apiKeyInput.value.trim();
  state.autoTrack = !!autoTrackChk.checked;
  persist();
  apiDialog.close();
}

function render(){
  // total
  const total = state.collection.reduce((acc,c)=>acc+(c.lastPrice||0),0);
  totalValueEl.textContent = currency(total);

  // cards
  cardsEl.innerHTML = "";
  if(state.collection.length===0){
    const p = document.createElement("p");
    p.className = "small";
    p.textContent = "No cards yet. Add one on the left.";
    cardsEl.appendChild(p);
    return;
  }
  for(const c of state.collection){
    const el = document.createElement("div");
    el.className = "card-item";
    el.innerHTML = `
      <div class="card-thumb">${thumbHtml(c)}</div>
      <div class="card-meta">
        <div class="meta-top">
          <div>
            <div class="name">${esc(c.name)}</div>
            <div class="sub">${esc(c.set||"")} ${c.number?`• #${esc(c.number)}`:""}</div>
          </div>
          <div class="right">
            <div class="price">${currency(c.lastPrice)}</div>
            ${badgeHtml(c.history)}
          </div>
        </div>
        <canvas class="spark" width="300" height="90"></canvas>
        <div class="meta-actions">
          <button class="remove">Remove</button>
          <button>Set price</button>
        </div>
      </div>
    `;
    const [removeBtn, setBtn] = el.querySelectorAll(".meta-actions button");
    removeBtn.addEventListener("click", ()=>removeCard(c.id));
    setBtn.addEventListener("click", ()=>setManualPrice(c.id));
    cardsEl.appendChild(el);

    // draw sparkline
    const canvas = el.querySelector("canvas");
    drawSpark(canvas, (c.history||[]));
  }
}

function thumbHtml(c){
  const src = c.remoteThumb || c.imgDataUrl;
  return src ? `<img src="${src}" alt="${esc(c.name)}">` : `<div class="small" style="color:#94a3b8">no image</div>`;
}

function badgeHtml(history){
  const last = history?.[history.length-1]?.price ?? null;
  const prev = history?.[history.length-2]?.price ?? null;
  if(last==null || prev==null || Number.isNaN(last) || Number.isNaN(prev)) return `<span class="badge">—</span>`;
  const diff = last - prev;
  const pct = prev !== 0 ? (diff/prev)*100 : 0;
  const cls = diff > 0 ? "badge up" : "badge down";
  const sign = diff > 0 ? "+" : "";
  return `<span class="${cls}">${sign}${diff.toFixed(2)} (${pct.toFixed(1)}%)</span>`;
}

function drawSpark(canvas, history){
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0,0,canvas.width,canvas.height);
  const pts = history.map(h => (typeof h.price==="number" ? h.price : null));
  const xs = history.map(h => new Date(h.t).getTime());

  const valid = pts.filter(v=>typeof v==="number");
  if(valid.length===0){
    ctx.fillStyle = "#94a3b8";
    ctx.font = "12px system-ui";
    ctx.fillText("no data", 8, canvas.height/2);
    return;
  }

  const min = Math.min(...valid);
  const max = Math.max(...valid);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);

  function xScale(t){ return (xs.length>1 ? ( (t - minX) / (maxX - minX) : 0.5) * (canvas.width-10) + 5; }
  function yScale(v){ 
    if(max===min) return canvas.height/2;
    const norm = (v - min)/(max - min);
    return (1 - norm) * (canvas.height-10) + 5;
  }

  ctx.lineWidth = 2;
  ctx.strokeStyle = "#0ea5e9";
  ctx.beginPath();
  let moved = false;
  for(let i=0;i<history.length;i++){
    if(typeof pts[i] !== "number") continue;
    const x = xScale(xs[i]);
    const y = yScale(pts[i]);
    if(!moved){ ctx.moveTo(x,y); moved=true; } else { ctx.lineTo(x,y); }
  }
  ctx.stroke();

  // grid-ish baseline
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0.5, canvas.height-0.5);
  ctx.lineTo(canvas.width-0.5, canvas.height-0.5);
  ctx.stroke();
}

function esc(s){ return String(s).replace(/[&<>"']/g, c=>({ "&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;" }[c])); }

// wire import label
$(".import-label").addEventListener("click", ()=> importInput.click());

