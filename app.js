/* НАЕБАЦИЯ v1.66. Исходная навигационная логика v1.58 сохранена. */
// === КОНЕЦ БЛОКА 10 ===

// === БЛОК 11: CONFIG ===
const ACTIVE_PROFILE = window.NAEBACIA_ACTIVE_PROFILE;
if (!ACTIVE_PROFILE || ACTIVE_PROFILE.id !== 'krasny-kut') throw new Error('Не загружен профиль Красного Кута');
const FOLLOW_KEY = 'oprs_rt_follow';
const SPEED_UNIT_KEY = 'oprs_speed_unit';

let rtSpeedUnit = localStorage.getItem(SPEED_UNIT_KEY) || 'kmh';
const SPEED_UNITS = {
  kmh: { label: 'км/ч', factor: 3.6 },
  ms:  { label: 'м/с',  factor: 1 },
  kt:  { label: 'узлы', factor: 1.94384 }
};
const SPEED_UNITS_ORDER = ['kmh', 'ms', 'kt'];

const TRACK_KEY = 'oprs_nav_track_v1';
const TRACK_GPS_KEY = 'oprs_nav_track_gps_v1';
const RT_TRACK_KEY = 'oprs_nav_rt_track_v1'; // старый ключ: для совместимости
const FLIGHT_LOG_KEY = 'naebacia_flight_session_v1'; // сохраняем прежний ключ для миграции v1.56
const ALT_COLORS_KEY = 'naebacia_alt_colors_v1';
const WIND_SPEED_UNIT_KEY = 'naebacia_wind_speed_unit_v1';
const HUD_HEADING_KEY = 'naebacia_hud_heading_v1';
const MENU_SIDE_KEY = 'naebacia_menu_side_v1';
const MENU_PANEL_SIDE_KEY = 'naebacia_menu_panel_side_v164';
const FLIGHT_SAVE_INTERVAL_MS = 5000;
const WIND_NAV_KEY = 'naebacia_wind_nav_v1';
const HSI_SETTINGS_KEY = 'naebacia_hsi_state_v1';
const MAG_DECL_KEY = 'naebacia_magnetic_declination_v1';

const MAX_DIST_KM = 300;
const ANGLE_ERROR_DEG = 10;
const ANGLE_WARN_DEG = 20;
const ERROR_LINE_KM = 50;
const HITBOX_WEIGHT = 25;
const RT_MIN_STEP_M = 5;
const RT_MAX_POINTS = 10000;

// Свежесть позиции: старше этого порога — показываем предупреждение
const GPS_STALE_SEC = 30; // После 30 секунд позиция уже не пригодна для навигации.
const GPS_WARNING_AGE_SEC = 15;
const GPS_WARNING_ACCURACY_M = 80;
const GPS_REJECT_ACCURACY_M = 250; // Слишком размытая позиция: не включать в трек и HSI.
const GPS_SUSPICIOUS_SPEED_MPS = 110; // Свыше 396 км/ч: проверяем на скачок, а не слепо считаем пройденным путём.
const GPS_TRACK_GAP_SEC = 60; // После длительного провала GPS не проводим линию через неизвестную траекторию.

// Опорные точки п.п. Красный Кут
// ДПРМ: АИП УВСК AD 2.19 (14.11.2013), координаты исторические; актуальность не подтверждена.
const KTA_POINT = ACTIVE_PROFILE.airfield.kta;
const DPRM_POINT = ACTIVE_PROFILE.airfield.dprm;
// === КОНЕЦ БЛОКА 11 ===

// === БЛОК 12: TABS ===
let currentTab = 'place';

function updateMapInteractivity() {
  const mapEl = document.getElementById('map');
  const blockOverlays = (currentTab === 'nav' && targetEditMode === true);
  if (blockOverlays) mapEl.classList.add('nav-mode');
  else mapEl.classList.remove('nav-mode');
}

function switchTab(name) {
  currentTab = name;
  document.getElementById('tabBtnPlace').classList.toggle('active', name === 'place');
  document.getElementById('tabBtnNav').classList.toggle('active', name === 'nav');
  document.getElementById('tabBtnRtnav').classList.toggle('active', name === 'rtnav');
  document.getElementById('tabBtnLayers').classList.toggle('active', name === 'layers');
  document.getElementById('tab-place').classList.toggle('active', name === 'place');
  document.getElementById('tab-nav').classList.toggle('active', name === 'nav');
  document.getElementById('tab-rtnav').classList.toggle('active', name === 'rtnav');
  document.getElementById('tab-layers').classList.toggle('active', name === 'layers');

  map.closePopup();
  if (name !== 'nav') { targetEditMode = false; if(routeEditorDraft) routeEditorMapMode = 'none'; }
  updateRouteEditorUI();
  updateMapInteractivity();

  renderRTTrack();
  renderRTMarker();
  updateNavUI();
  updateRTUI();
  updateSpeedHudVisibility();
  updateMapOrientation();
  refreshHSIPanel();

  if (name === 'rtnav') centerFollowedAircraft(false);
}

function changeMenuSide(right) {
  const btn = document.getElementById('toggleBtn');
  btn.classList.toggle('menu-right', !!right);
  document.getElementById('infoBtn').classList.toggle('menu-right', !!right);
  document.getElementById('nightQuickBtn').classList.toggle('menu-right', !!right);
  document.getElementById('menuBrand').classList.toggle('brand-menu-right', !!right);
  document.getElementById('routeEditorBanner').classList.toggle('route-editor-menu-right', !!right);
  document.getElementById('menuButtonRight').checked = !!right;
  document.getElementById('gpsQualityBadge')?.classList.toggle('menu-right',!!right);
  document.getElementById('simControlBtn')?.classList.toggle('menu-right',!!right);
  try { localStorage.setItem(MENU_SIDE_KEY, right ? 'right' : 'left'); } catch (e) {}
}

function changePanelSide(right) {
  const panel=document.getElementById('panel');
  if(panel)panel.classList.toggle('menu-panel-right',!!right);
  const cb=document.getElementById('menuPanelRight');
  if(cb)cb.checked=!!right;
  try {localStorage.setItem(MENU_PANEL_SIDE_KEY,right?'right':'left');}catch(e){}
}

function togglePanel() {
  const p = document.getElementById('panel');
  p.classList.toggle('hidden');
  document.getElementById('toggleBtn').textContent = p.classList.contains('hidden') ? '☰' : '✕';
  document.getElementById('infoBtn').hidden = !p.classList.contains('hidden');
  closeFollowOptions();
  updateThemeShortcutVisibility();
  updateGpsQualityIndicator();
  updateSimVisibility();
}
if (window.innerWidth <= 600) {
  document.getElementById('panel').classList.add('hidden');
  document.getElementById('toggleBtn').textContent = '☰';
  document.getElementById('infoBtn').hidden = false;
}
function openInstallHelp() {
  const overlay=document.getElementById('installHelpOverlay');
  overlay.hidden=false;
  document.getElementById('infoBtn').setAttribute('aria-expanded','true');
  document.getElementById('installHelpClose').focus();
}
// === Резервная копия локальных данных (без передачи на сервер) ===
function naebaciaBackupKey(key) {
  return /^(naebacia_|oprs_)[a-zA-Z0-9_:-]{1,110}$/.test(key);
}
function exportNaebaciaBackup() {
  try {
    // Записать оставшиеся точки РВ перед выгрузкой.
    saveFlightLog(true);
    const storage={};
    for (let i=0; i<localStorage.length; i++) {
      const key=localStorage.key(i);
      if (key && naebaciaBackupKey(key)) storage[key]=localStorage.getItem(key);
    }
    // При переполнении localStorage сохраняем ещё и последнюю копию журнала из памяти.
    if (rtFlightLog) storage[FLIGHT_LOG_KEY]=JSON.stringify(rtFlightLog);
    const obj={format:'naebacia-local-backup',version:1,appVersion:'1.66',
      exportedAt:new Date().toISOString(),storage};
    const blob=new Blob([JSON.stringify(obj,null,2)],{type:'application/json;charset=utf-8'});
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');
    a.href=url; a.download='NAEBACIA_BACKUP_'+new Date().toISOString().slice(0,10)+'.json';
    document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    setBackupMessage('Файл резервной копии создан. Сохраните его в надёжном месте.');
  } catch(e) { setBackupMessage('Ошибка экспорта: '+e.message,true); }
}
function setBackupMessage(message, error=false) {
  const el=document.getElementById('backupStatus');
  if (el) {el.textContent=message;el.style.color=error?'#ad2929':'#25633b';}
}
async function importNaebaciaBackup(input) {
  const file=input.files&&input.files[0];input.value='';
  if (!file) return;
  if (rtTracking) {setBackupMessage('Остановите РВ или симулятор перед восстановлением данных.',true);return;}
  if (file.size>50*1024*1024) {setBackupMessage('Файл больше 50 МБ.',true);return;}
  try {
    const data=JSON.parse(await file.text());
    if (!data || data.format!=='naebacia-local-backup' || data.version!==1 ||
        !data.storage || typeof data.storage!=='object' || Array.isArray(data.storage))
      throw new Error('Неверный формат резервной копии. Нужен файл NAEBACIA_BACKUP*.json.');
    const keys=Object.keys(data.storage);
    if (!keys.length || keys.length>100) throw new Error('Некорректное количество записей');
    let total=0;
    for (const k of keys) {
      const value=data.storage[k];
      if (!naebaciaBackupKey(k) || typeof value!=='string') throw new Error('Некорректные данные: '+k.slice(0,40));
      total+=value.length;
    }
    if (total>45*1024*1024) throw new Error('Резервная копия слишком велика');
    if (data.storage[FLIGHT_LOG_KEY]) {
      const f=JSON.parse(data.storage[FLIGHT_LOG_KEY]);
      if (!f || f.format!=='naebacia-flight-log' || !Array.isArray(f.flights) ||
          f.flights.length>20000) throw new Error('Неверный формат журнала полётов');
    }
    if (data.storage[USER_ROUTES_KEY]) {
      const r=JSON.parse(data.storage[USER_ROUTES_KEY]);
      if (!r || r.format!=='naebacia-user-routes' || !Array.isArray(r.routes) ||
          r.routes.length>60) throw new Error('Неверный формат своих маршрутов');
      // Проверяем данные до записи; неисправный импорт не должен сломать меню маршрутов.
      r.routes.forEach(parseImportedRoute);
    }
    if (!confirm('Восстановить '+keys.length+' записей из файла? Совпадающие локальные данные НАЕБАЦИИ будут ЗАМЕНЕНЫ. Сначала рекомендуется скачать текущую резервную копию.')) return;
    const previous={};
    for (const k of keys) previous[k]=localStorage.getItem(k);
    try {
      for (const k of keys) localStorage.setItem(k,data.storage[k]);
    } catch(writeError) {
      for (const k of keys) {
        try {if(previous[k]===null)localStorage.removeItem(k);else localStorage.setItem(k,previous[k]);}
        catch(rollbackError) {console.error('Не удалось откатить',k,rollbackError);}
      }
      throw new Error('Не хватило места для восстановления; прежние данные по возможности сохранены: '+writeError.message);
    }
    setBackupMessage('Резервная копия восстановлена. Перезапускаем приложение…');
    location.reload();
  } catch(e) {setBackupMessage('Не удалось восстановить: '+e.message,true);}
}
// === Конец резервного копирования ===

function closeInstallHelp() {
  document.getElementById('installHelpOverlay').hidden=true;
  document.getElementById('infoBtn').setAttribute('aria-expanded','false');
  const btn=document.getElementById('infoBtn');if(!btn.hidden)btn.focus();
}
window.addEventListener('keydown', e => {
  if(e.key==='Escape'&&!document.getElementById('installHelpOverlay').hidden)closeInstallHelp();
});

// === НАЕБАЦИЯ 1.61: темы оформления ===
const NAEB_THEME_KEY='naebacia_theme_v1';
const NAEB_DAY_THEME_KEY='naebacia_day_theme_v1';
const NAEB_THEME_LABELS={day:'☀️ Дневная',night:'🌙 Ночная',glam:'💖 Гламур',lsd:'🌈 Под ЛСД'};
let naebaciaTheme=NAEB_THEME_LABELS[localStorage.getItem(NAEB_THEME_KEY)] ? localStorage.getItem(NAEB_THEME_KEY) : 'day';
let naebaciaDayTheme=['day','glam','lsd'].includes(localStorage.getItem(NAEB_DAY_THEME_KEY)) ? localStorage.getItem(NAEB_DAY_THEME_KEY) : 'day';
function setNaebaciaTheme(name) {
  if(!NAEB_THEME_LABELS[name])return;
  naebaciaTheme=name;
  if(name!=='night')naebaciaDayTheme=name;
  document.documentElement.dataset.theme=name;
  try {localStorage.setItem(NAEB_THEME_KEY,name);localStorage.setItem(NAEB_DAY_THEME_KEY,naebaciaDayTheme);}catch(e){}
  document.querySelectorAll('input[name="naebaciaTheme"]').forEach(el=>el.checked=el.value===name);
  const label=document.getElementById('currentThemeLabel');if(label)label.textContent=NAEB_THEME_LABELS[name];
  updateThemeShortcutVisibility();
}
function updateThemeShortcutVisibility(){
  const btn=document.getElementById('nightQuickBtn');if(!btn)return;
  const now=new Date(); const min=now.getHours()*60+now.getMinutes();
  const nightHours=(min>=17*60+30||min<8*60);
  const menuHidden=document.getElementById('panel').classList.contains('hidden');
  const show=menuHidden&&(nightHours||naebaciaTheme==='night');
  btn.hidden=!show;
  btn.textContent=naebaciaTheme==='night'?'☀️':'🌙';
  btn.title=naebaciaTheme==='night'?'Вернуть предыдущую дневную тему':'Включить ночную тему';
  btn.setAttribute('aria-label',btn.title);
  const gpsBadge=document.getElementById('gpsQualityBadge');if(gpsBadge)gpsBadge.style.top=show?'170px':'116px';
  const simBtn=document.getElementById('simControlBtn');if(simBtn)simBtn.style.top=show?'170px':'116px';
}
function toggleQuickNightTheme(){setNaebaciaTheme(naebaciaTheme==='night'?naebaciaDayTheme:'night');}
// === Конец тем оформления ===

// === КОНЕЦ БЛОКА 12 ===

// === БЛОК 13: MAP ===
const map = L.map('map', {rotate:!!L.Map.prototype.setBearing, bearing:0, rotateControl:false, touchRotate:false, dragRotate:false, shiftKeyRotate:false}).setView(ACTIVE_PROFILE.airfield.initialCenter, ACTIVE_PROFILE.airfield.initialZoom);
let currentLayer = null;

function switchMap() {
  const provider = document.getElementById('mapStyle').value;
  if (currentLayer) map.removeLayer(currentLayer);
  try {
    currentLayer = L.tileLayer.provider(provider).addTo(map);
  } catch (e) {
    currentLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap'
    }).addTo(map);
  }
}
switchMap();

// v1.64: общий попап — только для объектов, маркеры которых реально накладываются.
// Слой карты, тип объекта и исходный конструктор содержимого сохраняются без подмены.
const unifiedPopupItems = new Map();
let unifiedPopupState = null;
function registerUnifiedPopupItem(layer, item) {
  if (!layer || !item || !Number.isFinite(item.lat) || !Number.isFinite(item.lon) ||
      typeof item.render !== 'function') return layer;
  unifiedPopupItems.set(layer, {...item, layer});
  layer.on('remove', () => unifiedPopupItems.delete(layer));
  return layer;
}
function findUnifiedPopupItems(source) {
  const clicked = unifiedPopupItems.get(source);
  if (!clicked) return [];
  let clickedPixel = null;
  try {clickedPixel = map.latLngToContainerPoint([clicked.lat, clicked.lon]);} catch(e) {}
  const found = [clicked];
  for (const [layer, item] of unifiedPopupItems) {
    if (layer === source || !map.hasLayer(layer)) continue;
    // На дальних масштабах не считаем разнесённые километрами объекты одним объектом.
    const metres = distance(clicked, item);
    if (metres > 500) continue;
    if (clickedPixel) {
      const point = map.latLngToContainerPoint([item.lat, item.lon]);
      const separation = Math.hypot(point.x - clickedPixel.x, point.y - clickedPixel.y);
      if (separation > 24) continue;
    } else if (metres > 20) continue;
    found.push(item);
  }
  // Одна и та же сущность не должна повторяться из-за нескольких отрисованных слоёв.
  const distinct = [];
  const keys = new Set();
  for (const item of found) {
    const key = [item.kind, item.routeKey || '', item.title, item.lat.toFixed(5), item.lon.toFixed(5)].join('|');
    if (keys.has(key)) continue;
    keys.add(key);
    distinct.push(item);
  }
  return distinct;
}
function renderUnifiedPopup() {
  const state = unifiedPopupState;
  if (!state) return '';
  const list = state.items;
  const tabs = list.map((item, i) => {
    const selected = i === state.selected;
    return '<button type="button" role="tab" aria-selected="' + selected + '" ' +
      'class="naebacia-unified-option' + (selected ? ' selected' : '') + '" ' +
      'onclick="naebaciaChooseUnifiedPopup(' + i + ')">' + safeText(item.title) + '</button>';
  }).join('');
  let body = '';
  try { body = String(list[state.selected].render()); }
  catch (e) { console.warn('Ошибка содержимого попапа', e); body = 'Нет информации по объекту'; }
  return '<div class="naebacia-unified-popup">' +
    '<div class="naebacia-unified-hint">Совпадающие объекты · ' + list.length + '</div>' +
    '<div class="naebacia-unified-options" role="tablist" aria-label="Выбрать объект на карте">' + tabs + '</div>' +
    '<div class="naebacia-unified-content" role="tabpanel">' + body + '</div></div>';
}
function naebaciaChooseUnifiedPopup(index) {
  const state = unifiedPopupState;
  if (!state || !Number.isInteger(index) || index < 0 || index >= state.items.length) return;
  state.selected = index;
  try {state.popup.setContent(renderUnifiedPopup());}
  catch (e) {console.warn('Попап уже закрыт', e);}
}
function openUnifiedPopupIfNeeded(popup, source) {
  const items = findUnifiedPopupItems(source);
  if (items.length < 2) {unifiedPopupState = null;return;}
  // Маршрутный ППМ должен открываться первым, если активен маршрут HSI.
  const activeIdx = items.findIndex(item => item.kind === 'route' &&
    hsiState.mode === 'route' && hsiState.routeKey === item.routeKey);
  const clicked = items.findIndex(item => item.layer === source);
  unifiedPopupState = {popup, source, items, selected: activeIdx >= 0 ? activeIdx : Math.max(0, clicked)};
  popup.setContent(renderUnifiedPopup());
}

// Единый формат попапа для аэродромов, без автоматической смены склонения.
function buildAirfieldPopup(airfield,region) {
  const point=airfield.referencePoint;
  const code=airfield.icao?' ('+safeText(airfield.icao)+')':'';
  let html='<b>★ '+safeText(airfield.name||'Аэродром')+code+'</b><br>'+
    point.lat.toFixed(6)+'° N, '+point.lon.toFixed(6)+'° E';
  if(Number.isFinite(airfield.elevationM))html+='<br>Превышение: <b>'+airfield.elevationM+' м</b>';
  const m=airfield.aipMagneticVariationReference;
  if(m&&Number.isFinite(m.degreesEast))html+='<br>Склонение АИП: '+(m.degreesEast>=0?'+':'')+m.degreesEast+'° ('+safeText(m.sourceYear)+') · справочно';
  let comms=[];
  if(region){
    const raw=region.communications||region.aipCommunications;
    comms=Array.isArray(raw)?raw:(raw&&(raw[airfield.id]||raw[airfield.icao?.toLowerCase()]||[]))||[];
  }
  if(airfield.radio){
    for(const [key,item] of Object.entries(airfield.radio))if(item&&item.display)comms.unshift({service:key==='tower'?'Вышка':key==='atis'?'АТИС':key,display:item.display});
  }
  // Важные частоты сверху; остальные справочные записи — ниже.
  comms=[...comms].filter(c=>c&&Number.isFinite(c.frequencyMHz)||c?.display)
    .sort((a,b)=>/(вышка|старт|круг|tower)/i.test(a.service||'')?-1:/(вышка|старт|круг|tower)/i.test(b.service||'')?1:0);
  if(comms.length)html+='<hr style="margin:5px 0">'+comms.slice(0,9).map(c=>
    safeText(c.service||'Связь')+': <b>'+safeText(c.display||(Number(c.frequencyMHz).toFixed(3)+' МГц'))+'</b>').join('<br>');
  else html+='<br><small>Частота Вышки не указана в имеющихся данных.</small>';
  html+='<br><small>Справочно: сверяйте с действующими AIP/NOTAM. Склонение не изменяется.</small>';
  html+='<br><button type="button" onclick="naebaciaSetPopupTarget('+point.lat+','+point.lon+')">🎯 Задать как цель</button>';
  return html+routePopupAddControl(airfield.name,point.lat,point.lon);
}
function addAirfieldMarker(airfield,region) {
  const pt=airfield?.referencePoint;
  if(!airfield||airfield.showOnMap!==true||!pt||!Number.isFinite(pt.lat)||!Number.isFinite(pt.lon)||Math.abs(pt.lat)>90||Math.abs(pt.lon)>180)return;
  const icon=L.divIcon({className:'naebacia-airfield-star',html:'<span aria-hidden="true">★</span>',iconSize:[30,30],iconAnchor:[15,15],popupAnchor:[0,-15]});
  const marker=L.marker([pt.lat,pt.lon],{icon,zIndexOffset:350}).addTo(map);
  const render=()=>buildAirfieldPopup(airfield,region);
  marker.bindPopup(render);
  registerUnifiedPopupItem(marker,{kind:'airfield',title:'Аэродром · '+(airfield.name||airfield.icao||'Без названия'),
    lat:pt.lat,lon:pt.lon,render});
}
function addActiveAirfieldKTA() {
  if(Array.isArray(ACTIVE_PROFILE.airfields)&&ACTIVE_PROFILE.airfields.length){
    ACTIVE_PROFILE.airfields.forEach(a=>addAirfieldMarker(a,ACTIVE_PROFILE));
    return;
  }
  addAirfieldMarker({id:'krasny-kut',name:'Красный Кут',icao:'UWSK',showOnMap:true,
    referencePoint:ACTIVE_PROFILE.airfield.kta,radio:ACTIVE_PROFILE.airfield.radio},ACTIVE_PROFILE);
}
addActiveAirfieldKTA();

// Вторичные справочные районы без автопереключения активного региона.
async function loadSupplementaryRegion(path, expectedId, backupElementId) {
  let region=null;
  try {const response=await fetch(new URL(path,document.baseURI),{cache:'no-cache'});
    if(!response.ok)throw new Error('HTTP '+response.status);region=await response.json();
  } catch(error) {
    console.warn('Резервный справочный регион '+expectedId,error);
    const el=document.getElementById(backupElementId);
    if(el)try{region=JSON.parse(el.textContent);}catch(e){console.warn(e);}
  }
  if(region?.id!==expectedId || !Array.isArray(region.airfields))return;
  region.airfields.forEach(a=>addAirfieldMarker(a,region));
}
for(const [path,id,el] of [
  ['./regions/saint-petersburg.json','saint-petersburg','naebaciaEmbeddedSaintPetersburg'],
  ['./regions/lipetsk.json','lipetsk','naebaciaEmbeddedLipetsk'],
  ['./regions/sasovo.json','sasovo','naebaciaEmbeddedSasovo'],
  ['./regions/ulyanovsk.json','ulyanovsk','naebaciaEmbeddedUlyanovsk']
])loadSupplementaryRegion(path,id,el).catch(e=>console.warn('Аэродром',id,e));
// === КОНЕЦ БЛОКА 13 ===

// === БЛОК 14: DATA: ОПРС ===
// Координаты Красноармейска: сборник маршрутов ОВД РФ от 03.12.2020 (исторический источник).
let PRESET = ACTIVE_PROFILE.stations.map(s=>({...s})); // v1.62: текущий рабочий набор из общей библиотеки.
const VOR_IDX = ACTIVE_PROFILE.vorIndex; // оставлен для миграции старых данных; логика расчёта динамическая.
// === КОНЕЦ БЛОКА 14 ===

// === БЛОК 15: DATA: ROUTES ===
const SASOVO_PROFILE = (()=>{try{return JSON.parse(document.getElementById('naebaciaEmbeddedSasovo').textContent);}catch(e){console.warn('Данные Сасово недоступны',e);return {routes:{},zones:[],sectors:[]};}})();
const KRASNY_ROUTE_KEYS = Object.keys(ACTIVE_PROFILE.routes);
const SASOVO_ROUTE_KEYS = Object.keys(SASOVO_PROFILE.routes||{});
const ROUTES = {...ACTIVE_PROFILE.routes,...(SASOVO_PROFILE.routes||{})};
const REGION_START_POINTS={
  'krasny-kut':{lat:ACTIVE_PROFILE.airfield.kta.lat,lon:ACTIVE_PROFILE.airfield.kta.lon},
  'sasovo':{lat:SASOVO_PROFILE.startPoint?.lat||54.356666667,lon:SASOVO_PROFILE.startPoint?.lon||41.978333333}
};
let simStartOverride=null;
const REGION_CHOICE_KEY='naebacia_region_choice_v165';
let activeRegionChoice='global';
try{activeRegionChoice=localStorage.getItem(REGION_CHOICE_KEY)||'global';}catch(e){}
if(!['global','krasny-kut','sasovo'].includes(activeRegionChoice))activeRegionChoice='global';
const regionalLayerPreferences={global:{},'krasny-kut':{},sasovo:{}};
function regionalKeyIsVisible(key){
  if(key.startsWith(USER_ROUTE_PREFIX))return true;
  return activeRegionChoice==='krasny-kut'?KRASNY_ROUTE_KEYS.includes(key):
    activeRegionChoice==='sasovo'?SASOVO_ROUTE_KEYS.includes(key):false;
}
function setActiveRegion(value){
  if(!['global','krasny-kut','sasovo'].includes(value))return;
  const previous=activeRegionChoice;
  const pref=regionalLayerPreferences[previous]||{};
  for(const el of document.querySelectorAll('#regionalRouteList input[type=checkbox],#toggleZones,#toggleInstrumentZones,#toggleSectors,#toggleCircle'))pref[el.id]=el.checked;
  activeRegionChoice=value;
  try{localStorage.setItem(REGION_CHOICE_KEY,value);}catch(e){}
  const saved=regionalLayerPreferences[value]||{};
  const chooser=document.getElementById('regionChoice');if(chooser)chooser.value=value;
  const list=document.getElementById('regionalRouteList');
  if(list){
    list.innerHTML=Object.entries(ROUTES).filter(([key])=>regionalKeyIsVisible(key)&&!key.startsWith(USER_ROUTE_PREFIX))
      .map(([key,route])=>'<div class="route-toggle"><input type="checkbox" id="route'+key+'" onchange="renderRoutes()" '+(saved['route'+key]?'checked':'')+'><span class="route-swatch" style="background:'+route.color+'"></span><label for="route'+key+'">'+safeText(route.name)+'</label></div>').join('');
  }
  const empty=document.getElementById('regionRoutesEmpty');if(empty)empty.hidden=!!(list&&list.children.length);
  const isKrasny=value==='krasny-kut',isSasovo=value==='sasovo';
  const zones=document.getElementById('toggleZones'),instrumentZones=document.getElementById('toggleInstrumentZones'),sectors=document.getElementById('toggleSectors'),circle=document.getElementById('toggleCircle');
  if(zones)zones.checked=(isKrasny||isSasovo)&&!!saved.toggleZones;
  if(instrumentZones)instrumentZones.checked=isSasovo&&!!saved.toggleInstrumentZones;
  if(sectors)sectors.checked=isKrasny&&!!saved.toggleSectors;
  if(circle)circle.checked=isKrasny&&!!saved.toggleCircle;
  if(zones?.closest('.route-toggle'))zones.closest('.route-toggle').querySelector('label').textContent=isSasovo?'Пилотажные зоны (№1–8)':'Зоны (ПЗ) — R 2,5 км';
  const instrumentRow=instrumentZones?.closest('.route-toggle');if(instrumentRow)instrumentRow.hidden=!isSasovo;
  const secRow=sectors?.closest('.route-toggle');if(secRow)secRow.hidden=!isKrasny;
  const areaHeading=document.getElementById('regionalAreasHeading');if(areaHeading)areaHeading.textContent=isSasovo?'Зоны Сасово':isKrasny?'Зоны и секторы':'Региональные зоны';
  const areaBox=zones?.closest('.areas-box');if(areaBox)areaBox.hidden=!(isKrasny||isSasovo);
  const circBox=circle?.closest('.circle-box');if(circBox)circBox.hidden=!isKrasny;
  const status=document.getElementById('regionStatus');
  if(status)status.textContent=isSasovo?'Сасово 2: маршруты №453–462 и Пителино, пилотажные зоны №1–8, зоны полётов по приборам №9–14. Секторов и круга нет.':
    isKrasny?'Местные маршруты, зоны, секторы и круг Красного Кута.':'Глобально: только общие НРТС и пользовательские маршруты.';
  // Центрируем обзор по выбранной базе, но не телепортируем действующий GPS/SIM.
  if(value!==previous && (isKrasny||isSasovo)){
    if(!simActive&&!rtTracking){const start=REGION_START_POINTS[value];map.setView([start.lat,start.lon],Math.max(10,map.getZoom()));}
  }
  renderRoutes();renderAreas();renderCircle();
  buildHSISelects();refreshHSIPanel();
}

let routeLayers = Object.fromEntries(Object.keys(ROUTES).map(key=>[key,[]]));
const USER_ROUTES_KEY = 'naebacia_user_routes_v1';
const USER_ROUTE_PREFIX = 'USER_';
let userRoutes = [];
let userRoutesLoadFailed = false;
let routeEditorDraft = null;
let routeEditorSavedId = null;
let routeEditorSavedSnapshot = '';
let routeEditorMapMode = 'none';
let routeEditorBannerDismissed = false;
let routeEditorMoveIndex = -1;
let routeEditorHistory = [];
let routeEditorHistoryIndex = -1;
let routeEditorLayers = [];
let jokeMarker = null;
const JOKE_KEY = 'naebacia_joke_arrow_v1';
// === КОНЕЦ БЛОКА 15 ===

// === БЛОК 16: DATA: ZONES / SECTORS ===
// Зоны (ПЗ) — данные из таблицы, R = 2,5 км.
// zmpu — ЗМПУ в зону (магнитное), s — удаление от КТА в км.
const ZONES = ACTIVE_PROFILE.zones;
// Сектора (ЗПП) — данные из таблицы, R = 5 км.
// zmpu — ЗМПУ в зону (магнитное), s — удаление от ДПРМ в км.
const SECTORS = ACTIVE_PROFILE.sectors;
let areaLayers = { zones: [], sectors: [] };

// Форматирование ЗМПУ как «017°» (три цифры с ведущим нулём, как в таблице)
function fmtZmpu(v) {
  return String(Math.round(v)).padStart(3, '0') + '°';
}
// === КОНЕЦ БЛОКА 16 ===

// === БЛОК 17: STATE ===
let oprsMarkers = [];
let navaidMapMarkers = [];
let stationLines = [];
let errorLines = [];
let trackSegments = [];
let trackPointLayers = [];
let posMarker = null;
let gpsMarker = null;

let track = [];
let trackGps = [];

let navTarget = null;
let navLineStart = null;
let navTargetMarker = null;
let navLine = null;
let hsiGuideLine = null;
let hsiState = { mode:'direct', routeKey:'', legIndex:0, obsCourse:0,
  obsRef:'target', obsAnchor:null, scaleKm:5, awaitingRouteFix:0 };
let hsiLastRouteAdvanceAt = 0;
let hsiManualLegHoldUntil=0;
let hsiSnapCandidate=null;

let hsiNeedsInitialLegFix = false;
let windChangeDebounce = null;
let targetEditMode = false;

let rtTracking = false;
let rtWatchId = null;
let rtCurrentPosition = null;
// SIM никогда не сохраняется как настоящий GPS-полёт или последняя достоверная GPS-точка.
let simActive=false,simPaused=false,simPoint=null,simTrack=[],simTimer=null,simLastTick=0;
let simTargetHeading=90,simTargetSpeed=160,simTargetAltitude=600;
let simHeading=90,simSpeed=160,simAltitude=600,simControlsVisible=true;
const SIM_SETTINGS_KEY='naebacia_sim_targets_vi';
const SIM_CONTROLS_KEY='naebacia_sim_controls_vi';
let rtTrack = [];
let rtFlightLog = null;  // общий журнал с отдельными полётами; продолжается до очистки
let rtLogSaveWarning = '';
let gpsSignalIssue = ''; // Причина последнего отказа GPS; погаснет при следующем принятом измерении.
let gpsRejectedSamples = 0;
let lastFlightSaveAt = 0;
let rtSessionId = null;
let rtLineLayer = null;
let rtStartMarker = null;
let rtMarker = null;

let windMeasuring = false;
let windMeasureStart = 0;
let windMeasureDuration = 30;
let windMeasureData = [];
let windMeasureTick = null;

let openPopupLayer = null;
const popupContentFns = new WeakMap();

// Слой круга полётов
let circleLayer = [];
// === КОНЕЦ БЛОКА 17 ===

// === БЛОК 18: WAKELOCK ===
let wakeLock = null;

async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch (e) { console.warn('Wake Lock недоступен:', e.message); }
}

function releaseWakeLock() {
  if (wakeLock !== null) {
    try { wakeLock.release(); } catch (e) {}
    wakeLock = null;
  }
}

document.addEventListener('visibilitychange', async () => {
  if (wakeLock !== null && document.visibilityState === 'visible') {
    await requestWakeLock();
  }
});
// === КОНЕЦ БЛОКА 18 ===

// === БЛОК 19: MATH ===
function toRad(d) { return d * Math.PI / 180; }
function toDeg(r) { return r * 180 / Math.PI; }
function norm360(d) { return ((d % 360) + 360) % 360; }
function norm180(a) {
  while (a > 180) a -= 360;
  while (a < -180) a += 360;
  return a;
}

function ddToDM(val, isLat) {
  const hemi = isLat ? (val >= 0 ? 'N' : 'S') : (val >= 0 ? 'E' : 'W');
  const abs = Math.abs(val);
  const deg = Math.floor(abs);
  const min = (abs - deg) * 60;
  return deg + '°' + min.toFixed(2) + '′' + hemi;
}

function distance(a, b) {
  const R = 6371000;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const x = dLat;
  const y = dLon * Math.cos(toRad((a.lat + b.lat) / 2));
  return Math.sqrt(x * x + y * y) * R;
}

function trueBearing(a, b) {
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const dLon = toRad(b.lon - a.lon);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return norm360(toDeg(Math.atan2(y, x)));
}

function fmtTime(ts) {
  const d = new Date(ts);
  return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function fmtDuration(sec) {
  sec = Math.round(sec);
  if (sec < 0) sec = 0;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  return m + ':' + String(s).padStart(2, '0');
}

function fmtEtaAbs(etaSec) {
  const d = new Date(Date.now() + etaSec * 1000);
  return String(d.getHours()).padStart(2, '0') + ':' +
         String(d.getMinutes()).padStart(2, '0');
}

function getCourseMag() {
  const v = document.getElementById('course').value.trim();
  if (v === '') return 0;
  const n = parseFloat(v);
  return isNaN(n) ? 0 : n;
}

// Магнитное склонение задаётся вручную для текущего района полётов.
// Изменяем только подтверждённое число, чтобы незаконченный ввод не ломал HSI/SIM.
let appliedMagneticDeclination = Number.isFinite(Number(ACTIVE_PROFILE.magneticDeclinationDeg))
  ? Number(ACTIVE_PROFILE.magneticDeclinationDeg) : 0;
function getDecl() { return appliedMagneticDeclination; }
function displayMagneticDeclination(message) {
  const input=document.getElementById('decl');
  if(input)input.value=String(appliedMagneticDeclination);
  const hint=document.getElementById('declHint');
  if(hint)hint.textContent=message || 'Восточное +, западное −. Ввод вручную, не рассчитывается по GPS.';
}
function loadMagneticDeclination() {
  try {
    const raw=localStorage.getItem(MAG_DECL_KEY);
    if(raw!==null && raw.trim()!==''){
      const n=Number(raw.replace(',','.'));
      if(Number.isFinite(n) && n>=-180 && n<=180){
        appliedMagneticDeclination=n;
        displayMagneticDeclination('Задано вручную и сохранено на этом устройстве · восточное +, западное −.');
        return;
      }
    }
  }catch(e){console.warn('Не удалось восстановить магнитное склонение:',e);}
  displayMagneticDeclination('Исходное значение профиля (не актуализировано). Укажите склонение своего района вручную.');
}
function setMagneticDeclinationFromInput() {
  const field=document.getElementById('decl');
  const raw=field.value.trim().replace(',','.');
  const n=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw)?Number(raw):NaN;
  if(!Number.isFinite(n) || n < -180 || n > 180){
    displayMagneticDeclination('Неверное значение: введите число от −180 до +180°. Предыдущее сохранено.');
    return;
  }
  if(Object.is(n,appliedMagneticDeclination)){
    displayMagneticDeclination();return;
  }
  appliedMagneticDeclination=n;
  try{localStorage.setItem(MAG_DECL_KEY,String(n));}catch(e){console.warn('Не удалось сохранить магнитное склонение:',e);}
  displayMagneticDeclination('Применено '+(n>0?'+':'')+n+'°. Сохранено на этом устройстве.');
  refreshAfterMagneticDeclinationChange();renderRulerLine();
}
function resetMagneticDeclination() {
  appliedMagneticDeclination=Number(ACTIVE_PROFILE.magneticDeclinationDeg)||0;
  try{localStorage.removeItem(MAG_DECL_KEY);}catch(e){}
  displayMagneticDeclination('Возвращено исходное значение профиля (не проверено по актуальному AIP).');
  refreshAfterMagneticDeclinationChange();
}
function refreshAfterMagneticDeclinationChange() {
  // Не оставляем на карте расчётные линии от старого склонения.
  stationLines.forEach(layer=>map.removeLayer(layer));stationLines=[];
  clearErrorLines();
  if(posMarker){map.removeLayer(posMarker);posMarker=null;}
  lastCalculatedNRT=null;
  const result=document.getElementById('result');
  result.classList.remove('error');
  result.textContent='Магнитное склонение изменено. Для определения позиции по НРТС нажмите «Рассчитать» повторно.';
  if(simActive&&simPoint){simUpdateGroundPosition(0);renderRTMarker();syncSimControls();}
  renderCircle();renderTrack();renderHSIGuideLine();
  updateNavUI();updateRTUI();refreshHSIPanel();refreshOpenPopup();
  recordConfigurationEvent('magnetic-declination');
}

function parseDistance(v) {
  if (v === '') return null;
  const n = parseFloat(v.replace(',', '.'));
  return isNaN(n) ? null : n;
}

function bindLivePopup(layer, content, options) {
  if (typeof content === 'function') {
    popupContentFns.set(layer, content);
  }
  layer.bindPopup(content, options || { autoPan: true });
  return layer;
}

function refreshOpenPopup() {
  if (unifiedPopupState) {
    try {unifiedPopupState.popup.setContent(renderUnifiedPopup());} catch (e) {}
    return;
  }
  if (!openPopupLayer) return;
  const fn = popupContentFns.get(openPopupLayer);
  if (!fn) return;
  try {
    openPopupLayer.setPopupContent(fn());
  } catch (e) { /* слой мог быть удалён */ }
}

function freshnessWarning(cur) {
  if (!cur || !cur.t) return '';
  const age = (Date.now() - cur.t) / 1000;
  if (age < GPS_STALE_SEC) return '';
  const m = Math.floor(age / 60);
  return '<br><span style="color:#c00;font-size:11px">⚠ данные устарели (' + m + ' мин)</span>';
}

function makeClickableLine(latlngs, options, popupContent) {
  const visible = L.polyline(latlngs, Object.assign({}, options, { interactive: false })).addTo(map);
  const hitbox = L.polyline(latlngs, {
    color: options.color, weight: HITBOX_WEIGHT, opacity: 0, interactive: true
  }).addTo(map);
  bindLivePopup(hitbox, popupContent, { autoPan: true });
  return [visible, hitbox];
}

map.on('popupopen', (e) => {
  openPopupLayer = e.popup._source || null;
  openUnifiedPopupIfNeeded(e.popup, openPopupLayer);
  if (followMode) {
    followMode = false;
    localStorage.setItem(FOLLOW_KEY, '0');
    updateMapOrientation();
    updateFollowBtn();
  }
});

map.on('popupclose', (e) => {
  if (unifiedPopupState && unifiedPopupState.popup === e.popup) unifiedPopupState = null;
  openPopupLayer = null;
});
// === КОНЕЦ БЛОКА 19 ===

// === БЛОК 20: OFFSET ===
function computeOffset(P, A, B) {
  const R = 6371000;
  const lat0 = (A.lat + B.lat + P.lat) / 3;
  const lon0 = (A.lon + B.lon + P.lon) / 3;
  const cosLat0 = Math.cos(toRad(lat0));
  const proj = (pt) => ({
    x: R * toRad(pt.lon - lon0) * cosLat0,
    y: R * toRad(pt.lat - lat0)
  });
  const pA = proj(A);
  const pB = proj(B);
  const pP = proj(P);
  const dxAB = pB.x - pA.x, dyAB = pB.y - pA.y;
  const dxAP = pP.x - pA.x, dyAP = pP.y - pA.y;
  const lenAB2 = dxAB * dxAB + dyAB * dyAB;
  if (lenAB2 < 1) return null;
  const t = (dxAP * dxAB + dyAP * dyAB) / lenAB2;
  const hx = pA.x + t * dxAB;
  const hy = pA.y + t * dyAB;
  const lbu = Math.sqrt((pP.x - hx) ** 2 + (pP.y - hy) ** 2);
  const s_proj = Math.sqrt((hx - pA.x) ** 2 + (hy - pA.y) ** 2);
  const cross = dxAB * dyAP - dyAB * dxAP;
  const side = Math.abs(cross) < 1e-6 ? 'on' : (cross > 0 ? 'left' : 'right');
  return { lbu, s_proj, side, t };
}

function fmtDist(meters) {
  if (meters < 1000) return meters.toFixed(0) + ' м';
  return (meters / 1000).toFixed(2) + ' км';
}

function fmtOffset(P, A, B) {
  const off = computeOffset(P, A, B);
  if (!off) return null;
  let sideStr = '';
  if (off.side === 'left') sideStr = ' <span style="color:#c00">влево</span>';
  else if (off.side === 'right') sideStr = ' <span style="color:#c00">вправо</span>';
  else sideStr = ' <span style="color:#888">на линии</span>';
  let html = '<b>ЛБУ:</b> ' + fmtDist(off.lbu) + sideStr;
  let spNote = '';
  if (off.t < 0) spNote = ' <span style="color:#888">(до начала)</span>';
  else if (off.t > 1) spNote = ' <span style="color:#888">(за концом)</span>';
  html += '<br><b>Пройдено по линии:</b> ' + fmtDist(off.s_proj) + spNote;
  return html;
}
// === КОНЕЦ БЛОКА 20 ===

// === БЛОК 21: SPEED ===
function convertSpeed(mps) {
  if (mps === null || mps === undefined || isNaN(mps)) return null;
  return mps * SPEED_UNITS[rtSpeedUnit].factor;
}

function updateSpeedUnitLabel() {
  document.getElementById('speedUnitLabel').textContent = SPEED_UNITS[rtSpeedUnit].label;
  document.getElementById('speedHudUnit').textContent = SPEED_UNITS[rtSpeedUnit].label;
  document.getElementById('hudSpeedUnit').value = rtSpeedUnit;
}

function setSpeedUnit(unit) {
  if (!SPEED_UNITS[unit]) return;
  rtSpeedUnit = unit;
  localStorage.setItem(SPEED_UNIT_KEY, rtSpeedUnit);
  updateSpeedUnitLabel();
  updateRTUI();
}

function cycleSpeedUnit() {
  const idx = SPEED_UNITS_ORDER.indexOf(rtSpeedUnit);
  setSpeedUnit(SPEED_UNITS_ORDER[(idx + 1) % SPEED_UNITS_ORDER.length]);
}
// === КОНЕЦ БЛОКА 21 ===

// === БЛОК 22: FOLLOW ===
const FOLLOW_ORIENTATION_KEY='naebacia_follow_orientation_v1';
let followMode = localStorage.getItem(FOLLOW_KEY) !== '0';
let followOrientation=localStorage.getItem(FOLLOW_ORIENTATION_KEY)==='track'?'track':'north';
const mapRotationAvailable=typeof map.setBearing==='function' && typeof map.getBearing==='function';
function mapBearing(){return mapRotationAvailable?map.getBearing():0;}
function getReliableTrackTrue(){
  if(!rtTracking||!rtCurrentPosition||(!simActive&&gpsQualityState().level!=='good'))return null;
  const cur=rtCurrentPosition;let speed=cur.speed;
  if(!Number.isFinite(speed)&&rtTrack.length>=2){
    const a=rtTrack[rtTrack.length-2],b=rtTrack[rtTrack.length-1];
    if(a.flightId===b.flightId&&b.t>a.t&&b.t-a.t<30000)speed=distance(a,b)/((b.t-a.t)/1000);
  }
  if(!simActive&&(!Number.isFinite(speed)||speed<8))return null; // GPS-путевой угол на малой скорости нестабилен.
  let heading=cur.heading;
  if(!Number.isFinite(heading)&&rtTrack.length>=2){
    const a=rtTrack[rtTrack.length-2],b=rtTrack[rtTrack.length-1];
    if(a.flightId===b.flightId&&b.t>a.t&&b.t-a.t<30000&&distance(a,b)>=25)heading=trueBearing(a,b);
  }
  return Number.isFinite(heading)?norm360(heading):null;
}
function updateMapOrientation(){
  if(!mapRotationAvailable)return;
  if(followMode&&followOrientation==='track'&&rtTracking&&currentTab==='rtnav'){
    const heading=getReliableTrackTrue();
    if(heading!==null&&typeof map.setHeading==='function'){
      map.setHeading(heading,{ease:.24,deadzone:.7});
    } else if(heading!==null){map.setBearing(-heading);}
    else if(typeof map.stopHeadingUp==='function')map.stopHeadingUp(); // Заморозка при неустойчивом GPS.
  } else {
    if(typeof map.stopHeadingUp==='function')map.stopHeadingUp();
    if(Math.abs(mapBearing())>.01)map.setBearing(0);
  }
}
function updatePlaneVisualRotation(){
  const bearing=mapBearing();
  for(const marker of [rtMarker,posMarker]){
    if(!marker||!Number.isFinite(marker._naebaciaCourseTrue))continue;
    const svg=marker.getElement?.()?.querySelector('svg');
    if(svg)svg.style.transform='rotate('+norm360(marker._naebaciaCourseTrue+bearing)+'deg)';
  }
}
if(mapRotationAvailable)map.on('rotate',()=>{updatePlaneVisualRotation();if(followMode&&currentTab==='rtnav')centerFollowedAircraft(false);});


function recenterAircraft(){
  const p=simActive&&simPoint?simPoint:getLiveGpsPosition();
  if(!p){showMapContextNotice('Нет свежей GPS/SIM позиции ВС');return;}
  map.panTo([p.lat,p.lon],{animate:true,duration:.4});
}
function isFollowOn() { return followMode; }

// Когда HSI открыт, центрирование приходится на свободную область НАД прибором,
// а не на геометрический центр всей карты, который скрыт панелью HSI.
function centerFollowedAircraft(animate = false) {
  if (!followMode || !rtTracking || currentTab !== 'rtnav' || !rtCurrentPosition || gpsQualityState().level==='red') return;
  const latlng = [rtCurrentPosition.lat, rtCurrentPosition.lon];
  const hsi = document.getElementById('hsiPanel');
  const z = map.getZoom();
  if (!hsi || hsi.classList.contains('hidden')) {
    map.setView(latlng, z, { animate });
    return;
  }

  const mapRect = document.getElementById('map').getBoundingClientRect();
  const hsiRect = hsi.getBoundingClientRect();
  const size = map.getSize();
  // Координата верхнего края HSI относительно контейнера карты.
  // Центр свободного пространства берём с запасом 14 px перед панелью.
  const freeHeight = Math.max(0, Math.min(size.y, hsiRect.top - mapRect.top - 14));
  const targetY = Math.max(20, Math.min(size.y - 20, freeHeight / 2));
  const targetX = size.x / 2;
  // Смещаем ЦЕНТР карты, а не маркер: вся геометрия Leaflet остаётся привязана к GPS.
  const aircraftPoint = map.project(latlng, z);
  // Сдвиг к центру свободного участка экрана учитывает текущий угол карты.
  const dx=size.x/2-targetX,dy=size.y/2-targetY;
  const rad=-mapBearing()*Math.PI/180;
  const rotated=L.point(dx*Math.cos(rad)-dy*Math.sin(rad),dx*Math.sin(rad)+dy*Math.cos(rad));
  const centerPoint=aircraftPoint.add(rotated);
  map.setView(map.unproject(centerPoint, z), z, { animate });
}

function toggleFollowMode() {
  closeFollowOptions();
  followMode = !followMode;
  localStorage.setItem(FOLLOW_KEY, followMode ? '1' : '0');
  updateMapOrientation();
  updateFollowBtn();
  if (followMode) centerFollowedAircraft(true);
}
function closeFollowOptions(){
  const menu=document.getElementById('followOptions');if(menu)menu.hidden=true;
  document.getElementById('followOptionsBtn')?.setAttribute('aria-expanded','false');
}
function toggleFollowOptions(event){
  if(event)event.stopPropagation();
  const menu=document.getElementById('followOptions');
  menu.hidden=!menu.hidden;
  document.getElementById('followOptionsBtn')?.setAttribute('aria-expanded',String(!menu.hidden));
}
function setFollowOrientation(mode){
  if(mode!=='north'&&mode!=='track')return;
  if(mode==='track'&&!mapRotationAvailable){alert('Вращение карты недоступно: не загрузилось расширение Leaflet. Север сверху продолжит работать.');return;}
  followOrientation=mode;followMode=true;
  try {localStorage.setItem(FOLLOW_ORIENTATION_KEY,mode);localStorage.setItem(FOLLOW_KEY,'1');}catch(e){}
  closeFollowOptions();updateMapOrientation();updateFollowBtn();centerFollowedAircraft(false);
}
document.addEventListener('pointerdown',e=>{
  if(!document.getElementById('followControl')?.contains(e.target))closeFollowOptions();
});

function updateFollowBtn() {
  const btn = document.getElementById('followBtn');
  const icon = document.getElementById('followBtnIcon');
  if (!btn || !icon) return;
  if (followMode) {
    btn.classList.add('active');
    btn.classList.remove('inactive');
    icon.textContent = followOrientation==='track' ? '✈️' : '🎯';
    btn.title = 'Следование: '+(followOrientation==='track'?'курс сверху':'север сверху')+' (нажмите — свободно)';
  } else {
    btn.classList.remove('active');
    btn.classList.add('inactive');
    icon.textContent = '✋';
    btn.title = 'Свободный режим (нажмите — следить за позицией)';
  }
  btn.setAttribute('aria-label',btn.title);
  document.getElementById('followNorthOption')?.classList.toggle('selected',followOrientation==='north');
  document.getElementById('followTrackOption')?.classList.toggle('selected',followOrientation==='track');
  if(document.getElementById('followTrackOption')){
    document.getElementById('followTrackOption').disabled=!mapRotationAvailable;
    document.getElementById('followTrackOption').title=mapRotationAvailable?'':'Не загружено расширение вращения карты';
  }
}
// === КОНЕЦ БЛОКА 22 ===

// === БЛОК 23: HUD ===
function setHudHeadingVisible(show) {
  document.getElementById('hudShowHeading').checked = !!show;
  document.getElementById('speedHudHeading').hidden = !show;
  try { localStorage.setItem(HUD_HEADING_KEY, show ? '1' : '0'); } catch (e) {}
  updateHudHeading();
}
function updateHudHeading() {
  const el = document.getElementById('speedHudHeading');
  if (!el || el.hidden) return;
  // ФМПУ показываем только при свежем GPS, чтобы не вводить в заблуждение.
  const good = rtTracking && rtCurrentPosition && gpsQualityState().level!=='red' &&
    Date.now() - rtCurrentPosition.t < GPS_STALE_SEC * 1000;
  const heading = good ? getGPSHeadingMag() : null;
  el.textContent = heading === null ? '—' : heading.toFixed(0) + '°';
}
function toggleHudSettings(event) {
  if (event) event.stopPropagation();
  const popup = document.getElementById('hudSettings');
  const nextOpen = popup.classList.contains('hidden');
  popup.classList.toggle('hidden', !nextOpen);
  document.getElementById('speedHud').setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
}
function hideHudSettings() {
  document.getElementById('hudSettings').classList.add('hidden');
  document.getElementById('speedHud').setAttribute('aria-expanded', 'false');
}
document.addEventListener('pointerdown', e => {
  if (!document.getElementById('hudSettings').contains(e.target) &&
      !document.getElementById('speedHud').contains(e.target)) hideHudSettings();
});

function updateSpeedHudVisibility() {
  const hud = document.getElementById('hudContainer');
  if (currentTab !== 'place' && rtTracking) {
    hud.classList.remove('hidden');
    updateFollowBtn();
  } else {
    hud.classList.add('hidden');
    hideHudSettings();
  }
  const hsi=document.getElementById('hsiPanel');
  if(hsi)hsi.classList.toggle('no-hud',hud.classList.contains('hidden'));
}

map.on('dragstart', () => {
  if (followMode && currentTab === 'rtnav') {
    followMode = false;
    localStorage.setItem(FOLLOW_KEY, '0');
    updateMapOrientation();
    updateFollowBtn();
  }
});
// === КОНЕЦ БЛОКА 23 ===

// === БЛОК 24: ICONS ===
const AIRCRAFT_SKIN_KEY='naebacia_aircraft_skin_vi';
let aircraftSkin=localStorage.getItem(AIRCRAFT_SKIN_KEY)||'standard';
if(aircraftSkin==='tushka')aircraftSkin='liner';
if(!window.NAEBACIA_SKINS.skins[aircraftSkin])aircraftSkin='standard';
function planeIconSvg(courseDeg, color) {
  return window.NAEBACIA_SKINS.svg(aircraftSkin,norm360(courseDeg+mapBearing()),color);
}
function changeAircraftSkin(id){
  if(!window.NAEBACIA_SKINS.skins[id])return;
  aircraftSkin=id;
  try{localStorage.setItem(AIRCRAFT_SKIN_KEY,id);}catch(e){}
  updateAircraftSkinUI();
  renderTrack();renderRTMarker();updatePlaneVisualRotation();
}
function updateAircraftSkinUI(){
  const gallery=document.getElementById('aircraftSkinGallery');
  if(!gallery)return;
  if(!gallery.childElementCount){
    for(const id of window.NAEBACIA_SKINS.ids){
      const skin=window.NAEBACIA_SKINS.skins[id];
      const button=document.createElement('button');
      button.type='button';button.className='aircraft-skin-option';
      button.dataset.skin=id;button.title=skin.label;
      button.setAttribute('aria-label',skin.label);
      button.innerHTML=window.NAEBACIA_SKINS.svg(id,0,'#08c');
      button.addEventListener('click',()=>changeAircraftSkin(id));
      gallery.appendChild(button);
    }
  }
  gallery.querySelectorAll('[data-skin]').forEach(button=>{
    const selected=button.dataset.skin===aircraftSkin;
    button.classList.toggle('selected',selected);
    button.setAttribute('aria-pressed',String(selected));
  });
}

function planeIcon(c) { return L.divIcon({ className: '', html: planeIconSvg(c, '#2a7'), iconSize: [52, 52], iconAnchor: [26, 26] }); }
function planeIconBlue(c) { return L.divIcon({ className: '', html: planeIconSvg(c, '#08c'), iconSize: [52, 52], iconAnchor: [26, 26] }); }

function dotIcon(color) {
  const c = color || '#2a7';
  return L.divIcon({
    className: '',
    html: '<div style="width:44px;height:44px;display:flex;align-items:center;justify-content:center;">' +
          '<div style="background:' + c + ';border-radius:50%;width:10px;height:10px;border:2px solid white;box-shadow:0 0 3px #000;pointer-events:none;"></div>' +
          '</div>',
    iconSize: [44, 44], iconAnchor: [22, 22]
  });
}
function routeDotIcon(color) {
  return L.divIcon({
    className: '',
    html: '<div style="width:44px;height:44px;display:flex;align-items:center;justify-content:center;">' +
          '<div style="background:' + color + ';border-radius:50%;width:8px;height:8px;border:1.5px solid white;box-shadow:0 0 3px rgba(0,0,0,0.5);pointer-events:none;"></div>' +
          '</div>',
    iconSize: [44, 44], iconAnchor: [22, 22]
  });
}
function gpsIcon() {
  return L.divIcon({
    className: '',
    html: '<div style="position:relative;width:44px;height:44px;">' +
          '<div style="position:absolute;left:9px;top:9px;width:26px;height:26px;background:rgba(0,136,204,0.3);border-radius:50%;"></div>' +
          '<div style="position:absolute;left:16px;top:16px;width:12px;height:12px;background:#08c;border:2px solid white;border-radius:50%;box-shadow:0 0 4px rgba(0,0,0,0.6);"></div>' +
          '</div>',
    iconSize: [44, 44], iconAnchor: [22, 22]
  });
}
function rtStartIcon() {
  return L.divIcon({
    className: '',
    html: '<div style="width:14px;height:14px;background:#08c;border:2px solid white;border-radius:50%;box-shadow:0 0 4px rgba(0,0,0,0.6);"></div>',
    iconSize: [14, 14], iconAnchor: [7, 7]
  });
}
function targetIcon() {
  return L.divIcon({
    className: '',
    html: '<div style="position:relative;width:32px;height:32px;">' +
          '<div style="position:absolute;left:0;top:0;width:32px;height:32px;border:2px solid #e67e22;border-radius:50%;box-shadow:0 0 6px rgba(0,0,0,0.4);"></div>' +
          '<div style="position:absolute;left:11px;top:11px;width:10px;height:10px;background:#e67e22;border-radius:50%;border:2px solid white;"></div>' +
          '</div>',
    iconSize: [32, 32], iconAnchor: [16, 16]
  });
}
function turnIcon(color) {
  return L.divIcon({
    className: '',
    html: '<div style="width:22px;height:22px;background:' + color + ';border:2px solid white;border-radius:50%;' +
          'box-shadow:0 0 4px rgba(0,0,0,0.6);"></div>',
    iconSize: [22, 22], iconAnchor: [11, 11]
  });
}
// === КОНЕЦ БЛОКА 24 ===

// === БЛОК 25: POSITION ===
const POSITION_MODE_KEY='naebacia_position_mode_v1';
const MANUAL_POSITION_KEY='naebacia_manual_position_v1';
const LAST_GOOD_GPS_KEY='naebacia_last_good_gps_v1';
let positionMode=['auto','gps','last','map','coords','nrt'].includes(localStorage.getItem(POSITION_MODE_KEY)) ? localStorage.getItem(POSITION_MODE_KEY) : 'auto';
function storedPoint(key){
  try{const p=JSON.parse(localStorage.getItem(key)||'null');
    return p&&Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lon)&&Math.abs(p.lon)<=180&&Number.isFinite(p.t)?p:null;
  }catch(e){return null;}
}
// Отдельно помним каждую ручную точку, чтобы переключение источника не стирало прежнюю.
function restoreManualPositions(){
  try{
    const raw=JSON.parse(localStorage.getItem(MANUAL_POSITION_KEY)||'null');
    if(raw && typeof raw==='object'){
      if(raw.kind && ['map','coords','nrt'].includes(raw.kind))return {[raw.kind]:raw};
      const result={};
      for(const kind of ['map','coords','nrt']){
        const p=raw[kind];
        if(p&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Number.isFinite(p.t)&&
           Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180)result[kind]={lat:p.lat,lon:p.lon,t:p.t,kind};
      }
      return result;
    }
  }catch(e){}
  return {};
}
let manualPositions=restoreManualPositions();
let lastGoodGps=storedPoint(LAST_GOOD_GPS_KEY);
let lastCalculatedNRT=null;
let manualPositionPickMode=false;
let manualPositionMarker=null;
function acceptGoodGpsPoint(p){
  if(!p||!Number.isFinite(p.lat)||!Number.isFinite(p.lon)||!Number.isFinite(p.t)||
     !Number.isFinite(p.acc)||p.acc>GPS_REJECT_ACCURACY_M||p.acc<0)return;
  if(lastGoodGps && p.t<=lastGoodGps.t)return;
  lastGoodGps={lat:p.lat,lon:p.lon,t:p.t,acc:p.acc};
  try{localStorage.setItem(LAST_GOOD_GPS_KEY,JSON.stringify(lastGoodGps));}catch(e){}
  updateMyPositionUI();
}
function navaidGpsValid(p){return p&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&(!Number.isFinite(p.acc)||(p.acc>=0&&p.acc<=GPS_REJECT_ACCURACY_M));}
function getLastGpsPosition(){
  let last=lastGoodGps;
  const gpsTrack=trackGps.length?trackGps[trackGps.length-1]:null;
  if(gpsTrack&&Number.isFinite(gpsTrack.t)&&(!last||gpsTrack.t>last.t))last=gpsTrack;
  const rvSample=rtTrack.length?rtTrack[rtTrack.length-1]:null;
  if(rvSample&&Number.isFinite(rvSample.t)&&navaidGpsValid(rvSample)&&(!last||rvSample.t>last.t))last=rvSample;
  if(!simActive&&rtCurrentPosition&&!rtCurrentPosition.sim&&Number.isFinite(rtCurrentPosition.t)&&navaidGpsValid(rtCurrentPosition)&&(!last||rtCurrentPosition.t>last.t))last=rtCurrentPosition;
  return last?{lat:last.lat,lon:last.lon,t:last.t,acc:last.acc,source:'Последняя GPS-точка',sourceType:'last'}:null;
}
function getLiveGpsPosition(){
  if(simActive&&simPoint)return {...simPoint,source:'SIM · виртуальная позиция',sourceType:'sim'};
  const gps=getLastGpsPosition();
  if(!gps||!Number.isFinite(gps.t)||Date.now()-gps.t>GPS_STALE_SEC*1000||gps.t>Date.now()+3000)return null;
  if(Number.isFinite(gps.acc)&&gps.acc>GPS_REJECT_ACCURACY_M)return null;
  if(rtTracking && (gpsSignalIssue || gpsQualityState().level==='red'))return null;
  return {...gps,source:'GPS',sourceType:'gps'};
}
function getManualPositionFor(mode){
  const all=Object.values(manualPositions);
  const p=mode==='any'?all.sort((a,b)=>b.t-a.t)[0]:manualPositions[mode];
  if(!p)return null;
  const labels={map:'Точка с карты',coords:'Введённые координаты',nrt:'Расчёт по НРТС'};
  return {...p,source:labels[p.kind]||'Позиция вручную',sourceType:p.kind};
}
function getCurrentPosition(){
  if(simActive&&simPoint)return {...simPoint,source:'SIM · виртуальный полёт',sourceType:'sim'};
  const live=getLiveGpsPosition(),last=getLastGpsPosition();
  const manual=getManualPositionFor('any');
  if(positionMode==='gps')return live;
  if(positionMode==='last')return last;
  if(['map','coords','nrt'].includes(positionMode))return getManualPositionFor(positionMode);
  // В AUTO: достоверный свежий GPS → более новая принятая вручную позиция → последний GPS.
  return live||(manual&&(!last||manual.t>last.t)?manual:null)||last||manual||null;
}
function positionSourceText(p){
  if(!p)return 'Нет сохранённого местоположения';
  let text=p.source;
  if(Number.isFinite(p.t)){
    const age=Math.max(0,Math.floor((Date.now()-p.t)/1000));
    text+=' · '+(age<60?age+' с назад':age<3600?Math.floor(age/60)+' мин назад':Math.floor(age/3600)+' ч назад');
  }
  if(p.sourceType==='sim')text+=' · учебная симуляция';
  else if(p.sourceType!=='gps')text+=' · расчётная/устаревшая позиция';
  return text;
}
function updateMyPositionUI(){
  const el=document.getElementById('positionSummary');
  const modeLabel=document.getElementById('positionCurrentMode');
  if(!el||!modeLabel)return;
  const names={auto:'Авто',gps:'GPS',last:'Последняя GPS',map:'С карты',coords:'Вручную',nrt:'По НРТС'};
  modeLabel.textContent=names[positionMode]||'Авто';
  const p=getCurrentPosition();
  el.textContent=(positionMode==='auto'?'Авто · сейчас: ':'Источник: ')+positionSourceText(p);
  el.classList.toggle('position-uncertain',!p||!['gps','sim'].includes(p.sourceType));
  document.querySelectorAll('input[name="positionSource"]').forEach(r=>r.checked=r.value===positionMode);
  updateManualPositionMarker();
}
function toggleMyPositionDetails(){
  const p=document.getElementById('myPositionDetails');if(!p)return;
  p.hidden=!p.hidden;
  document.getElementById('myPositionToggle').setAttribute('aria-expanded',String(!p.hidden));
  document.getElementById('positionToggleArrow').textContent=p.hidden?'▾':'▴';
  updateMyPositionUI();
}
function setPositionMode(mode){
  if(!['auto','gps','last','map','coords','nrt'].includes(mode))return;
  positionMode=mode;try{localStorage.setItem(POSITION_MODE_KEY,mode);}catch(e){}
  refreshPositionConsumers();
}
function refreshPositionConsumers(){
  updateMyPositionUI();updateNavUI();updateRTUI();refreshHSIPanel();refreshOpenPopup();
}
function updateManualPositionMarker(){
  const p=getCurrentPosition();
  const manual=!!p&&['map','coords','nrt'].includes(p.sourceType);
  if(manualPositionMarker){
    if(manual && manualPositionMarker._positionKind===p.sourceType &&
       manualPositionMarker.getLatLng().lat===p.lat && manualPositionMarker.getLatLng().lng===p.lon)return;
    map.removeLayer(manualPositionMarker);manualPositionMarker=null;
  }
  if(!manual)return;
  const icon=L.divIcon({className:'',html:'<div style="background:#ffe047;border:2px dashed #242424;border-radius:50%;width:19px;height:19px;box-shadow:0 0 0 3px #ffffffcc;text-align:center;line-height:19px;color:#242424;font-size:13px">⌖</div>',iconSize:[23,23],iconAnchor:[11,11]});
  manualPositionMarker=L.marker([p.lat,p.lon],{icon,zIndexOffset:1100,interactive:false}).addTo(map);
  manualPositionMarker._positionKind=p.sourceType;
}
function acceptManualPosition(lat,lon,kind){
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180||!['map','coords','nrt'].includes(kind))return false;
  const newestManualT=Math.max(0,...Object.values(manualPositions).map(p=>p.t||0));
  manualPositions[kind]={lat,lon,t:Math.max(Date.now(),newestManualT+1),kind};
  try{localStorage.setItem(MANUAL_POSITION_KEY,JSON.stringify(manualPositions));}catch(e){}
  setPositionMode(kind);
  return true;
}
function naebaciaSetPopupOwnPosition(lat,lon){
  if(acceptManualPosition(lat,lon,'map')){
    map.closePopup();showMapContextNotice('📍 Моё место задано вручную. Навигация считает от выбранной точки.');
  }
}
function beginMapPositionPick(){
  manualPositionPickMode=true;
  showMapContextNotice('✋ Коснись карты, чтобы задать расчётное место ВС');
  const panel=document.getElementById('panel');
  if(panel && !panel.classList.contains('hidden'))togglePanel();
}
function parseCoordinateInput(value,isLat){
  const s=String(value||'').trim().replace(/,/g,'.');
  const negative=/[SWЮЗ]/i.test(s)||(/^\s*-/.test(s));
  const nums=s.match(/\d+(?:\.\d+)?/g);
  if(!nums||nums.length<1||nums.length>3)return NaN;
  const n=nums.map(Number);
  if(n.length>=2 && (n[1]>=60 || (n.length===3&&n[2]>=60)))return NaN;
  const result=(n[0]+(n[1]||0)/60+(n[2]||0)/3600)*(negative?-1:1);
  return result<= (isLat?90:180)&&result>=-(isLat?90:180)?result:NaN;
}
function acceptManualCoords(){
  const lat=parseCoordinateInput(document.getElementById('ownLat').value,true);
  const lon=parseCoordinateInput(document.getElementById('ownLon').value,false);
  if(!acceptManualPosition(lat,lon,'coords')){
    alert('Введите широту и долготу: например 51.1000 и 46.7000 или 51 06.0 и 46 42.0');return;
  }
  showMapContextNotice('📍 Расчётное место ВС задано по координатам');
}
function acceptNrtPosition(){
  if(!lastCalculatedNRT)return;
  if(acceptManualPosition(lastCalculatedNRT.lat,lastCalculatedNRT.lon,'nrt'))
    showMapContextNotice('📡 Расчёт по НРТС принят как моё место');
}
// === КОНЕЦ БЛОКА 25 ===
// === КОНЕЦ БЛОКА 25 ===

// === БЛОК 26: STATION POPUPS, ОБЩАЯ БИБЛИОТЕКА НРТС ===
const NAVAID_WORK_KEY='naebacia_work_navaids_v1';
const NAVAID_MAP_ALL_KEY='naebacia_enr_map_visible_v1';
let navaidCatalogVisibleOnMap=true;
try { navaidCatalogVisibleOnMap=localStorage.getItem(NAVAID_MAP_ALL_KEY)!=='0'; } catch(e) {}
let navaidLibraryLimit=80;
let navaidRefreshPresses=[];
// Фикс АИП: переносим старые сохранённые ID на тот же физический маяк (по позывному).
// Идентификаторы AD 2.19 прежние; миграция применяется только к доревизионным спискам.
const NAVAID_CATALOG_REVISION='aip-2026-11-22';
const NAVAID_ID_MIGRATION=Object.freeze({
  'pulkovo-dprm-10l':'pulkovo-dprm-10r', // ПК
  'pulkovo-bprm-10l':'pulkovo-bprm-10r', // К
  'pulkovo-dprm-10r':'pulkovo-dprm-10l', // ПУ
  'pulkovo-bprm-10r':'pulkovo-bprm-10l', // У
  'pulkovo-bprm-28l':'pulkovo-dprm-28r', // ПЛ (не О)
  'lipetsk-bprm-15':'lipetsk-oprm-15',   // Д
  'lipetsk-bprm-33':'lipetsk-oprm-33'    // И
});
const NAVAID_COLORS=['#2473b6','#e35050','#ef9c20','#20956c','#8e5bd8','#d26195','#45a0a0'];
let navaidCatalog=[];
let navaidWorkIds=[];
let navaidLastRefreshAt=0;
let navaidSpotlightId=null;
let navaidEnrImportStatus='Каталог ENR 4.1 не загружен';
function navaidHasCoordinates(a){return a && Number.isFinite(a.lat)&&Number.isFinite(a.lon)&&Math.abs(a.lat)<=90&&Math.abs(a.lon)<=180;}
function navaidFormatFrequency(a){return a.frequency||(Number.isFinite(a.frequencyKHz)?a.frequencyKHz+' кГц':Number.isFinite(a.frequencyMHz)?a.frequencyMHz.toFixed(2)+' МГц':'Частота не указана');}
function navaidIsVor(a){return !!a&&(a.type==='VOR'||a.type==='VOR/DME'||a.type==='DVOR/DME'||a.type==='DVOR');}
function navaidIsDmeOnly(a){return !!a&&a.type==='DME';}
function navaidTypeLabel(a){
  if(navaidIsDmeOnly(a))return 'DME (только дальность)';
  if(navaidIsVor(a))return (a.sourceType==='DVORDME'||a.sourceType==='DVOR+DME')?'DVOR/DME':a.sourceType==='DVOR'?'DVOR':'VOR/DME';
  return 'ОПРС / NDB';
}
function makeLibraryEntry(a,region){
  const type=navaidIsDmeOnly(a)?'DME':navaidIsVor(a)?'VOR':'NDB';
  return {...a,region:a.region||region,frequency:navaidFormatFrequency(a),type,
    color:type==='VOR'?'#9b66e6':type==='DME'?'#577e82':'#2779ae'};
}
function navaidNumberFrequency(a){
  if(Number.isFinite(a.frequencyKHz))return a.frequencyKHz;
  if(Number.isFinite(a.frequencyMHz))return a.frequencyMHz;
  const m=String(a.frequency||'').replace(',','.').match(/[0-9]+(?:\.[0-9]+)?/);
  return m?Number(m[0]):NaN;
}
function navaidSamePhysicalAid(a,b){
  if(!navaidHasCoordinates(a)||!navaidHasCoordinates(b)||a.type!==b.type)return false;
  const fa=navaidNumberFrequency(a),fb=navaidNumberFrequency(b);
  if(!Number.isFinite(fa)||!Number.isFinite(fb)||Math.abs(fa-fb)>0.02)return false;
  if(distance(a,b)>1200)return false;
  // Совпадение географического положения и частоты: пользовательский ID из AD имеет приоритет.
  // На одной частоте могут работать разные средства рядом; требуется также совпадение позывного
  // или очень близкое (<100 м) положение антенны.
  const idA=String(a.ident||'').toUpperCase().split(/[\s\/]+/).filter(Boolean);
  const idB=String(b.ident||'').toUpperCase().split(/[\s\/]+/).filter(Boolean);
  return idA.some(x=>idB.includes(x))||distance(a,b)<100;
}
function mergeEnr41Catalog(existing){
  const feed=window.NAEBACIA_ENR41;
  if(!feed||feed.format!=='naebacia-navaids-enr41'||!Array.isArray(feed.records)||feed.records.length<300){
    navaidEnrImportStatus='ENR 4.1 недоступен; используются прежние НРТС';
    return existing;
  }
  const merged=new Map(existing.map(a=>[a.id,a]));
  let added=0,linked=0;
  for(const raw of feed.records){
    if(!raw||typeof raw.id!=='string'||!/^[a-z0-9-]+$/.test(raw.id)||
      !['NDB','VOR','DME'].includes(raw.type)||!navaidHasCoordinates(raw))continue;
    const a=makeLibraryEntry({...raw,catalogSource:'ENR4.1',region:'АИП России · ENR 4.1'},'АИП России · ENR 4.1');
    const old=existing.find(other=>navaidSamePhysicalAid(other,a));
    if(old){
      // Дополняем справочные метаданные, но не меняем ID или точные координаты аэродромных средств.
      old.enr41Id=a.id;
      old.enr41SourcePage=a.sourcePage;
      old.enr41Hours=a.hoursOfOperation;
      linked++;
    } else if(!merged.has(a.id)){
      merged.set(a.id,a);added++;
    }
  }
  navaidEnrImportStatus='ENR 4.1: '+feed.records.length+' записей; '+added+' добавлено, '+linked+' сопоставлено с аэродромной базой';
  return Array.from(merged.values());
}
function loadNavaidCatalog(){
  const regions=[ACTIVE_PROFILE];
  for(const id of ['naebaciaEmbeddedSaintPetersburg','naebaciaEmbeddedLipetsk','naebaciaEmbeddedSasovo','naebaciaEmbeddedUlyanovsk','naebaciaEmbeddedBuguruslan']){
    const el=document.getElementById(id);
    if(!el)continue;
    try{regions.push(JSON.parse(el.textContent));}catch(e){console.warn('Регион НРТС:',id,e);}
  }
  const byId=new Map();
  for(const region of regions){
    for(const aid of (Array.isArray(region.navigationAids)?region.navigationAids:[])){
      if(!aid||typeof aid.id!=='string'||!/^[a-z0-9-]+$/.test(aid.id)||byId.has(aid.id))continue;
      byId.set(aid.id,makeLibraryEntry(aid,region.name));
    }
  }
  // Липецк: старые DD и IT (815 кГц) более не существуют, исключаем из НРТС.
  for(const oldId of ['lipetsk-dprm-15','lipetsk-dprm-33'])byId.delete(oldId);
  navaidCatalog=mergeEnr41Catalog(Array.from(byId.values()));
  let saved=null;
  try{saved=JSON.parse(localStorage.getItem(NAVAID_WORK_KEY)||'null');}catch(e){}
  if(saved && saved.version===1 && Array.isArray(saved.ids)){
    const valid=new Set(navaidCatalog.map(a=>a.id));
    const ids=saved.catalogRevision===NAVAID_CATALOG_REVISION ? saved.ids :
      saved.ids.map(id=>NAVAID_ID_MIGRATION[id]||id);
    navaidWorkIds=[...new Set(ids.filter(id=>typeof id==='string'&&valid.has(id)))];
    if(saved.catalogRevision!==NAVAID_CATALOG_REVISION)saveNavaidWork();
  }else{
    // Сохраняем начальную пятёрку из v1.61 (не пересчитываем список без нажатия кнопки).
    navaidWorkIds=navaidCatalog.filter(a=>a.region===ACTIVE_PROFILE.name).map(a=>a.id).slice(0,5);
    saveNavaidWork();
  }
  syncWorkingNavaids(false);
  const mapToggle=document.getElementById('toggleCatalogNavaids');
  if(mapToggle)mapToggle.checked=navaidCatalogVisibleOnMap;
  renderNavaidMarkers();
}
function saveNavaidWork(){
  try{localStorage.setItem(NAVAID_WORK_KEY,JSON.stringify({version:1,catalogRevision:NAVAID_CATALOG_REVISION,ids:navaidWorkIds}));}catch(e){console.warn('Рабочие НРТС не сохранены',e);}
}
function navaidSvg(type){
  if(type==='DME')return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" aria-hidden="true"><rect x="6" y="6" width="28" height="28" rx="3" fill="white" stroke="#3659a4" stroke-width="2.8"/><circle cx="20" cy="20" r="7.5" fill="none" stroke="#3659a4" stroke-width="2.3"/><circle cx="20" cy="20" r="2.3" fill="#3659a4"/></svg>';
  if(type==='VOR')return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" aria-hidden="true"><rect x="5" y="5" width="30" height="30" fill="white" stroke="#3659a4" stroke-width="2.8"/><polygon points="20,9 29.5,14.5 29.5,25.5 20,31 10.5,25.5 10.5,14.5" fill="white" stroke="#3659a4" stroke-width="2.8"/><circle cx="20" cy="20" r="2.6" fill="#3659a4"/></svg>';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="13" fill="none" stroke="#3659a4" stroke-width="3.2" stroke-linecap="round" stroke-dasharray="1 6.3"/><circle cx="20" cy="20" r="8" fill="none" stroke="#3659a4" stroke-width="2.8" stroke-linecap="round" stroke-dasharray="1 4"/><circle cx="20" cy="20" r="2.5" fill="#3659a4"/></svg>';
}
function setCatalogMapVisible(visible){
  navaidCatalogVisibleOnMap=!!visible;
  try{localStorage.setItem(NAVAID_MAP_ALL_KEY,visible?'1':'0');}catch(e){}
  renderNavaidMarkers();
}
function renderNavaidMarkers(){
  const previous=new Map(navaidMapMarkers.map(m=>[m.naebaciaNavaidId,m]));
  const zoom=typeof map.getZoom==='function'?map.getZoom():0;
  const bounds=navaidCatalogVisibleOnMap&&zoom>=6&&typeof map.getBounds==='function'
    ?map.getBounds().pad(0.1):null;
  const selected=new Set(navaidWorkIds);
  if(navaidSpotlightId&&navaidCatalogVisibleOnMap)selected.add(navaidSpotlightId);
  // На общем масштабе не создаём сотни маркеров. При приближении показываем
  // все маршрутные NDB/VOR внутри экрана (не DME-only); пользовательские — всегда.
  let nearby=bounds?navaidCatalog.filter(a=>a.catalogSource==='ENR4.1'&&
    navaidHasCoordinates(a)&&!navaidIsDmeOnly(a)&&
    bounds.contains([a.lat,a.lon])&&!selected.has(a.id)):[];
  const available=nearby.length;
  if(nearby.length>180){
    const center=map.getCenter();
    nearby=nearby.sort((a,b)=>distance(a,center)-distance(b,center)).slice(0,180);
  }
  const hint=document.getElementById('navaidMapHint');
  if(hint){
    hint.textContent=!navaidCatalogVisibleOnMap?'Показываются только выбранные маяки.':
      zoom<6?'Приблизьте карту до масштаба 6+, чтобы увидеть NDB/VOR из АИП.':
      'На карте: '+nearby.length+(available>180?' из '+available:'')+' дополнительных NDB/VOR в видимой области.';
  }
  const visible=navaidCatalog.filter(a=>navaidHasCoordinates(a)&&selected.has(a.id)).concat(nearby);
  const desired=new Set(visible.map(a=>a.id));
  for(const [id,marker] of previous)if(!desired.has(id)){map.removeLayer(marker);previous.delete(id);}
  navaidMapMarkers=[];
  visible.forEach(a=>{
    if(previous.has(a.id)){navaidMapMarkers.push(previous.get(a.id));return;}
    const icon=L.divIcon({className:'naebacia-navaid-icon',html:navaidSvg(a.type),iconSize:[32,32],iconAnchor:[16,16],popupAnchor:[0,-12]});
    const m=L.marker([a.lat,a.lon],{icon,zIndexOffset:80}).addTo(map);
    m.naebaciaNavaidId=a.id;
    const render=()=>{
      const cur=getCurrentPosition();
      let label='<b>'+safeText(a.name)+'</b><br>'+safeText(navaidTypeLabel(a))+' · '+safeText(a.frequency);
      if(a.ident)label+='<br>Позывной: '+safeText(a.ident);
      if(a.dmeChannel)label+='<br>Канал DME: '+safeText(a.dmeChannel);
      if(a.hoursOfOperation)label+='<br>Время работы (АИП): '+safeText(a.hoursOfOperation);
      if(cur)label+='<br>От '+safeText(cur.source)+': '+(distance(cur,a)/1000).toFixed(1)+' км по карте';
      if(a.catalogSource==='ENR4.1')label+='<br><small>Источник: ENR 4.1, стр. '+a.sourcePage+'; система '+safeText(a.coordinateSystem)+'.</small>';
      if(navaidIsDmeOnly(a))label+='<br><small>DME выдаёт наклонную дальность; расчёт по карте не является показанием приёмника DME.</small>';
      if(a.coordinateQuality)label+='<br><small>⚠ Координаты предварительные</small>';
      label+='<br><small>Проверяйте действующие AIRAC/NOTAM перед полётом.</small>';
      if(!navaidWorkIds.includes(a.id))label+='<br><button type="button" onclick="addWorkingNavaid(\''+a.id+'\')">＋ В рабочий список</button>';
      label+=routePopupAddControl(a.name,a.lat,a.lon);
      return label;
    };
    m.bindPopup(render);
    const kindTitle=(a.role==='DPRM'?'ДПРМ':a.role==='BPRM'?'БПРМ':'НРТС');
    registerUnifiedPopupItem(m,{kind:'navaid',title:kindTitle+' · '+a.name,
      lat:a.lat,lon:a.lon,render});
    navaidMapMarkers.push(m);
  });
}

function showNavaidOnMap(id){
  const a=navaidCatalog.find(x=>x.id===id);if(!navaidHasCoordinates(a))return;
  navaidSpotlightId=id;
  renderNavaidMarkers();
  const library=document.getElementById('navaidLibrary');if(library)library.hidden=true;
  if(map&&typeof map.setView==='function')map.setView([a.lat,a.lon],Math.max(9,map.getZoom()));
  const marker=navaidMapMarkers.find(m=>m.naebaciaNavaidId===id);
  if(marker&&typeof marker.openPopup==='function')marker.openPopup();
}
function buildStationPopup(idx){
  const a=PRESET[idx];if(!a)return '';
  let html='<b>'+safeText(a.name)+'</b><br>'+safeText(a.frequency);
  if(!navaidHasCoordinates(a))return html+'<br><small>Координаты не внесены — расчёт недоступен.</small>';
  html+='<br>'+ddToDM(a.lat,true)+' '+ddToDM(a.lon,false);
  const cur=getCurrentPosition();
  if(!cur)return html+'<br><small>Нет известной расчётной позиции.</small>';
  if(navaidIsDmeOnly(a))return html+'<hr><b>От '+safeText(cur.source)+':</b> '+(distance(cur,a)/1000).toFixed(1)+' км по карте<br><small>DME измеряет наклонную дальность; радиал и пеленг здесь не определяются.</small>'+freshnessWarning(cur);
  const decl=getDecl(), mpr=norm360(trueBearing(cur,a)-decl);
  html+='<hr><b>От '+safeText(cur.source)+':</b><br>МПР '+mpr.toFixed(0)+'° · '+(distance(cur,a)/1000).toFixed(1)+' км';
  return html+freshnessWarning(cur)+routePopupAddControl(a.name,a.lat,a.lon);
}
const navaidDirections=Object.create(null);
const navaidDistanceUnits=Object.create(null);
function stationDirection(a){return navaidDirections[a.id]||(navaidIsVor(a)?'from':'mpr');}
function stationDistanceKm(a,i){
  const el=document.getElementById('vorDist'+(i+1));if(!el)return null;
  const parsed=parseDistance(el.value.trim());
  return parsed===null?null:parsed*(navaidDistanceUnits[a.id]==='nm'?1.852:1);
}
function changeNavaidDirection(id,value){
  const a=PRESET.find(x=>x.id===id);if(!a)return;
  const old=stationDirection(a);
  if(old!==value){
    const input=document.getElementById('brg'+(PRESET.indexOf(a)+1));
    if(input&&input.value.trim()){
      const n=Number(input.value.trim().replace(',','.'));
      if(Number.isFinite(n))input.value=String(Number(norm360(n+180).toFixed(2)));
    }
  }
  navaidDirections[id]=value;
  const idx=PRESET.indexOf(a),label=document.getElementById('stationBrgLabel'+(idx+1));
  if(label)label.textContent=(navaidIsVor(a)?'Радиал':(value==='mps'?'МПС':'МПР'))+':';
  const button=document.getElementById('navaidMode'+(idx+1));
  if(button){button.textContent=navaidIsVor(a)?(value==='to'?'НА':'ОТ'):(value==='mps'?'МПС':'МПР');
    button.setAttribute('aria-label','Режим '+button.textContent+'. Нажмите для смены направления');}
  preview();
}
function changeNavaidDistanceUnit(id,value){
  const old=navaidDistanceUnits[id]||'km';if(old===value)return;
  const a=PRESET.find(x=>x.id===id);if(!a)return;
  const input=document.getElementById('vorDist'+(PRESET.indexOf(a)+1));
  if(input&&input.value.trim()){
    const n=parseDistance(input.value.trim());
    if(n!==null)input.value=String(Number((n*(old==='km'?1/1.852:1.852)).toFixed(3)));
  }
  navaidDistanceUnits[id]=value;
  const button=document.getElementById('navaidUnit'+(PRESET.indexOf(a)+1));
  if(button){button.textContent=value==='nm'?'NM':'км';button.setAttribute('aria-label','Единицы '+button.textContent+'. Нажмите для переключения');}
  preview();
}
function toggleNavaidDirection(id){
  const a=PRESET.find(x=>x.id===id);if(!a)return;
  const current=stationDirection(a);
  changeNavaidDirection(id,navaidIsVor(a)?(current==='to'?'from':'to'):(current==='mpr'?'mps':'mpr'));
}
function toggleNavaidDistanceUnit(id){
  changeNavaidDistanceUnit(id,(navaidDistanceUnits[id]||'km')==='km'?'nm':'km');
}
function stationBearingFromInput(a,mag){
  const mode=stationDirection(a);
  return norm360(mag+getDecl()+((navaidIsVor(a)?mode==='to':mode==='mpr')?180:0));
}
function stationBearingForGPS(a,gps){
  const radial=norm360(trueBearing(a,gps)-getDecl());
  return norm360(radial+((navaidIsVor(a)?stationDirection(a)==='to':stationDirection(a)==='mpr')?180:0));
}
function stationInputSnapshot(){
  const values={};
  PRESET.forEach((a,i)=>{
    values[a.id]={brg:document.getElementById('brg'+(i+1))?.value||'',dist:document.getElementById('vorDist'+(i+1))?.value||''};
  });
  return values;
}
function syncWorkingNavaids(keepInputs=true){
  const snapshot=keepInputs?stationInputSnapshot():{};
  PRESET=navaidWorkIds.map(id=>navaidCatalog.find(a=>a.id===id)).filter(Boolean);
  const box=document.getElementById('stationForms');if(!box)return;
  box.innerHTML=PRESET.map((a,i)=>{
    const vor=navaidIsVor(a),num=i+1,coords=navaidHasCoordinates(a),previous=snapshot[a.id]||{};
    let title='<div class="navaid-work-head"><span class="navaid-meta"><b>'+safeText(navaidTypeLabel(a))+' '+num+' · '+safeText(a.name)+'</b><small>'+safeText(a.frequency)+(a.ident?' · '+safeText(a.ident):'')+'</small></span><button type="button" title="Убрать только из рабочего списка" aria-label="Убрать '+safeText(a.name)+'" onclick="removeWorkingNavaid(\''+a.id+'\')">×</button></div>';
    if(!coords)return '<div class="oprs navaid-work-block" id="block'+num+'">'+title+'<div class="navaid-work-missing">⚠ Координаты ещё не внесены. Радионавигационные расчёты недоступны.</div></div>';
    if(navaidIsDmeOnly(a)){
      const cur=getCurrentPosition();
      const near=cur?(distance(cur,a)/1000).toFixed(1)+' км по карте':'нет известной позиции';
      return '<div class="oprs navaid-work-block" id="block'+num+'">'+title+
        '<div class="navaid-work-missing">DME-only · '+safeText(near)+'. Без радиала и МПР.<br><small>Фактическое показание DME (наклонная дальность) не моделируется.</small></div></div>';
    }
    const mode=stationDirection(a);
    const direction='<button type="button" class="navaid-cycle-button" id="navaidMode'+num+'" aria-label="Режим направления. Нажмите для смены" title="Переключить направление одним нажатием" onclick="toggleNavaidDirection(\''+a.id+'\')">'+(vor?(mode==='to'?'НА':'ОТ'):(mode==='mps'?'МПС':'МПР'))+'</button>';
    const input='<div class="row"><label id="stationBrgLabel'+num+'">'+(vor?'Радиал':(mode==='mps'?'МПС':'МПР'))+':</label> <input id="brg'+num+'" value="'+safeText(previous.brg||'')+'" placeholder="—" inputmode="numeric" oninput="preview()"> ° '+direction+'</div>';
    const unit=navaidDistanceUnits[a.id]||'km';
    const dme=vor&&a.sourceType!=='DVOR'?'<div class="row"><label>Дальность:</label> <input id="vorDist'+num+'" value="'+safeText(previous.dist||'')+'" placeholder="—" inputmode="decimal" oninput="preview()"> <button type="button" class="navaid-cycle-button" id="navaidUnit'+num+'" aria-label="Единицы дальности. Нажмите для переключения" title="км / морские мили — одним нажатием" onclick="toggleNavaidDistanceUnit(\''+a.id+'\')">'+(unit==='nm'?'NM':'км')+'</button></div>':'';
    return '<div class="oprs navaid-work-block'+(vor?' vor':'')+'" id="block'+num+'">'+title+input+dme+'<div class="calc-line" id="calc'+num+'"></div></div>';
  }).join('') || '<div class="hint">Список пуст. Добавьте маяки из библиотеки или нажмите «Обновить».</div>';
  document.getElementById('stationCount').textContent=PRESET.length+' в списке · '+navaidCatalog.length+' в библиотеке';
  preview();renderNavaidLibrary();
  if(document.getElementById('hsiObsReference')){document.getElementById('hsiObsReference').dataset.signature='';buildHSISelects();}
}
function addWorkingNavaid(id){
  if(navaidWorkIds.includes(id)||!navaidCatalog.some(a=>a.id===id))return;
  navaidWorkIds.push(id);saveNavaidWork();syncWorkingNavaids();renderNavaidMarkers();
  document.getElementById('stationUpdateHint').textContent='Добавлен маяк из библиотеки. Порядок останется прежним до «Обновить».';
  refreshOpenPopup();
}
function removeWorkingNavaid(id){
  navaidWorkIds=navaidWorkIds.filter(x=>x!==id);saveNavaidWork();syncWorkingNavaids();renderNavaidMarkers();
  document.getElementById('stationUpdateHint').textContent='Маяк удалён только из рабочего списка. В библиотеке он остался.';
}
function toggleNavaidLibrary(){
  const p=document.getElementById('navaidLibrary');p.hidden=!p.hidden;
  if(!p.hidden){navaidLibraryLimit=80;renderNavaidLibrary();}
}
function changeNavaidLibraryFilter(){navaidLibraryLimit=80;renderNavaidLibrary();}
function showMoreNavaids(){navaidLibraryLimit+=80;renderNavaidLibrary();}
function renderNavaidLibrary(){
  const el=document.getElementById('navaidLibraryList');if(!el)return;
  const filter=(document.getElementById('navaidSearch')?.value||'').trim().toLocaleLowerCase('ru');
  const typeFilter=document.getElementById('navaidTypeFilter')?.value||'all';
  const items=navaidCatalog.filter(a=>(typeFilter==='all'||
    (typeFilter==='NDB'&&!navaidIsVor(a)&&!navaidIsDmeOnly(a))||
    (typeFilter==='VOR'&&navaidIsVor(a))||
    (typeFilter==='DME'&&navaidIsDmeOnly(a)))&&
    [a.name,a.nameEn,a.ident,a.frequency,a.region,a.sourceType,a.type]
    .some(v=>String(v||'').toLocaleLowerCase('ru').includes(filter)));
  // Постраничная выдача: весь каталог доступен даже при пустом поисковом запросе.
  const shown=items.slice(0,navaidLibraryLimit);
  const hint=items.length>shown.length?'<button type="button" class="smallbtn" onclick="showMoreNavaids()">Показать ещё 80 (осталось '+(items.length-shown.length)+')</button>':'';
  el.innerHTML='<div class="hint">'+safeText(navaidEnrImportStatus)+' · найдено '+items.length+'</div>'+
    shown.map(a=>'<div class="navaid-library-item"><span class="navaid-meta"><b>'+safeText(a.name)+'</b><small>'+safeText(navaidTypeLabel(a))+' · '+safeText(a.frequency)+(a.ident?' · '+safeText(a.ident):'')+
    (a.hoursOfOperation?' · '+safeText(a.hoursOfOperation):'')+(navaidHasCoordinates(a)?'':' · ⚠ нет координат')+'</small></span>'+
    (navaidHasCoordinates(a)?'<button type="button" onclick="showNavaidOnMap(\''+a.id+'\')" title="Показать на карте">◎</button>':'')+
    (navaidWorkIds.includes(a.id)?'<small>✓ в списке</small>':'<button type="button" onclick="addWorkingNavaid(\''+a.id+'\')">+ Добавить</button>')+'</div>').join('')+
    (items.length?hint:'<div class="hint">Маяков не найдено.</div>');
}

function navaidDistanceSort(a,b,origin){
  const x=navaidHasCoordinates(a)?distance(origin,a):Infinity;
  const y=navaidHasCoordinates(b)?distance(origin,b):Infinity;
  return x-y;
}
function updateNearbyNavaids(){
  if(!document.getElementById('navaidRefreshOverlay').hidden)return;
  const pressAt=Date.now();
  navaidRefreshPresses=navaidRefreshPresses.filter(t=>pressAt-t<60000);
  navaidRefreshPresses.push(pressAt);
  if(navaidRefreshPresses.length>=20){
    navaidRefreshPresses=[];
    document.getElementById('navaidRefreshOverlay').hidden=false;
    document.getElementById('navaidRefreshCancel').focus();
    return;
  }
  const origin=getCurrentPosition()||{...KTA_POINT};
  const nearest=navaidCatalog.filter(a=>navaidHasCoordinates(a)&&!navaidIsDmeOnly(a)&&a.allowAutoNearest!==false&&a.operationalStatus!=='historical-unverified').sort((a,b)=>navaidDistanceSort(a,b,origin)).slice(0,5);
  const now=Date.now();
  const second=now-navaidLastRefreshAt<=10000;
  navaidLastRefreshAt=now;
  const before=new Set(navaidWorkIds);
  // Первое нажатие: сохранить все вручную добавленные и добрать до пяти, если нужно.
  // Второе за 10 с: включить отсутствующие маяки из ближайшей пятёрки.
  if(second){for(const a of nearest)if(!before.has(a.id))navaidWorkIds.push(a.id);}
  else if(navaidWorkIds.length<5){
    for(const a of nearest){if(navaidWorkIds.length>=5)break;if(!before.has(a.id)){navaidWorkIds.push(a.id);before.add(a.id);}}
  }
  const mapById=new Map(navaidCatalog.map(a=>[a.id,a]));
  navaidWorkIds.sort((x,y)=>navaidDistanceSort(mapById.get(x),mapById.get(y),origin));
  saveNavaidWork();syncWorkingNavaids();renderNavaidMarkers();
  document.getElementById('stationUpdateHint').textContent=(second?'Повторное обновление: добавлены отсутствующие из ближайшей пятёрки. ':'Обновлено: сортировка по дальности. ')+
    'Всего '+navaidWorkIds.length+' маяков. '+(!getCurrentPosition()?'Расчёт ближайших от КТА Красного Кута; нет позиции ВС. ':'')+
    (!second?'Нажмите ещё раз в течение 10 с для добавления ближайшей пятёрки.':'');
}
function closeNavaidRefreshDialog(){
  document.getElementById('navaidRefreshOverlay').hidden=true;
  navaidRefreshPresses=[];
}
// «Полностью обновить»: сбросить НАСТРОЙКИ, но не стирать пользовательские
// маршруты, GPS-треки и журнал РВ. Выбранные маяки и склонение — настройки.
async function performNavaidRefresh(full){
  const status=document.getElementById('navaidRefreshStatus');
  const dialog=document.getElementById('navaidRefreshOverlay');
  if(full && (rtTracking || simActive)){
    status.textContent='Сначала остановите РВ или симулятор, чтобы не потерять текущий полёт.';
    return;
  }
  if(!navigator.onLine){
    status.textContent='Для принудительного обновления нужна сеть. Проверьте подключение.';
    return;
  }
  for(const btn of dialog.querySelectorAll('button'))btn.disabled=true;
  status.textContent=full?'Сбрасываем настройки и кэш…':'Проверяем обновления…';
  try{
    if(full){
      const keep=new Set([FLIGHT_LOG_KEY,USER_ROUTES_KEY,TRACK_KEY,TRACK_GPS_KEY,RT_TRACK_KEY]);
      const keys=[];
      for(let i=0;i<localStorage.length;i++){
        const k=localStorage.key(i);
        if(k && /^(naebacia_|oprs_)/.test(k) && !keep.has(k))keys.push(k);
      }
      for(const k of keys)localStorage.removeItem(k);
      if('caches' in window){
        const names=await caches.keys();
        await Promise.all(names.filter(name=>name.startsWith('naebacia-')).map(name=>caches.delete(name)));
      }
    }
    if('serviceWorker' in navigator){
      const registration=await navigator.serviceWorker.getRegistration();
      if(registration){
        if(full)await registration.unregister();
        else await registration.update();
      }
    }
    const url=new URL(location.href);
    url.searchParams.set('naebaciaReload',String(Date.now()));
    location.replace(url.href);
  }catch(e){
    status.textContent='Не удалось завершить обновление: '+e.message;
    for(const btn of dialog.querySelectorAll('button'))btn.disabled=false;
  }
}
function loadPreset(){
  loadNavaidCatalog();
  map.on('moveend',()=>{if(!map._popup)renderNavaidMarkers();});
  map.on('popupclose',renderNavaidMarkers);
  const points=PRESET.filter(navaidHasCoordinates).slice(0,3).map(a=>[a.lat,a.lon]);
  if(points.length>=2)map.fitBounds(points,{padding:[60,60]});
}
// === КОНЕЦ БЛОКА 26: STATION POPUPS ===
// === КОНЕЦ БЛОКА 26: STATION POPUPS ===

// === БЛОК 27: ROUTES RENDER ===
// Поле U отображает выбранную единицу; расчёты всегда получают км/ч.
function getWindSpeedKmh() {
  const raw = document.getElementById('windSpd').value.trim().replace(',', '.');
  if (!raw) return NaN;
  const amount = Number(raw);
  if (!Number.isFinite(amount)) return NaN;
  return document.getElementById('windSpeedUnit').checked ? amount * 3.6 : amount;
}
function changeWindSpeedUnit() {
  const input = document.getElementById('windSpd');
  const current = Number(input.value.trim().replace(',', '.'));
  if (input.value.trim() && Number.isFinite(current)) {
    // При переводе в м/с делим на 3,6, обратно — умножаем.
    const converted = document.getElementById('windSpeedUnit').checked ? current / 3.6 : current * 3.6;
    input.value = String(Number(converted.toFixed(3)));
  }
  try { localStorage.setItem(WIND_SPEED_UNIT_KEY, document.getElementById('windSpeedUnit').checked ? 'ms' : 'kmh'); } catch (e) {}
  updateNavUI();
  updateRTUI();
  saveWindNavPreference();
  recordConfigurationEvent('wind-unit');
  refreshOpenPopup();
}

function dedupeRoutePoints(points, threshold = 20) {
  const unique = [];
  points.forEach((pt, idx) => {
    const hit = unique.find(u => distance(u.pt, pt) < threshold);
    if (hit) hit.indices.push(idx);
    else unique.push({ pt, indices: [idx] });
  });
  return unique;
}

function buildRouteSegmentPopup(routeKey, idx) {
  const route = ROUTES[routeKey];
  const A = route.points[idx];
  const B = route.points[(idx+1)%route.points.length];
  const segLen = distance(A, B) / 1000;
  const decl = getDecl();
  const zmpu = norm360(trueBearing(A, B) - decl);

  let html = '<b>' + route.name + '</b><br>';
  if(Number.isFinite(route.altitudeFt))html += '<small>Учебная высота по таблице: '+route.altitudeFt+' ft</small><br>';
  html += A.name + ' → ' + B.name + '<br>';
  html += 'Длина участка: <b>' + segLen.toFixed(2) + ' км</b><br>';
  html += '<b>ЗМПУ:</b> <span style="color:#2a7"><b>' + zmpu.toFixed(0) + '°</b></span>';

  const wdRaw = document.getElementById('windDir').value.trim();
  const wsRaw = document.getElementById('windSpd').value.trim();
  const asRaw = document.getElementById('airspeed').value.trim();
  const wd = wdRaw === '' ? NaN : parseFloat(wdRaw);
  const ws = getWindSpeedKmh();
  const as = asRaw === '' ? NaN : parseFloat(asRaw.replace(',', '.'));

  if (!isNaN(wd) && !isNaN(ws) && !isNaN(as) && as > 0) {
    let uv = norm360(zmpu - wd);
    if (uv > 180) uv -= 360;
    const sinUS = (ws / as) * Math.sin(toRad(uv));
    const clampedSin = Math.max(-1, Math.min(1, sinUS));
    const usDeg = toDeg(Math.asin(clampedSin));
    html += '<br><b>УСр:</b> ' + usDeg.toFixed(1) + '°';
    if (Math.abs(usDeg) > 0.5) {
      html += usDeg > 0
        ? ' <span style="color:#c00">вправо</span>'
        : ' <span style="color:#c00">влево</span>';
    }
    const mk = norm360(zmpu - usDeg);
    html += '<br><b>МК:</b> ' + mk.toFixed(0) + '°';
  }

  const cur = getCurrentPosition();
  if (cur) {
    const offHtml = fmtOffset(cur, A, B);
    if (offHtml) {
      html += '<hr style="margin:4px 0;border:0;border-top:1px solid #ddd">';
      html += offHtml;
    }
    html += freshnessWarning(cur);
  } else {
    html += '<hr style="margin:4px 0;border:0;border-top:1px solid #ddd">';
    html += '<span style="color:#888;font-size:11px">Нет текущего местоположения</span>';
  }
  return html;
}

function buildRoutePointPopup(routeKey, idx, allIndices) {
  const route = ROUTES[routeKey];
  const pt = route.points[idx];

  let html = '<b>' + route.name + '</b><br>';
  if(Number.isFinite(route.altitudeFt))html += '<small>Учебная высота по таблице: '+route.altitudeFt+' ft</small><br>';
  html += 'Точка ' + (idx + 1) + ': <b>' + pt.name + '</b>';

  if (allIndices && allIndices.length > 1) {
    const others = allIndices.slice(1).map(i => 'ППМ ' + (i + 1)).join(', ');
    html += '<br><span style="color:#888;font-size:11px">(также ' + others + ')</span>';
  }
  html += '<br>' + ddToDM(pt.lat, true) + ' ' + ddToDM(pt.lon, false);

  const cur = getCurrentPosition();
  if (cur) {
    const distKm = distance(cur, pt) / 1000;
    const decl = getDecl();
    const mpu = norm360(trueBearing(cur, pt) - decl);
    html += '<hr style="margin:4px 0;border:0;border-top:1px solid #ddd">';
    html += '<b>От текущего положения:</b><br>';
    html += 'Расстояние: <b>' + distKm.toFixed(2) + ' км</b><br>';
    html += 'МПУ: <b>' + mpu.toFixed(0) + '°</b>';

    const spdKmh = getCurrentSpeedKmh(pt);
    if (spdKmh !== null && spdKmh > 1) {
      const etaSec = (distKm / spdKmh) * 3600;
      const v = convertSpeed(spdKmh / 3.6);
      html += '<hr style="margin:4px 0;border:0;border-top:1px solid #ddd">';
      html += '<b>Скорость:</b> ' + v.toFixed(0) + ' ' + SPEED_UNITS[rtSpeedUnit].label;
      html += '<br><b>ETE:</b> ' + fmtDuration(etaSec);
      html += '<br><b>ETA:</b> <span style="color:#2a7"><b>' + fmtEtaAbs(etaSec) + '</b></span>';
    }
    html += freshnessWarning(cur);
  } else {
    html += '<br><span style="color:#888;font-size:11px">Нет текущего местоположения</span>';
  }
  return html+routePopupAddControl(pt.name,pt.lat,pt.lon);
}

function renderRoutes() {
  [...KRASNY_ROUTE_KEYS,...SASOVO_ROUTE_KEYS].forEach(key => {
    routeLayers[key].forEach(l => map.removeLayer(l));
    routeLayers[key] = [];
    const cb = document.getElementById('route' + key);
    if (!regionalKeyIsVisible(key)||!cb || !cb.checked) return;
    const route = ROUTES[key];

    for (let i = 0; i < route.points.length - 1; i++) {
      const A = route.points[i];
      const B = route.points[i + 1];
      const pair = makeClickableLine(
        [[A.lat, A.lon], [B.lat, B.lon]],
        { color: route.color, weight: 3, opacity: 0.75 },
        () => buildRouteSegmentPopup(key, i)
      );
      routeLayers[key].push(pair[0], pair[1]);
    }

    const uniquePoints = dedupeRoutePoints(route.points);
    uniquePoints.forEach(({ pt, indices }) => {
      const primaryIdx = indices[0];
      const m = L.marker([pt.lat, pt.lon], { icon: routeDotIcon(route.color) }).addTo(map);
      const render=()=>buildRoutePointPopup(key,primaryIdx,indices);
      bindLivePopup(m,render,{autoPan:true});
      registerUnifiedPopupItem(m,{kind:'route',routeKey:key,
        title:'ППМ '+key+' · '+pt.name,lat:pt.lat,lon:pt.lon,render});
      routeLayers[key].push(m);
    });
  });
  renderUserRoutes();
}
// === КОНЕЦ БЛОКА 27 ===

// === БЛОК 28: AREAS RENDER ===

function metersPerPixel(lat, zoom) {
  return 156543.03392 * Math.cos(toRad(lat)) / Math.pow(2, zoom);
}

function makeAreaLabel(lat, radiusM, color, num) {
  const mpp = metersPerPixel(lat, map.getZoom());
  const diamPx = (2 * radiusM) / mpp;
  const fontSize = Math.min(240, Math.max(14, Math.round(diamPx * 0.85)));
  const sizePx = Math.round(fontSize * 1.3);
  return L.divIcon({
    className: '',
    html: '<div style="' +
      'width:' + sizePx + 'px;height:' + sizePx + 'px;' +
      'display:flex;align-items:center;justify-content:center;' +
      'font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif;' +
      'font-size:' + fontSize + 'px;font-weight:800;line-height:1;' +
      'color:' + color + ';opacity:0.65;' +
      'pointer-events:none;user-select:none;' +
      'text-shadow:0 0 8px rgba(255,255,255,0.55);' +
    '">' + num + '</div>',
    iconSize: [sizePx, sizePx],
    iconAnchor: [sizePx / 2, sizePx / 2]
  });
}

function makeAreaDot() {
  return L.circleMarker([0, 0], {
    radius: 4, color: '#ffffff', weight: 1.5,
    fillColor: '#e01010', fillOpacity: 1, interactive: false
  });
}

function extractNum(id) {
  const m = id.match(/\d+/);
  return m ? m[0] : id;
}

function buildZonePopup(z) {
  let html = '<b>' + z.id + '</b> · ' + z.name;
  html += '<hr style="margin:4px 0;border:0;border-top:1px solid #ddd">';
  if(Number.isFinite(z.s))html += 'Удаление от КТА: <b>' + z.s + ' км</b><br>';
  if(Number.isFinite(z.zmpu))html += 'ЗМПУ в зону: <b>' + fmtZmpu(z.zmpu) + '</b>';
  if(Number.isFinite(z.radiusKm))html += 'Радиус: <b>' + z.radiusKm + ' км</b><br>Тип: '+safeText(z.kind)+'<br>';
  if(Array.isArray(z.approachVariants) && z.approachVariants.length){
    html += '<div style="margin-top:5px"><b>По схеме Сасово:</b><br>';
    for(const v of z.approachVariants){
      html += (z.approachVariants.length>1?'<small>'+safeText(v.label)+':</small> ':'')+
        'Удаление <b>'+safeText(v.distanceKm)+' км</b>'+
        (Number.isFinite(v.mpr)?' · МПР <b>'+fmtZmpu(v.mpr)+'</b>':'')+
        (Number.isFinite(v.mpu)?' · МПУ <b>'+fmtZmpu(v.mpu)+'</b>':'')+'<br>';
    }
    html += '<small>Табличные значения из присланной схемы; не измерение от текущей позиции ВС. Актуальность не проверена.</small></div>';
  }
  return html+routePopupAddControl(z.id+' '+z.name,z.lat,z.lon);
}

function buildSectorPopup(s) {
  let html = '<b>' + s.id + '</b> · ' + s.name;
  html += '<hr style="margin:4px 0;border:0;border-top:1px solid #ddd">';
  html += 'Удаление от ДПРМ: <b>' + s.s + ' км</b><br>';
  html += 'ЗМПУ в зону: <b>' + fmtZmpu(s.zmpu) + '</b>';
  return html+routePopupAddControl(s.id+' '+s.name,s.lat,s.lon);
}

function renderAreas() {
  // --- Зоны (ПЗ), R = 2,5 км ---
  areaLayers.zones.forEach(l => map.removeLayer(l));
  areaLayers.zones = [];
  const showPilot=document.getElementById('toggleZones')?.checked;
  const showInstrument=document.getElementById('toggleInstrumentZones')?.checked;
  if ((activeRegionChoice==='krasny-kut' && showPilot) ||
      (activeRegionChoice==='sasovo' && (showPilot || showInstrument))) {
    const visibleZones=activeRegionChoice==='sasovo'
      ? SASOVO_PROFILE.zones.filter(z=>z.kind==='пилотажная'?showPilot:z.kind==='полёты по приборам'?showInstrument:false)
      : ZONES;
    visibleZones.forEach(z => {
      const sasovoPilot=activeRegionChoice==='sasovo'&&z.kind==='пилотажная';
      const fill=activeRegionChoice==='sasovo'?(sasovoPilot?'#f0008b':'#cb1919'):'#dc3232';
      const circle = L.circle([z.lat, z.lon], {
        radius: (z.radiusKm||2.5)*1000, color: fill, weight: 2, opacity: 0.8,
        fillColor: fill, fillOpacity: 0.15
      }).addTo(map);
      bindLivePopup(circle, () => buildZonePopup(z), { autoPan: true });
      areaLayers.zones.push(circle);

      const dot = makeAreaDot();
      dot.setLatLng([z.lat, z.lon]).addTo(map);
      areaLayers.zones.push(dot);

      const label = L.marker([z.lat, z.lon], {
        icon: makeAreaLabel(z.lat, (z.radiusKm||2.5)*1000, '#ffc8c8', extractNum(z.id)),
        interactive: false, keyboard: false
      }).addTo(map);
      areaLayers.zones.push(label);
    });
  }

  // --- Сектора (ЗПП), R = 5 км ---
  areaLayers.sectors.forEach(l => map.removeLayer(l));
  areaLayers.sectors = [];
  if (activeRegionChoice==='krasny-kut' && document.getElementById('toggleSectors').checked) {
    SECTORS.forEach(s => {
      const circle = L.circle([s.lat, s.lon], {
        radius: 5000, color: '#3232dc', weight: 2, opacity: 0.8,
        fillColor: '#3232dc', fillOpacity: 0.15
      }).addTo(map);
      bindLivePopup(circle, () => buildSectorPopup(s), { autoPan: true });
      areaLayers.sectors.push(circle);

      const dot = makeAreaDot();
      dot.setLatLng([s.lat, s.lon]).addTo(map);
      areaLayers.sectors.push(dot);

      const label = L.marker([s.lat, s.lon], {
        icon: makeAreaLabel(s.lat, 5000, '#c8c8ff', extractNum(s.id)),
        interactive: false, keyboard: false
      }).addTo(map);
      areaLayers.sectors.push(label);
    });
  }
}

map.on('zoomend', () => {
  if (document.getElementById('toggleZones').checked ||
      document.getElementById('toggleInstrumentZones')?.checked ||
      document.getElementById('toggleSectors').checked) {
    renderAreas();
  }
});
// === КОНЕЦ БЛОКА 28 ===

// === БЛОК 28-B: CIRCLE RENDER ===

// Локальная плоская СК относительно КТА: x — восток, y — север (м)
function ktaCosLat() { return Math.cos(toRad(KTA_POINT.lat)); }

function toXYkta(p) {
  const R = 6371000;
  const c = ktaCosLat();
  return {
    x: toRad(p.lon - KTA_POINT.lon) * R * c,
    y: toRad(p.lat - KTA_POINT.lat) * R
  };
}
function fromXYkta(xy) {
  const R = 6371000;
  const c = ktaCosLat();
  return {
    lat: KTA_POINT.lat + toDeg(xy.y / R),
    lon: KTA_POINT.lon + toDeg(xy.x / (R * c))
  };
}
function dirVec(magDeg, decl) {
  const t = magDeg + decl;
  return { x: Math.sin(toRad(t)), y: Math.cos(toRad(t)) };
}
function advancePt(xy, magDeg, distM, decl) {
  const d = dirVec(magDeg, decl);
  return { x: xy.x + d.x * distM, y: xy.y + d.y * distM };
}
function bearingXY(from, to) {
  return norm360(toDeg(Math.atan2(to.x - from.x, to.y - from.y)));
}

// Поиск точки на луче, где МПР к targetXY = targetMpr
function findMprPoint(start, magDeg, targetMpr, targetXY, decl) {
  const dir = dirVec(magDeg, decl);
  const step = 25;
  const maxT = 60000;
  const mprAt = (t) => {
    const P = { x: start.x + dir.x * t, y: start.y + dir.y * t };
    return norm360(bearingXY(P, targetXY) - decl);
  };
  let prevDiff = norm180(mprAt(0) - targetMpr);
  for (let t = step; t <= maxT; t += step) {
    const diff = norm180(mprAt(t) - targetMpr);
    if (prevDiff * diff <= 0) {
      const frac = Math.abs(prevDiff) / (Math.abs(prevDiff) + Math.abs(diff));
      const tHit = t - step + frac * step;
      return { x: start.x + dir.x * tHit, y: start.y + dir.y * tHit, t: tHit };
    }
    prevDiff = diff;
  }
  return null;
}

function rayIntersectXY(p1, d1, p2, d2) {
  const denom = d1.x * d2.y - d1.y * d2.x;
  if (Math.abs(denom) < 1e-12) return null;
  const dx = p2.x - p1.x, dy = p2.y - p1.y;
  const t = (dx * d2.y - dy * d2.x) / denom;
  return { x: p1.x + t * d1.x, y: p1.y + t * d1.y, t };
}

function buildSmallCircleXY(decl) {
  const p0 = { x: 0, y: 0 };
  const p1 = advancePt(p0, 16,  3000, decl);
  const p2 = advancePt(p1, 286, 3000, decl);
  const p3 = advancePt(p2, 196, 6000, decl);
  const p4 = advancePt(p3, 106, 3000, decl);
  const p5 = advancePt(p4, 16,  3000, decl);
  // Замыкаем на КТА — независимо от накопленной погрешности
  return { points: [p0, p1, p2, p3, p4, p5, { x: 0, y: 0 }], turns: null };
}

function buildBigCircleXY(decl) {
  const DPRM_xy = toXYkta(DPRM_POINT);
  const p0 = { x: 0, y: 0 };
  const p1 = advancePt(p0, 16,  3000, decl);
  const p2 = advancePt(p1, 286, 3000, decl);

  // Б3: вдоль 196 mag до МПР ДПРМ = 057
  let p3 = findMprPoint(p2, 196, 57, DPRM_xy, decl);
  if (!p3) p3 = advancePt(p2, 196, 11000, decl); // fallback

  // Б4: вдоль 106 mag до пересечения с линией через КТА в направлении 196 mag
  let p4 = rayIntersectXY(p3, dirVec(106, decl), { x: 0, y: 0 }, dirVec(196, decl));
  if (!p4 || p4.t < 0) p4 = advancePt(p3, 106, 3000, decl); // fallback

  // Траверз ДПРМ на участке Б3 (МК 196°): КУР 270° = МПР 106°.
  // Находим ортогональную проекцию ДПРМ на линию p2 → p3.
  const downwindDir = dirVec(196, decl);
  const traverseDist = (DPRM_xy.x - p2.x) * downwindDir.x +
                       (DPRM_xy.y - p2.y) * downwindDir.y;
  const legLen = (p3.x - p2.x) * downwindDir.x +
                 (p3.y - p2.y) * downwindDir.y;
  const traverse = traverseDist >= 0 && traverseDist <= legLen
    ? { x: p2.x + downwindDir.x * traverseDist,
        y: p2.y + downwindDir.y * traverseDist }
    : null;

  // Б5: замыкаем в КТА. Фиолетовая точка МПР 029° не отображается.
  return {
    points: [p0, p1, p2, p3, p4, { x: 0, y: 0 }],
    turns: { p3, p4, traverse }
  };
}

// ВПП 20: сначала разворот маршрута 02 на 180° относительно КТА,
// затем зеркальное отражение относительно ОСИ ВПП, проходящей через КТА.
// Ось параллельна длинной стороне круга (Б3). Поэтому начальная/конечная
// точка остаётся на КТА, северная вытянутая часть сохраняется, а все четыре
// поворота становятся ПРАВЫМИ. Отражение относительно самой линии Б3
// сдвинуло бы КТА и привело к неверному началу/концу маршрута.
function buildBigCircle20XY(decl) {
  const circle02 = buildBigCircleXY(decl);
  const axis = dirVec(16, decl); // ось ВПП 02/20 через КТА
  const turnAndMirror = p => {
    if (!p) return null;
    // Центральная симметрия: (x, y) -> (-x, -y).
    const rx = -p.x, ry = -p.y;
    // Отражение относительно прямой через КТА с единичным вектором axis.
    const projection = rx * axis.x + ry * axis.y;
    return {
      x: 2 * projection * axis.x - rx,
      y: 2 * projection * axis.y - ry
    };
  };
  return {
    points: circle02.points.map(turnAndMirror),
    turns: circle02.turns ? {
      p3: turnAndMirror(circle02.turns.p3),
      p4: turnAndMirror(circle02.turns.p4),
      // Условный траверз на том же удалении от начала Б3, что и у ВПП 02.
      // Это НЕ реальный траверз ДПРМ по КУР — только геометрическая метка.
      traverse: turnAndMirror(circle02.turns.traverse)
    } : null
  };
}

function fmtTurnMpr(decl) {
  return 'МПР ДПРМ';
}

function renderCircle() {
  circleLayer.forEach(l => map.removeLayer(l));
  circleLayer = [];

  const cb = document.getElementById('toggleCircle');
  const typeEl = document.getElementById('circleType');
  const type = typeEl && typeEl.checked ? 'big' : 'small';
  if (activeRegionChoice!=='krasny-kut'||!cb || !cb.checked) return;

  const runway20 = !!document.getElementById('circleRunway20')?.checked;
  const decl = getDecl();

  let built, color, dash;

  if (type === 'small') {
    built = buildSmallCircleXY(decl);
    color = '#2a7';
    dash = null;
  } else {
    built = runway20 ? buildBigCircle20XY(decl) : buildBigCircleXY(decl);
    color = '#e33';
    dash = '8,4';
  }

  const latlngs = built.points.map(xy => {
    const p = fromXYkta(xy);
    return [p.lat, p.lon];
  });

  const line = L.polyline(latlngs, {
    color: color, weight: 3, opacity: 0.85,
    dashArray: dash, interactive: false
  }).addTo(map);
  circleLayer.push(line);

  // Маркеры разворотов для большого круга
  if (type === 'big' && built.turns) {
    const t3 = fromXYkta(built.turns.p3);
    const m3 = L.marker([t3.lat, t3.lon], { icon: turnIcon('#e67e22') }).addTo(map);
    m3.bindPopup(
      '<b>3-й разворот</b><br>' +
      (runway20 ? 'Правый круг ВПП 20 (геометрический вариант)<br>' : 'МПР ДПРМ = 057°<br>') +
      '<span style="color:#888;font-size:11px">' + ddToDM(t3.lat, true) + ' ' + ddToDM(t3.lon, false) + '</span>'
    );
    circleLayer.push(m3);

    if (built.turns.p4) {
      const t4 = fromXYkta(built.turns.p4);
      const m4 = L.marker([t4.lat, t4.lon], { icon: turnIcon('#888') }).addTo(map);
      m4.bindPopup(
        '<b>Конец 4-го разворота (расчёт)</b><br>' +
        (runway20
          ? 'Правый круг ВПП 20, расчётная точка<br>'
          : 'Пересечение курса 106° с линией 016° через КТА<br>') +
        '<span style="color:#888;font-size:11px">' + ddToDM(t4.lat, true) + ' ' + ddToDM(t4.lon, false) + '</span>'
      );
      circleLayer.push(m4);
    }

    // Траверз ВПП 02 — действительная геометрическая проекция ДПРМ.
    // Для ВПП 20 метка ТОЛЬКО условная: зеркальный перенос на то же
    // расстояние от второго разворота вдоль длинной стороны круга.
    if (built.turns.traverse) {
      const tv = fromXYkta(built.turns.traverse);
      const marker = L.marker([tv.lat, tv.lon], { icon: turnIcon(runway20 ? '#7186a1' : '#08c') }).addTo(map);
      marker.bindPopup(runway20
        ? '<b>Виртуальный траверз — ВПП 20</b><br>' +
          'Условная точка на длинной стороне, на том же удалении от 2-го разворота, что и траверз ВПП 02.<br>' +
          '<span style="color:#b45b00">Не является реальным траверзом ДПРМ или точкой по КУР.</span><br>' +
          '<span style="color:#888;font-size:11px">' + ddToDM(tv.lat, true) + ' ' + ddToDM(tv.lon, false) + '</span>'
        : '<b>Траверз ДПРМ — ВПП 02</b><br>' +
          'МК 196° / КУР 270° (−90°)<br>' +
          'МПР ДПРМ = 106°<br>' +
          '<span style="color:#888;font-size:11px">' + ddToDM(tv.lat, true) + ' ' + ddToDM(tv.lon, false) + '</span>'
      );
      circleLayer.push(marker);
    }
  }

  // Метка на КТА (для наглядности)
  const ktaLL = KTA_POINT;
  const ktaMark = L.marker([ktaLL.lat, ktaLL.lon], {
    icon: L.divIcon({
      className: '',
      html: '<div style="width:16px;height:16px;background:#d00;border:2px solid white;border-radius:50%;' +
            'box-shadow:0 0 4px rgba(0,0,0,0.6);"></div>',
      iconSize: [16, 16], iconAnchor: [8, 8]
    }),
    interactive: false
  }).addTo(map);
  circleLayer.push(ktaMark);
}
// === КОНЕЦ БЛОКА 28-B ===

// === БЛОК 29: ERROR LINES ===
function drawErrorLines(sources) {
  errorLines.forEach(l => map.removeLayer(l));
  errorLines = [];
  sources.forEach(s => {
    const rad = toRad(s.ips);
    const R = 6371000;
    const cosLat = Math.cos(toRad(s.data.lat));
    const dLat = toDeg(Math.cos(rad) * ERROR_LINE_KM * 1000 / R);
    const dLon = toDeg(Math.sin(rad) * ERROR_LINE_KM * 1000 / (R * cosLat));
    const lat2 = s.data.lat + dLat;
    const lon2 = s.data.lon + dLon;
    const popup = '<b>' + s.name + '</b><br>' + s.inputLabel + ' → ИПС ' + s.ips.toFixed(0) + '°<br>' +
                  '<span style="color:#888;font-size:11px">Линия при ошибке (50 км)</span>';
    const pair = makeClickableLine(
      [[s.data.lat, s.data.lon], [lat2, lon2]],
      { color: s.color, weight: 2, opacity: 0.7, dashArray: '6,4' }, popup
    );
    errorLines.push(pair[0], pair[1]);
  });
}

function clearErrorLines() {
  errorLines.forEach(l => map.removeLayer(l));
  errorLines = [];
}
// === КОНЕЦ БЛОКА 29 ===

// === БЛОК 30: CLEAR ===
function clearFields() {
  [...PRESET.flatMap((_,i)=>['brg'+(i+1),'vorDist'+(i+1)]),'course','courseRT'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  // Значение магнитного склонения сохраняем при очистке пеленгов.
  PRESET.forEach((_,i)=>{const el=document.getElementById('calc'+(i+1));if(el)el.innerHTML='';});
  stationLines.forEach(l => map.removeLayer(l));
  stationLines = [];
  clearErrorLines();
  if (posMarker) { map.removeLayer(posMarker); posMarker = null; }
  renderTrack();
  document.getElementById('result').textContent = 'Поля очищены. Введите новые данные.';
  document.getElementById('result').classList.remove('error');
}

function clearTrack() {
  track = [];
  saveTrack();
  renderTrack();
  document.getElementById('result').textContent = 'Трек ОПРС очищен.';
  document.getElementById('result').classList.remove('error');
}

function clearGps() {
  trackGps = [];
  saveTrackGps();
  if (gpsMarker) { map.removeLayer(gpsMarker); gpsMarker = null; }
  renderTrack();
  document.getElementById('result').textContent = 'Трек GPS очищен.';
  document.getElementById('result').classList.remove('error');
  updateNavUI();
}
// === КОНЕЦ БЛОКА 30 ===

// === БЛОК 31: PREVIEW ===
function preview(){
  const decl=getDecl();
  PRESET.forEach((a,i)=>{
    if(navaidIsDmeOnly(a))return;
    const input=document.getElementById('brg'+(i+1));
    const el=document.getElementById('calc'+(i+1));
    if(!input||!el)return;
    const v=input.value.trim(), num=Number(v.replace(',','.'));
    if(!v||!Number.isFinite(num)){el.innerHTML='';return;}
    const ips=stationBearingFromInput(a,num);
    const mode=stationDirection(a);const label=navaidIsVor(a)?'Радиал':(mode==='mps'?'МПС':'МПР');
    el.innerHTML=label+' '+num.toFixed(0)+'° → <b>ИПС '+ips.toFixed(0)+'°</b>';
  });
}
// === КОНЕЦ БЛОКА 31 ===
// === КОНЕЦ БЛОКА 31 ===

// === БЛОК 32: ALIGN GPS ===
function alignToGPS(){
  const resultEl=document.getElementById('result');resultEl.classList.remove('error');
  const gps=getLiveGpsPosition();
  if(!gps){resultEl.classList.add('error');resultEl.textContent='⚠️ Нет свежей достоверной позиции GPS для приведения пеленгов.';return;}
  PRESET.forEach((a,i)=>{
    if(!navaidHasCoordinates(a)||navaidIsDmeOnly(a))return;
    const input=document.getElementById('brg'+(i+1));if(!input)return;
    input.value=stationBearingForGPS(a,gps).toFixed(0);
    const distInput=document.getElementById('vorDist'+(i+1));
    if(navaidIsVor(a)&&distInput)distInput.value=((distance(gps,a)/1000)/(navaidDistanceUnits[a.id]==='nm'?1.852:1)).toFixed(2);
  });
  preview();resultEl.textContent='Пеленги, радиалы и доступные дальности приведены к достоверному GPS (расстояние по карте, не наклонная DME). Нажмите «Рассчитать» для проверки.';
}
// === КОНЕЦ БЛОКА 32 ===
// === КОНЕЦ БЛОКА 32 ===

// === БЛОК 33: TRACK ===
function saveTrack() {
  try { localStorage.setItem(TRACK_KEY, JSON.stringify(track)); } catch (e) {}
}
function loadTrack() {
  try {
    const raw = localStorage.getItem(TRACK_KEY);
    if (raw) track = JSON.parse(raw) || [];
  } catch (e) { track = []; }
}
function saveTrackGps() {
  try { localStorage.setItem(TRACK_GPS_KEY, JSON.stringify(trackGps)); } catch (e) {}
}
function loadTrackGps() {
  try {
    const raw = localStorage.getItem(TRACK_GPS_KEY);
    if (raw) trackGps = JSON.parse(raw) || [];
  } catch (e) { trackGps = []; }
}

function buildSegmentPopup(arr, fromIdx) {
  const a = arr[fromIdx];
  const b = arr[fromIdx + 1];
  const distKm = distance(a, b) / 1000;
  const dtSec = (b.t - a.t) / 1000;
  const timeStr = fmtDuration(dtSec);
  const speedKmh = dtSec > 0 ? (distKm * 3600 / dtSec) : 0;
  return '<b>Участок #' + (fromIdx + 1) + ' → #' + (fromIdx + 2) + '</b><br>' +
         'Время: <b>' + timeStr + '</b><br>' +
         'Скорость: <b>' + speedKmh.toFixed(1) + ' км/ч</b><br>' +
         'Длина: ' + distKm.toFixed(2) + ' км';
}

function drawOneTrack(arr, color, label) {
  for (let i = 0; i < arr.length - 1; i++) {
    const a = arr[i];
    const b = arr[i + 1];
    const pair = makeClickableLine(
      [[a.lat, a.lon], [b.lat, b.lon]],
      { color: color, weight: 2, opacity: 0.7, dashArray: '6,4' },
      () => buildSegmentPopup(arr, i)
    );
    trackSegments.push(pair[0], pair[1]);
  }
  for (let i = 0; i < arr.length; i++) {
    const p = arr[i];
    const m = L.marker([p.lat, p.lon], { icon: dotIcon(color) })
      .addTo(map)
      .bindPopup(label + ' #' + (i + 1) + '<br>' + fmtTime(p.t) + '<br>' +
                 p.lat.toFixed(5) + ', ' + p.lon.toFixed(5));
    trackPointLayers.push(m);
  }
}

function renderTrack() {
  trackSegments.forEach(l => map.removeLayer(l));
  trackSegments = [];
  trackPointLayers.forEach(m => map.removeLayer(m));
  trackPointLayers = [];
  if (posMarker) { map.removeLayer(posMarker); posMarker = null; }

  drawOneTrack(track, '#2a7', 'Измерение ОПРС');
  drawOneTrack(trackGps, '#e67e22', 'Точка GPS');

  const lastOprs = track.length > 0 ? track[track.length - 1] : null;
  const lastGps = trackGps.length > 0 ? trackGps[trackGps.length - 1] : null;
  let plane = null;
  if (lastOprs && lastGps) plane = (lastOprs.t > lastGps.t) ? lastOprs : lastGps;
  else if (lastOprs) plane = lastOprs;
  else if (lastGps) plane = lastGps;

  if (plane) {
    const courseMag = getCourseMag();
    const decl = getDecl();
    const courseTrue = norm360(courseMag + decl);
    posMarker = L.marker([plane.lat, plane.lon], { icon: planeIcon(courseTrue) })
      .addTo(map)
      .bindPopup('Последнее местоположение<br>' + fmtTime(plane.t) + '<br>' +
                 plane.lat.toFixed(5) + ', ' + plane.lon.toFixed(5));
    posMarker._naebaciaCourseTrue=courseTrue;
    trackPointLayers.push(posMarker);
  }

  updateNavUI();
  updateRTUI();
}
// === КОНЕЦ БЛОКА 33 ===

// === БЛОК 34: NAV ===
function getGPSHeadingMag() {
  if (!rtTracking || !rtCurrentPosition || gpsQualityState().level==='red') return null;
  let heading = rtCurrentPosition.heading;
  if (heading === null || heading === undefined || isNaN(heading)) {
    if (simActive) return null; // при нулевой путевой скорости не брать ФМПУ из реального GPS-трека
    if (rtTrack.length >= 2) {
      const a = rtTrack[rtTrack.length - 2];
      const b = rtTrack[rtTrack.length - 1];
      if (a.flightId === b.flightId && distance(a, b) > 1) heading = trueBearing(a, b);
    }
  }
  if (heading === null || heading === undefined || isNaN(heading)) return null;
  const decl = getDecl();
  return norm360(heading - decl);
}

function getGPSSpeedKmh() {
  if (!rtTracking || !rtCurrentPosition || gpsQualityState().level==='red') return null;
  if (rtCurrentPosition.speed === null || rtCurrentPosition.speed === undefined || isNaN(rtCurrentPosition.speed)) return null;
  return rtCurrentPosition.speed * 3.6;
}

function getCurrentSpeedKmh(targetPt) {
  const gpsV = getGPSSpeedKmh();
  // В SIM даже нулевая путевая скорость важнее расчёта по полю V из Навигации.
  if (simActive && gpsV !== null) return gpsV;
  if (gpsV !== null && gpsV > 1) return gpsV;

  const wdRaw = document.getElementById('windDir').value.trim();
  const wsRaw = document.getElementById('windSpd').value.trim();
  const asRaw = document.getElementById('airspeed').value.trim();
  const wd = wdRaw === '' ? NaN : parseFloat(wdRaw);
  const ws = getWindSpeedKmh();
  const as = asRaw === '' ? NaN : parseFloat(asRaw.replace(',', '.'));
  if (isNaN(wd) || isNaN(ws) || isNaN(as) || as <= 0) return null;

  const cur = getCurrentPosition();
  if (!cur || !targetPt) return null;
  const ipu = trueBearing(cur, targetPt);
  const decl = getDecl();
  const mpu = norm360(ipu - decl);
  let uv = norm360(mpu - wd);
  if (uv > 180) uv -= 360;
  const sinUS = (ws / as) * Math.sin(toRad(uv));
  const clampedSin = Math.max(-1, Math.min(1, sinUS));
  const usDeg = toDeg(Math.asin(clampedSin));
  const wGround = as * Math.cos(toRad(usDeg)) + ws * Math.cos(toRad(uv));
  return wGround > 0.1 ? wGround : null;
}

function destinationFromMagnetic(start,magneticDeg,km){
  if(!start||!Number.isFinite(start.lat)||!Number.isFinite(start.lon)||!Number.isFinite(magneticDeg)||!Number.isFinite(km)||km<=0||km>2000)return null;
  const radius=6371.0,theta=toRad(norm360(magneticDeg+getDecl()));
  const delta=km/radius,phi=toRad(start.lat),lambda=toRad(start.lon);
  const lat2=Math.asin(Math.sin(phi)*Math.cos(delta)+Math.cos(phi)*Math.sin(delta)*Math.cos(theta));
  const lon2=lambda+Math.atan2(Math.sin(theta)*Math.sin(delta)*Math.cos(phi),Math.cos(delta)-Math.sin(phi)*Math.sin(lat2));
  return {lat:toDeg(lat2),lon:((toDeg(lon2)+540)%360)-180};
}
function parseBearingAndDistance(bearingId,distId,unitId){
  const textB=document.getElementById(bearingId)?.value.trim()||'';
  const textD=document.getElementById(distId)?.value.trim()||'';
  if(!textB||!textD)return null;
  const bearing=Number(textB.replace(',','.')),d=Number(textD.replace(',','.'));
  if(!Number.isFinite(bearing)||bearing<0||bearing>=360||!Number.isFinite(d)||d<=0)return null;
  const km=d*(document.getElementById(unitId)?.value==='nm'?1.852:1);
  return km<=2000?{bearing,km}:null;
}
function toggleBearingTargetForm(){const e=document.getElementById('bearingTargetForm');e.hidden=!e.hidden;}
function createBearingTarget(){
  const v=parseBearingAndDistance('targetBearing','targetDistance','targetDistanceUnit');
  const cur=simActive&&simPoint?simPoint:getLiveGpsPosition();
  if(!cur){alert('Нужна свежая позиция GPS или активный SIM.');return;}
  if(!v){alert('Введите ЗМПУ 0–359° и дальность от 0 до 2000 км.');return;}
  const point=destinationFromMagnetic(cur,v.bearing,v.km);
  if(point){setNavTarget(point.lat,point.lon);showMapContextNotice('Цель построена по ЗМПУ и дальности');}
}
function toggleBearingRouteForm(){const e=document.getElementById('bearingRouteForm');e.hidden=!e.hidden;}
function addBearingRoutePoint(){
  if(!routeEditorDraft){alert('Сначала откройте редактор своего маршрута.');return;}
  const v=parseBearingAndDistance('routeBearing','routeDistance','routeDistanceUnit');
  if(!v){alert('Введите корректные ЗМПУ и дальность.');return;}
  const last=routeEditorDraft.points.at(-1);
  const origin=last||(simActive&&simPoint?simPoint:getLiveGpsPosition());
  if(!origin){alert('Для первого ППМ нужна свежая GPS/SIM позиция.');return;}
  const pt=destinationFromMagnetic(origin,v.bearing,v.km);
  if(pt){editorAddCoordinate(pt.lat,pt.lon,routeEditorDraft.points.length);routeEditorMapMode='none';updateRouteEditorUI();}
}
function startTargetEdit() {
  targetEditMode = !targetEditMode;
  if(targetEditMode && routeEditorDraft) {routeEditorMapMode='none';routeEditorMoveIndex=-1;updateRouteEditorUI();}
  // На телефоне сразу показываем карту: пользователь выбирает цель касанием.
  // В режиме отмены меню остаётся открытым, а на десктопе поведение не меняется.
  const touchScreen = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  if (targetEditMode && (window.innerWidth <= 600 || touchScreen)) {
    const panel = document.getElementById('panel');
    if (panel && !panel.classList.contains('hidden')) togglePanel();
  }
  updateMapInteractivity();
  updateNavUI();
}

function setNavTarget(lat, lon) {
  navTarget = { lat, lon };
  hsiState.mode = 'direct';
  persistHSISettings();
  const cur = getCurrentPosition();
  if (cur) navLineStart = { lat: cur.lat, lon: cur.lon };
  else navLineStart = null;
  recordConfigurationEvent('target-changed');
  targetEditMode = false;
  updateMapInteractivity();
  updateNavUI();
  updateRTUI();
}

function clearNavTarget() {
  navTarget = null;
  navLineStart = null;
  targetEditMode = false;
  updateMapInteractivity();
  recordConfigurationEvent('target-cleared');
  updateNavUI();
  updateRTUI();
}

function refreshRoute() {
  if (!navTarget) { alert('Сначала задайте цель.'); return; }
  const cur = getCurrentPosition();
  if (!cur) { alert('Нет текущего положения. Включите GPS или посчитайте по ОПРС.'); return; }
  navLineStart = { lat: cur.lat, lon: cur.lon };
  recordConfigurationEvent('direct-route-refreshed');
  updateNavUI();
  updateRTUI();
}

function computeNav() {
  const cur = getCurrentPosition();
  if (!cur || !navTarget) return null;
  const distKm = distance(cur, navTarget) / 1000;
  const ipu = trueBearing(cur, navTarget);
  const decl = getDecl();
  const mpu = norm360((navLineStart ? trueBearing(navLineStart, navTarget) : ipu) - decl);

  const wdRaw = document.getElementById('windDir').value.trim();
  const wsRaw = document.getElementById('windSpd').value.trim();
  const asRaw = document.getElementById('airspeed').value.trim();
  const wd = wdRaw === '' ? NaN : parseFloat(wdRaw);
  const ws = getWindSpeedKmh();
  const as = simActive ? simSpeed : (asRaw === '' ? NaN : parseFloat(asRaw.replace(',', '.')));

  let wind = null;
  if (!isNaN(wd) && !isNaN(ws) && !isNaN(as) && as > 0) {
    let uv = norm360(mpu - wd);
    if (uv > 180) uv -= 360;
    const sinUS = (ws / as) * Math.sin(toRad(uv));
    const clampedSin = Math.max(-1, Math.min(1, sinUS));
    const usDeg = toDeg(Math.asin(clampedSin));
    const mk = norm360(mpu - usDeg);
    const wGround = as * Math.cos(toRad(usDeg)) + ws * Math.cos(toRad(uv));
    let etaSec = null;
    if (wGround > 0.1) etaSec = (distKm / wGround) * 3600;
    wind = { uv, usDeg, mk, wGround, etaSec };
  }
  return { cur, distKm, ipu, mpu, wind };
}

function buildNavPopupHtml() {
  const n = computeNav();
  if (!n) return '🎯 Цель';
  let html = '<b>🎯 Цель</b><br>'+(['gps','sim'].includes(n.cur.sourceType)?'':'<b>⚠ От '+safeText(n.cur.source)+' (не текущая позиция ВС)</b><br>');
  html += '<b>Расстояние:</b> ' + n.distKm.toFixed(1) + ' км<br>';
  html += '<b>ЗМПУ:</b> ' + n.mpu.toFixed(0) + '°';

  if (navLineStart) {
    const cur = getCurrentPosition();
    if (cur) {
      const offHtml = fmtOffset(cur, navLineStart, navTarget);
      if (offHtml) {
        html += '<hr style="margin:4px 0;border:0;border-top:1px solid #ddd">';
        html += offHtml;
      }
    }
  }

  let etaSec = null;
  const gpsSpeedKmh = ['gps','sim'].includes(n.cur.sourceType)?getGPSSpeedKmh():null;
  if (gpsSpeedKmh !== null && gpsSpeedKmh > 1) {
    etaSec = (n.distKm / gpsSpeedKmh) * 3600;
  } else if (n.wind && n.wind.etaSec !== null) {
    etaSec = n.wind.etaSec;
  }

  const hasWind = !!n.wind;
  const hasEta = etaSec !== null;

  if (hasWind || hasEta) {
    html += '<hr style="margin:4px 0;border:0;border-top:1px solid #ddd">';
    if (hasWind) {
      html += '<b>УС:</b> ' + n.wind.usDeg.toFixed(1) + '°';
      if (Math.abs(n.wind.usDeg) > 0.5) {
        html += n.wind.usDeg > 0 ? ' <span style="color:#c00">вправо</span>' : ' <span style="color:#c00">влево</span>';
      }
      html += '<br><b>МК:</b> <span style="color:#2a7"><b>' + n.wind.mk.toFixed(0) + '°</b></span>';
    }
    if (hasEta) {
      if (hasWind) html += '<br>';
      html += '<b>ETE:</b> ' + fmtDuration(etaSec);
      html += '<br><b>ETA:</b> ' + fmtEtaAbs(etaSec);
    }
  } else {
    html += '<hr style="margin:4px 0;border:0;border-top:1px solid #ddd">';
    html += '<span style="color:#888;font-size:11px">Заполните ветер и скорость или включите GPS</span>';
  }
  return html + freshnessWarning(n.cur);
}

function installTargetLongDrag(marker){
  const el=marker.getElement();if(!el)return;
  let timer=null,activeId=null,starting=null,didMove=false;
  el.addEventListener('pointerdown',e=>{
    if(e.pointerType==='mouse'&&e.button!==0)return;
    starting={x:e.clientX,y:e.clientY,pointerId:e.pointerId};didMove=false;
    timer=setTimeout(()=>{
      timer=null;if(!starting||starting.pointerId!==e.pointerId)return;
      activeId=e.pointerId;map.dragging.disable();el.style.touchAction='none';
      el.setPointerCapture?.(activeId);
      showMapContextNotice('🎯 Переместите цель и отпустите');
    },550);
  });
  el.addEventListener('pointermove',e=>{
    if(timer&&starting&&Math.hypot(e.clientX-starting.x,e.clientY-starting.y)>9){clearTimeout(timer);timer=null;}
    if(activeId!==e.pointerId)return;
    e.preventDefault();e.stopPropagation();didMove=true;
    marker.setLatLng(map.mouseEventToLatLng(e));
  });
  const stop=e=>{
    if(timer){clearTimeout(timer);timer=null;}
    if(activeId!==e.pointerId){starting=null;return;}
    activeId=null;starting=null;map.dragging.enable();
    const ll=marker.getLatLng();
    if(didMove&&navTarget){mapContextSuppressClickUntil=Date.now()+950;setNavTarget(ll.lat,ll.lng);}
  };
  for(const t of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(t,stop);
}
function updateNavUI() {
  updateMyPositionUI();
  if (navLine) { navLine.forEach(l => map.removeLayer(l)); navLine = null; }
  if (navTargetMarker && !navTarget) { map.removeLayer(navTargetMarker); navTargetMarker = null; }
  const cur = getCurrentPosition();
  if (navTarget && !navLineStart && hsiState.mode === 'direct' && cur) {
    navLineStart = { lat:cur.lat, lon:cur.lon };
    recordConfigurationEvent('direct-start-fixed');
  }

  if (navTarget) {
    const popupFn = () => buildNavPopupHtml();
    if(!navTargetMarker){
      navTargetMarker = L.marker([navTarget.lat, navTarget.lon], { icon: targetIcon() }).addTo(map);
      bindLivePopup(navTargetMarker, popupFn, { autoPan: true });
      installTargetLongDrag(navTargetMarker);
    } else {
      const old=navTargetMarker.getLatLng();
      if(Math.abs(old.lat-navTarget.lat)>1e-9||Math.abs(old.lng-navTarget.lon)>1e-9)
        navTargetMarker.setLatLng([navTarget.lat,navTarget.lon]);
    }
    if (navLineStart && hsiState.mode === 'direct') {
      navLine = makeClickableLine(
        [[navLineStart.lat, navLineStart.lon], [navTarget.lat, navTarget.lon]],
        { color: '#e67e22', weight: 3, opacity: 0.85, dashArray: '8,4' },
        popupFn
      );
    }
  }

  const posEl = document.getElementById('nav-pos');
  if (cur) {
    posEl.innerHTML = '<b>' + safeText(cur.source) + (!['gps','sim'].includes(cur.sourceType)?' · ⚠ расчётная/устаревшая позиция':'') + '</b><br>' +
                      ddToDM(cur.lat, true) + ' ' + ddToDM(cur.lon, false) +
                      freshnessWarning(cur);
  } else {
    posEl.innerHTML = '<span style="color:#c00">Не определено. Включите GPS или посчитайте по ОПРС.</span>';
  }

  const tgtEl = document.getElementById('nav-target');
  if (navTarget) tgtEl.innerHTML = ddToDM(navTarget.lat, true) + ' ' + ddToDM(navTarget.lon, false);
  else tgtEl.innerHTML = '<span style="color:#888">Цель не задана</span>';

  const setBtn = document.getElementById('setTargetBtn');
  const hint = document.getElementById('targetEditHint');
  if (setBtn) {
    if (targetEditMode) {
      setBtn.classList.add('target-edit-active');
      setBtn.textContent = '✕ Отменить';
    } else {
      setBtn.classList.remove('target-edit-active');
      setBtn.textContent = '🎯 Задать цель';
    }
  }
  if (hint) hint.style.display = targetEditMode ? 'block' : 'none';

  const resEl = document.getElementById('nav-result');
  resEl.classList.remove('error');
  if (!cur) { resEl.innerHTML = 'Сначала определите своё местоположение (GPS или расчёт ОПРС).'; return; }
  if (hsiState.mode !== 'direct') {
    resEl.innerHTML = guidanceSummaryHtml(cur);
    renderHSIGuideLine();
    refreshHSIPanel();
    return;
  }
  if (!navTarget) {
    resEl.innerHTML = targetEditMode
      ? 'Кликните по карте — там будет цель.'
      : 'Нажмите «🎯 Задать цель», чтобы поставить цель.';
    return;
  }

  const n = computeNav();
  if (!n) { resEl.innerHTML = '—'; return; }

  let html = (['gps','sim'].includes(n.cur.sourceType)?'':'<b class="position-uncertain">⚠ Расчёт от '+safeText(n.cur.source)+'; текущее положение ВС неизвестно.</b><br>') + '<b>Расстояние:</b> ' + n.distKm.toFixed(1) + ' км<br>';
  html += '<b>ЗМПУ:</b> ' + n.mpu.toFixed(0) + '°';

  if (navLineStart) {
    const offHtml = fmtOffset(cur, navLineStart, navTarget);
    if (offHtml) {
      html += '<hr style="margin:6px 0;border:0;border-top:1px solid #ddd">';
      html += offHtml;
    }
  }

  let etaSec = null;
  const gpsSpeedKmh = ['gps','sim'].includes(n.cur.sourceType)?getGPSSpeedKmh():null;
  if (gpsSpeedKmh !== null && gpsSpeedKmh > 1) etaSec = (n.distKm / gpsSpeedKmh) * 3600;
  else if (n.wind && n.wind.etaSec !== null) etaSec = n.wind.etaSec;

  if (n.wind || etaSec !== null) {
    html += '<hr style="margin:6px 0;border:0;border-top:1px solid #ddd">';
    if (n.wind) {
      html += '<b>УВ:</b> ' + n.wind.uv.toFixed(0) + '°';
      html += n.wind.uv > 0 ? ' <span style="color:#888">(справа)</span>' : (n.wind.uv < 0 ? ' <span style="color:#888">(слева)</span>' : '');
      html += '<br><b>УС:</b> ' + n.wind.usDeg.toFixed(1) + '°';
      if (Math.abs(n.wind.usDeg) > 0.5) {
        html += n.wind.usDeg > 0 ? ' <span style="color:#c00">вправо</span>' : ' <span style="color:#c00">влево</span>';
      }
      html += '<br><b style="color:#2a7">МК: ' + n.wind.mk.toFixed(0) + '°</b><br>';
      html += '<b>Путевая:</b> ' + n.wind.wGround.toFixed(0) + ' км/ч<br>';
    }
    if (etaSec !== null) {
      html += '<b>ETE:</b> ' + fmtDuration(etaSec) + '<br>';
      html += '<b>ETA:</b> ' + fmtEtaAbs(etaSec);
    }
  } else {
    html += '<hr style="margin:6px 0;border:0;border-top:1px solid #ddd">';
    html += '<span style="color:#888;font-size:11px">Заполните поля ветра и скорости, чтобы рассчитать УС и МК</span>';
  }
  resEl.innerHTML = html;
  renderHSIGuideLine();
  refreshHSIPanel();
}

// Контекстное меню: долгое касание на телефоне / правый клик на компьютере.
// Во время редактирования своего маршрута отключено, чтобы не мешать перетаскиванию ППМ.
let mapLongPressTimer = null;
let mapLongPressStart = null;
let mapContextSuppressClickUntil = 0;
let lastMapContextShownAt = 0;
function routePopupAddControl(name,lat,lon) {
  if(!Number.isFinite(lat)||!Number.isFinite(lon))return '';
  const encoded=encodeURIComponent(String(name||'Объект')).replace(/'/g,'%27');
  return '<br><button type="button" style="margin-top:6px" onclick="editorAddMapObject('+lat+','+lon+',\''+encoded+'\')">＋ В маршрут</button>';
}
function editorAddMapObject(lat,lon,encodedName) {
  if(!validRoutePoint({lat,lon}))return;
  const name=decodeURIComponent(String(encodedName||'Объект')).slice(0,65);
  if(!routeEditorDraft){editorCreate();if(!routeEditorDraft)return;}
  if(routeEditorDraft.points.length>=150){alert('Максимум 150 ППМ');return;}
  editorCommit(d=>d.points.push({name,lat,lon}));
  map.closePopup();showMapContextNotice('ППМ «'+name+'» добавлен в черновик маршрута');
}
function naebaciaSetPopupTarget(lat,lon) {
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)return;
  map.closePopup();
  setNavTarget(lat,lon); // Вся прежняя математика DIRECT, HSI и запись настройки сохраняются.
  showMapContextNotice('🎯 Цель задана: '+lat.toFixed(5)+'°, '+lon.toFixed(5)+'°');
}
// Только в активном симуляторе: переносим виртуальное ВС, не затрагивая GPS.
function naebaciaSetPopupSimPosition(lat,lon) {
  if(!simActive)return;
  if(!simAtPosition(lat,lon))return;
  map.closePopup();
  showMapContextNotice('✈ SIM: ВС установлено в '+lat.toFixed(5)+'°, '+lon.toFixed(5)+'°');
}
function showMapContextNotice(text) {
  let el=document.getElementById('mapContextNotice');
  if(!el){el=document.createElement('div');el.id='mapContextNotice';
    el.setAttribute('role','status');document.body.appendChild(el);}
  el.textContent=text;
  el.style.cssText='position:fixed;bottom:120px;left:12px;right:12px;max-width:360px;margin:auto;'+
    'text-align:center;z-index:1700;background:rgba(22,42,53,.95);color:white;border-radius:9px;'+
    'padding:10px 12px;pointer-events:none;font:14px/1.35 sans-serif';
  clearTimeout(el._hideTimer);
  el._hideTimer=setTimeout(()=>{el.remove();},2400);
}
async function naebaciaCopyPopupCoords(lat,lon) {
  const txt=lat.toFixed(6)+', '+lon.toFixed(6);
  try {
    if(!navigator.clipboard || !navigator.clipboard.writeText)throw new Error('no Clipboard API');
    await navigator.clipboard.writeText(txt);
    showMapContextNotice('Координаты скопированы: '+txt);
  } catch(e) { prompt('Скопируйте координаты:',txt); }
}
// v1.66: две независимые draggable-точки, мультитач через отдельные pointerId.
let rulerActive=false,rulerPoints=null,rulerMarkers=[],rulerLine=null;
let rulerUnit='km',rulerAngleMode='mag',rulerReversed=false;
const rulerPointers=new Map();
let rulerPriorInteractions=null;
function rulerLockMapGestures(){
  if(rulerPriorInteractions)return;
  rulerPriorInteractions={dragging:map.dragging.enabled(),touchZoom:!!map.touchZoom?.enabled()};
  map.dragging.disable();
  if(map.touchZoom)map.touchZoom.disable();
}
function rulerUnlockMapGestures(){
  const old=rulerPriorInteractions;rulerPriorInteractions=null;
  if(!old)return;
  if(old.dragging)map.dragging.enable();
  if(old.touchZoom&&map.touchZoom)map.touchZoom.enable();
}

// Перемещаем только плашку линейки, за выделенный заголовок.
// Каждое касание отслеживается по pointerId, чтобы не мешать мультитачу маркеров А/Б.
let rulerWindowPointer=null;
function initRulerWindowDrag(){
  const panel=document.getElementById('rulerReadout');
  const handle=document.getElementById('rulerDragHandle');
  if(!panel||!handle||handle.dataset.dragReady)return;
  handle.dataset.dragReady='1';
  handle.addEventListener('pointerdown',e=>{
    if(rulerWindowPointer!==null || (e.pointerType==='mouse'&&e.button!==0))return;
    const r=panel.getBoundingClientRect();
    panel.style.setProperty('--ruler-left',r.left+'px');
    panel.style.setProperty('--ruler-top',r.top+'px');
    panel.classList.add('ruler-custom-position');
    rulerWindowPointer={id:e.pointerId,startX:e.clientX,startY:e.clientY,left:r.left,top:r.top};
    handle.setPointerCapture(e.pointerId);
    e.preventDefault();e.stopPropagation();
  });
  handle.addEventListener('pointermove',e=>{
    const drag=rulerWindowPointer;
    if(!drag || drag.id!==e.pointerId)return;
    const width=panel.offsetWidth,height=panel.offsetHeight;
    const left=Math.max(0,Math.min(window.innerWidth-width,drag.left+e.clientX-drag.startX));
    const top=Math.max(0,Math.min(window.innerHeight-height,drag.top+e.clientY-drag.startY));
    panel.style.setProperty('--ruler-left',left+'px');
    panel.style.setProperty('--ruler-top',top+'px');
    e.preventDefault();e.stopPropagation();
  });
  const end=e=>{
    if(!rulerWindowPointer || rulerWindowPointer.id!==e.pointerId)return;
    rulerWindowPointer=null;
    if(handle.hasPointerCapture(e.pointerId))handle.releasePointerCapture(e.pointerId);
    e.stopPropagation();
  };
  handle.addEventListener('pointerup',end);
  handle.addEventListener('pointercancel',end);
  handle.addEventListener('lostpointercapture',e=>{if(rulerWindowPointer?.id===e.pointerId)rulerWindowPointer=null;});
  window.addEventListener('resize',()=>{
    if(!panel.classList.contains('ruler-custom-position'))return;
    const r=panel.getBoundingClientRect();
    panel.style.setProperty('--ruler-left',Math.max(0,Math.min(window.innerWidth-panel.offsetWidth,r.left))+'px');
    panel.style.setProperty('--ruler-top',Math.max(0,Math.min(window.innerHeight-panel.offsetHeight,r.top))+'px');
  });
}

function toggleRuler(force){
  const enable=typeof force==='boolean'?force:!rulerActive;
  rulerActive=enable;
  const widget=document.getElementById('rulerReadout');if(widget)widget.hidden=!enable;
  if(enable)initRulerWindowDrag();
  if(!enable){
    rulerPointers.clear();rulerUnlockMapGestures();
    rulerMarkers.forEach(m=>map.removeLayer(m));rulerMarkers=[];
    if(rulerLine){map.removeLayer(rulerLine);rulerLine=null;}
    return;
  }
  if(!rulerPoints){
    const size=map.getSize();
    const a=map.containerPointToLatLng([size.x*.35,size.y*.55]);
    const b=map.containerPointToLatLng([size.x*.65,size.y*.45]);
    rulerPoints=[{lat:a.lat,lon:a.lng},{lat:b.lat,lon:b.lng}];
  }
  for(let i=0;i<2;i++){
    const icon=L.divIcon({className:'naebacia-ruler-handle',html:'<div style="background:#fff;border:3px solid #007fa8;border-radius:50%;width:29px;height:29px;display:grid;place-items:center;font-weight:800;color:#006487;box-shadow:0 2px 8px #0006">'+(i?'Б':'А')+'</div>',iconSize:[35,35],iconAnchor:[17,17]});
    const m=L.marker([rulerPoints[i].lat,rulerPoints[i].lon],{icon,zIndexOffset:900,keyboard:false}).addTo(map);
    rulerMarkers.push(m);
    const el=m.getElement();if(!el)continue;
    el.style.touchAction='none';
    // Leaflet listens for touchstart on its map container. Stop that event on
    // both draggable handles so a two-finger gesture cannot start touchZoom.
    for(const evName of ['touchstart','touchmove'])el.addEventListener(evName,e=>{
      if(e.cancelable)e.preventDefault();
      e.stopPropagation();
    },{passive:false});
    el.addEventListener('pointerdown',e=>{
      if(e.button!==0&&e.pointerType==='mouse')return;
      e.preventDefault();e.stopPropagation();
      if(rulerPointers.has(e.pointerId))return;
      rulerLockMapGestures();
      rulerPointers.set(e.pointerId,i);
      el.setPointerCapture?.(e.pointerId);
    });
    el.addEventListener('pointermove',e=>{
      if(rulerPointers.get(e.pointerId)!==i)return;
      e.preventDefault();e.stopPropagation();
      const ll=map.mouseEventToLatLng(e);
      rulerPoints[i]={lat:ll.lat,lon:ll.lng};m.setLatLng(ll);renderRulerLine();
    });
    const stop=e=>{
      if(!rulerPointers.has(e.pointerId))return;
      rulerPointers.delete(e.pointerId);e.stopPropagation();
      if(!rulerPointers.size)rulerUnlockMapGestures();
    };
    el.addEventListener('pointerup',stop);el.addEventListener('pointercancel',stop);el.addEventListener('lostpointercapture',stop);
  }
  rulerLine=L.polyline(rulerPoints.map(p=>[p.lat,p.lon]),{color:'#007fa8',weight:3,dashArray:'9 5',interactive:false}).addTo(map);
  renderRulerLine();
}
function greatCircleMeters(a,b){
  const phi1=toRad(a.lat),phi2=toRad(b.lat),dl=toRad(b.lon-a.lon),dp=phi2-phi1;
  const h=Math.sin(dp/2)**2+Math.cos(phi1)*Math.cos(phi2)*Math.sin(dl/2)**2;
  return 12742000*Math.asin(Math.min(1,Math.sqrt(Math.max(0,h))));
}
function renderRulerLine(){
  if(!rulerActive||!rulerPoints)return;
  if(rulerLine)rulerLine.setLatLngs(rulerPoints.map(p=>[p.lat,p.lon]));
  const a=rulerPoints[rulerReversed?1:0],b=rulerPoints[rulerReversed?0:1];
  const km=greatCircleMeters(a,b)/1000;
  const trueDeg=trueBearing(a,b),deg=rulerAngleMode==='mag'?norm360(trueDeg-getDecl()):trueDeg;
  const d=document.getElementById('rulerDistance');if(d)d.textContent=(rulerUnit==='km'?km:km/1.852).toFixed(2)+(rulerUnit==='km'?' км':' NM');
  const ag=document.getElementById('rulerAngle');if(ag)ag.textContent=deg.toFixed(1)+'° '+(rulerAngleMode==='mag'?'МПУ':'ИПУ');
  const title=document.getElementById('rulerDirection');if(title)title.textContent=rulerReversed?'Б → А':'А → Б';
}
function cycleRulerDistance(){rulerUnit=rulerUnit==='km'?'nm':'km';renderRulerLine();}
function cycleRulerAngle(){rulerAngleMode=rulerAngleMode==='mag'?'true':'mag';renderRulerLine();}
function swapRulerDirection(){rulerReversed=!rulerReversed;renderRulerLine();}
function openMapContextAt(lat,lon) {
  if(routeEditorDraft || !Number.isFinite(lat)||!Number.isFinite(lon)||
     Math.abs(lat)>90 || Math.abs(lon)>180)return;
  const now=Date.now();
  if(now-lastMapContextShownAt<900)return; // iOS/Android могут генерировать contextmenu дополнительно.
  lastMapContextShownAt=now;
  mapContextSuppressClickUntil=now+850;
  const latitude=lat.toFixed(6),longitude=lon.toFixed(6);
  const ns=lat>=0?'N':'S',ew=lon>=0?'E':'W';
  const content='<div style="font:14px/1.5 sans-serif;min-width:180px">' +
    '<b>📍 Точка на карте</b><br>' + Math.abs(lat).toFixed(6)+'° '+ns+'<br>' +
    Math.abs(lon).toFixed(6)+'° '+ew+'<br>'+
    '<button type="button" style="display:block;margin:9px 0 5px;padding:9px;width:100%" ' +
      'onclick="naebaciaSetPopupTarget('+latitude+','+longitude+')">🎯 Задать как цель</button>'+
    (simActive
      ? '<button type="button" style="display:block;margin:5px 0;padding:9px;width:100%;font-weight:bold" ' +
        'onclick="naebaciaSetPopupSimPosition('+latitude+','+longitude+')">✈ Установить ВС здесь · SIM</button>'
      : '<button type="button" style="display:block;margin:5px 0;padding:9px;width:100%;font-weight:bold" ' +
        'onclick="naebaciaSetPopupOwnPosition('+latitude+','+longitude+')">📍 Моё место</button>')+
    '<button type="button" style="display:block;margin:5px 0;padding:9px;width:100%" onclick="activateRulerAt('+latitude+','+longitude+')">📐 Линейка отсюда</button>'+
    '<button type="button" style="display:block;padding:9px;width:100%" ' +
      'onclick="naebaciaCopyPopupCoords('+latitude+','+longitude+')">Копировать координаты</button></div>';
  L.popup({closeButton:true,maxWidth:265}).setLatLng([lat,lon]).setContent(content).openOn(map);
}
function activateRulerAt(lat,lon){
  if(rulerActive)toggleRuler(false);
  const p=map.containerPointToLatLng(map.latLngToContainerPoint([lat,lon]).add([95,-45]));
  rulerPoints=[{lat,lon},{lat:p.lat,lon:p.lng}];
  map.closePopup();toggleRuler(true);
}
function clearMapLongPressTimer() {
  if(mapLongPressTimer!==null)clearTimeout(mapLongPressTimer);
  mapLongPressTimer=null;mapLongPressStart=null;
}
map.on('contextmenu',e=>{
  if(e.originalEvent && e.originalEvent.preventDefault)e.originalEvent.preventDefault();
  if(!routeEditorDraft)openMapContextAt(e.latlng.lat,e.latlng.lng);
});
(function installMapLongPress(){
  const el=map.getContainer();
  el.addEventListener('pointerdown',e=>{
    if(e.pointerType==='mouse'||e.button!==0||e.isPrimary===false || routeEditorDraft ||
       e.target.closest('.leaflet-control,.leaflet-popup,.leaflet-marker-icon,.leaflet-interactive'))return;
    clearMapLongPressTimer();
    mapLongPressStart={x:e.clientX,y:e.clientY,pointerId:e.pointerId};
    const start=mapLongPressStart;
    mapLongPressTimer=setTimeout(()=>{
      mapLongPressTimer=null;
      if(!mapLongPressStart||mapLongPressStart!==start||routeEditorDraft)return;
      const ll=map.mouseEventToLatLng(e);
      mapLongPressStart=null;
      openMapContextAt(ll.lat,ll.lng);
    },650);
  },true);
  el.addEventListener('pointermove',e=>{
    if(mapLongPressStart && e.pointerId===mapLongPressStart.pointerId &&
      Math.hypot(e.clientX-mapLongPressStart.x,e.clientY-mapLongPressStart.y)>12)
      clearMapLongPressTimer();
  },true);
  for(const name of ['pointerup','pointercancel','pointerleave'])
    el.addEventListener(name,clearMapLongPressTimer,true);
  map.on('dragstart',clearMapLongPressTimer);
})();

map.on('click', e => {
  if(Date.now() < mapContextSuppressClickUntil)return;
  if(manualPositionPickMode){
    manualPositionPickMode=false;
    naebaciaSetPopupOwnPosition(e.latlng.lat,e.latlng.lng);
    return;
  }
  if (currentTab !== 'nav') return;
  if (routeEditorDraft && routeEditorMapMode === 'add') {
    routeEditorAddPoint(e.latlng.lat,e.latlng.lng);
    return;
  }
  if (routeEditorDraft && routeEditorMapMode === 'move' && routeEditorMoveIndex >= 0) {
    routeEditorPlaceMovedPoint(e.latlng.lat,e.latlng.lng);
    return;
  }
  if (targetEditMode) setNavTarget(e.latlng.lat, e.latlng.lng);
});
// === КОНЕЦ БЛОКА 34 ===


// === БЛОК 34-A: РЕДАКТОР ПОЛЬЗОВАТЕЛЬСКИХ МАРШРУТОВ ===
// Исторические маршруты профиля не редактируем. В localStorage лежат только свои маршруты.
function safeText(value) {
  return String(value).replace(/[&<>"']/g, s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
}
function cloneRoute(v) { return JSON.parse(JSON.stringify(v)); }
function validRoutePoint(p) {
  return p && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lon)) &&
    Number(p.lat)>=-90 && Number(p.lat)<=90 && Number(p.lon)>=-180 && Number(p.lon)<=180;
}
function parseImportedRoute(v) {
  if (!v || !Array.isArray(v.points) || v.points.length < 2 || v.points.length > 150)
    throw new Error('В маршруте должно быть от 2 до 150 ППМ');
  const points = v.points.map((p,i)=> {
    if (!validRoutePoint(p)) throw new Error('Некорректные координаты ППМ №'+(i+1));
    return {name: String(p.name||'ППМ '+(i+1)).slice(0,65),lat:Number(p.lat),lon:Number(p.lon)};
  });
  if(v.closed===true && points.length<3)throw new Error('Для замкнутого маршрута нужны три ППМ');
  if (points.some((p,i)=>i>0 && distance(p,points[i-1])<5))
    throw new Error('Соседние ППМ совпадают (или ближе 5 м)');
  return {name:String(v.name||'Мой маршрут').trim().slice(0,65)||'Мой маршрут',points,closed:v.closed===true};
}
function newUserRouteId() {
  let id;
  do { id=USER_ROUTE_PREFIX+Date.now().toString()+'_'+Math.floor(Math.random()*10000); }
  while (userRoutes.some(r=>r.id===id));
  return id;
}
function persistUserRoutes(next) {
  if(userRoutesLoadFailed)throw new Error('Нечитаемая прежняя база маршрутов: данные не перезаписаны');
  if (next.length>60) throw new Error('Не более 60 сохранённых маршрутов');
  // Сначала подтверждаем запись в хранилище, только потом меняем активные данные.
  localStorage.setItem(USER_ROUTES_KEY,JSON.stringify({format:'naebacia-user-routes',version:1,routes:next}));
  userRoutes=next;
  syncUserRouteCatalog();
}
function loadUserRoutes() {
  try {
    const raw=localStorage.getItem(USER_ROUTES_KEY);
    if(!raw) return;
    const parsed=JSON.parse(raw);
    if(!parsed || parsed.format!=='naebacia-user-routes' || !Array.isArray(parsed.routes))
      throw new Error('Неподдерживаемый формат');
    userRoutes=parsed.routes.slice(0,60).map(r=>{
      const clean=parseImportedRoute(r);
      const id=typeof r.id==='string' && /^USER_\d+_\d+$/.test(r.id)?r.id:newUserRouteId();
      return {id,name:clean.name,points:clean.points,closed:clean.closed,createdAt:Number(r.createdAt)||Date.now(),updatedAt:Number(r.updatedAt)||Date.now()};
    });
    syncUserRouteCatalog();
  } catch(e) {
    userRoutesLoadFailed=true;
    console.warn('Свои маршруты не прочитаны; старые данные НЕ удалены:',e);
    const status=document.getElementById('myRouteStatus');
    if(status) status.textContent='⚠ Не удалось прочитать маршруты: данные в памяти браузера не удалены. Не перезаписывайте их до резервного копирования.';
  }
}
function syncUserRouteCatalog() {
  Object.keys(ROUTES).filter(k=>k.startsWith(USER_ROUTE_PREFIX)).forEach(k=>delete ROUTES[k]);
  for(const route of userRoutes) ROUTES[route.id]={name:route.name,color:'#ef871e',points:cloneRoute(route.points),closed:!!route.closed,custom:true};
  if (hsiState && hsiState.routeKey && !ROUTES[hsiState.routeKey]) {
    hsiState.routeKey=''; hsiState.legIndex=0; hsiState.awaitingRouteFix=0;
    hsiNeedsInitialLegFix=false; persistHSISettings();
  }
  renderUserRoutes();
  if (document.getElementById('hsiRouteSelect')) {
    buildHSISelects();refreshHSIPanel();
  }
  updateRouteEditorUI();
}
function renderUserRoutes() {
  const container=document.getElementById('userRouteLayerToggles');
  if(!container)return;
  const previous=Array.from(container.querySelectorAll('input')).filter(e=>e.checked).map(e=>e.value);
  const enabled=new Set(previous);
  // Сохраняем ранее включённые слои при переключении других штатных маршрутов.
  for(const route of userRoutes) {
    const layers=routeLayers[route.id]||[];
    layers.forEach(l=>map.removeLayer(l));routeLayers[route.id]=[];
  }
  Object.keys(routeLayers).filter(k=>k.startsWith(USER_ROUTE_PREFIX) && !userRoutes.some(r=>r.id===k))
    .forEach(k=>{routeLayers[k].forEach(l=>map.removeLayer(l));delete routeLayers[k];});
  container.innerHTML=userRoutes.map(r=>'<div class="route-toggle"><input type="checkbox" value="'+r.id+'" id="route'+r.id+'" onchange="renderUserRoutes()" '+(enabled.has(r.id)?'checked':'')+'><span class="route-swatch" style="background:#ef871e"></span><label for="route'+r.id+'">'+safeText(r.name)+'</label></div>').join('') || '<div class="hint">Своих маршрутов пока нет</div>';
  for(const r of userRoutes){
    if(!enabled.has(r.id)) continue;
    const route=ROUTES[r.id];
    const layers=routeLayers[r.id];
    for(let i=0;i<routeLegCount(r);i++){
      const a=r.points[i], b=r.points[(i+1)%r.points.length];
      const pair=makeClickableLine([[a.lat,a.lon],[b.lat,b.lon]],
        {color:'#ef871e',weight:3,opacity:.8},()=>buildRouteSegmentPopup(r.id,i));
      layers.push(...pair);
    }
    r.points.forEach((p,i)=>{
      const marker=L.marker([p.lat,p.lon],{icon:routeDotIcon('#ef871e')}).addTo(map);
      const render=()=>buildRoutePointPopup(r.id,i,[i]);
      bindLivePopup(marker,render,{autoPan:true});
      registerUnifiedPopupItem(marker,{kind:'route',routeKey:r.id,
        title:'ППМ '+r.name+' · '+p.name,lat:p.lat,lon:p.lon,render});
      layers.push(marker);
    });
  }
}
function routeLegCount(route){return route&&Array.isArray(route.points)?Math.max(0,route.points.length-(route.closed?0:1)):0;}
function routeLegEndpoints(route,index){
  const count=routeLegCount(route);
  if(index<0||index>=count)return null;
  return {A:route.points[index],B:route.points[(index+1)%route.points.length]};
}
function editorToggleClosed(){
  if(!routeEditorDraft)return;
  if(!routeEditorDraft.closed && routeEditorDraft.points.length<3){alert('Для замыкания нужны минимум три разные точки.');return;}
  editorCommit(d=>{d.closed=!d.closed;});
}
function editorOpen() {
  const section=document.getElementById('myRouteEditor');
  section.hidden=!section.hidden;
  updateRouteEditorUI();
}
function editorStartDraft(draft, savedId) {
  if(routeEditorDraft && editorIsDirty() && !confirm('Закрыть текущий несохранённый черновик?'))return;
  targetEditMode=false;
  routeEditorDraft=cloneRoute(draft);
  routeEditorSavedId=savedId||null;
  routeEditorSavedSnapshot=savedId?JSON.stringify(draft):'';
  routeEditorHistory=[cloneRoute(routeEditorDraft)];routeEditorHistoryIndex=0;
  routeEditorMoveIndex=-1;routeEditorMapMode='add';routeEditorBannerDismissed=false;
  document.getElementById('myRouteEditor').hidden=false;
  updateMapInteractivity(); updateNavUI();updateRouteEditorUI();renderRouteEditorOnMap();
}
function editorCreate() {
  editorStartDraft({name:'Мой маршрут '+(userRoutes.length+1),points:[],closed:false},null);
}
function editorEdit(id) {
  const found=userRoutes.find(r=>r.id===id);
  if(!found)return;
  editorStartDraft({name:found.name,points:found.points,closed:!!found.closed},id);
}
function editorIsDirty() {
  if(!routeEditorDraft)return false;
  return JSON.stringify(routeEditorDraft)!==routeEditorSavedSnapshot;
}
function editorCommit(change) {
  if(!routeEditorDraft)return;
  const next=cloneRoute(routeEditorDraft);
  change(next);
  if(JSON.stringify(next)===JSON.stringify(routeEditorDraft))return;
  routeEditorDraft=next;
  routeEditorHistory=routeEditorHistory.slice(0,routeEditorHistoryIndex+1);
  routeEditorHistory.push(cloneRoute(next));
  if(routeEditorHistory.length>80)routeEditorHistory.shift();
  routeEditorHistoryIndex=routeEditorHistory.length-1;
  renderRouteEditorOnMap();updateRouteEditorUI();
}
function editorUndo() {
  if(routeEditorHistoryIndex<=0)return;
  routeEditorDraft=cloneRoute(routeEditorHistory[--routeEditorHistoryIndex]);
  routeEditorMapMode='none';routeEditorMoveIndex=-1;
  renderRouteEditorOnMap();updateRouteEditorUI();
}
function editorRedo() {
  if(routeEditorHistoryIndex>=routeEditorHistory.length-1)return;
  routeEditorDraft=cloneRoute(routeEditorHistory[++routeEditorHistoryIndex]);
  routeEditorMapMode='none';routeEditorMoveIndex=-1;
  renderRouteEditorOnMap();updateRouteEditorUI();
}
function editorSetMapMode(mode,index=-1) {
  if(!routeEditorDraft)return;
  routeEditorMapMode=mode;routeEditorMoveIndex=mode==='move'?index:-1;
  routeEditorBannerDismissed=false;
  if(mode==='add'||mode==='move'){
    // На телефоне сразу раскрываем карту, как для постановки обычной цели.
    if(window.innerWidth<=600 || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)){
      const p=document.getElementById('panel'); if(p&&!p.classList.contains('hidden'))togglePanel();
    }
  }
  updateRouteEditorUI();
}
function editorHideMapBanner() {
  // Закрываем только плавающую панель; черновик и история сохраняются.
  routeEditorBannerDismissed=true;
  routeEditorMapMode='none';routeEditorMoveIndex=-1;
  updateRouteEditorUI();
}
function editorShowMapBanner() {
  if(!routeEditorDraft)return;
  routeEditorBannerDismissed=false;
  updateRouteEditorUI();
}
function renumberDefaultRoutePoints(points) {
  points.forEach((p,i)=>{if(/^ППМ \d+$/.test(p.name))p.name='ППМ '+(i+1);});
}
function editorAddCoordinate(lat,lon,index) {
  if(!validRoutePoint({lat,lon}))return;
  if(routeEditorDraft.points.length>=150){alert('Максимум 150 ППМ в маршруте');return;}
  editorCommit(d=>{d.points.splice(index,0,{name:'ППМ '+(index+1),lat,lon});renumberDefaultRoutePoints(d.points);});
}
function routeEditorAddPoint(lat,lon) {
  editorAddCoordinate(lat,lon,routeEditorDraft.points.length);
}
function editorShowInsert(index,lat,lon) {
  if(!routeEditorDraft)return;
  const popup=L.popup({closeButton:true,maxWidth:220}).setLatLng([lat,lon])
    .setContent('<div style="font:14px sans-serif"><b>Участок '+(index+1)+'–'+(index+2)+'</b><br><button style="margin-top:8px;padding:9px" onclick="editorInsertPoint('+index+','+lat+','+lon+')">➕ Добавить ППМ здесь</button></div>');
  popup.openOn(map);
}
function editorInsertPoint(index,lat,lon) {
  map.closePopup();editorAddCoordinate(lat,lon,index+1);
}
function routeEditorPlaceMovedPoint(lat,lon) {
  const i=routeEditorMoveIndex;
  if(i<0||i>=routeEditorDraft.points.length)return;
  editorCommit(d=>{d.points[i].lat=lat;d.points[i].lon=lon;});
  routeEditorMapMode='none';routeEditorMoveIndex=-1;updateRouteEditorUI();
}
function editorNameChanged(value) {
  editorCommit(d=>{d.name=String(value).trim().slice(0,65)||'Мой маршрут';});
}
function editorRenamePoint(index,value) {
  editorCommit(d=>{if(d.points[index])d.points[index].name=String(value).trim().slice(0,65)||'ППМ '+(index+1);});
}
function editorShiftPoint(index,dir) {
  const newIndex=index+dir;
  if(newIndex<0||newIndex>=routeEditorDraft.points.length)return;
  editorCommit(d=>{const p=d.points.splice(index,1)[0];d.points.splice(newIndex,0,p);renumberDefaultRoutePoints(d.points);});
}
function editorDeletePoint(index) {
  if(!routeEditorDraft || !routeEditorDraft.points[index])return;
  editorCommit(d=>{d.points.splice(index,1);renumberDefaultRoutePoints(d.points);});
}
function editorDeletePointFromMap(index) {
  const p=routeEditorDraft?.points[index];
  if(!p)return;
  if(!confirm('Удалить ППМ №'+(index+1)+' «'+p.name+'» из черновика маршрута?'))return;
  map.closePopup();
  editorDeletePoint(index);
}
function editorCoordinates(index) {
  const p=routeEditorDraft?.points[index];if(!p)return;
  const raw=prompt('Координаты ППМ (широта; долгота), десятичные градусы:',p.lat.toFixed(6)+'; '+p.lon.toFixed(6));
  if(raw===null)return;
  const parts=raw.trim().split(/\s*[; ]\s*/).filter(Boolean);
  if(parts.length!==2){alert('Формат: 50.123456; 46.123456');return;}
  const lat=Number(parts[0].replace(',','.')),lon=Number(parts[1].replace(',','.'));
  if(!validRoutePoint({lat,lon})){alert('Неверные координаты');return;}
  editorCommit(d=>{d.points[index].lat=lat;d.points[index].lon=lon;});
}
function editorPointGo(index) {
  const p=routeEditorDraft?.points[index];if(p)map.panTo([p.lat,p.lon]);
}
function clearRouteEditorOnMap(){routeEditorLayers.forEach(l=>map.removeLayer(l));routeEditorLayers=[];}
function renderRouteEditorOnMap() {
  clearRouteEditorOnMap();
  if(!routeEditorDraft)return;
  const pts=routeEditorDraft.points;
  for(let i=0;i<routeLegCount(routeEditorDraft);i++){
    const a=pts[i],b=pts[(i+1)%pts.length];
    const coords=[[a.lat,a.lon],[b.lat,b.lon]];
    const line=L.polyline(coords,{color:'#ff8b16',weight:5,opacity:.96,interactive:false,dashArray:'10,5'}).addTo(map);
    const hit=L.polyline(coords,{color:'#ff8b16',weight:28,opacity:0.01,bubblingMouseEvents:false}).addTo(map);
    hit.on('click',(e)=>{
      if(currentTab!=='nav')return;
      if(e.originalEvent) L.DomEvent.stopPropagation(e.originalEvent);
      editorShowInsert(i,e.latlng.lat,e.latlng.lng);
    });
    routeEditorLayers.push(line,hit);
  }
  pts.forEach((p,i)=>{
    const marker=L.marker([p.lat,p.lon],{draggable:true,autoPan:true,
      icon:L.divIcon({className:'',html:'<div class="route-editor-dot">'+(i+1)+'</div>',iconSize:[44,44],iconAnchor:[22,22]})}).addTo(map);
    marker.on('dragend',()=>{const ll=marker.getLatLng();editorCommit(d=>{d.points[i].lat=ll.lat;d.points[i].lon=ll.lng;});});
    marker.on('click',()=>{routeEditorMapMode='none';routeEditorMoveIndex=-1;updateRouteEditorUI();const p=routeEditorDraft.points[i];
      marker.bindPopup('<b>'+safeText(p.name)+'</b><br>'+ 
        '<button type="button" onclick="editorSetMapMode(\'move\','+i+')">Перенести касанием карты</button>'+ 
        '<br><button type="button" style="margin-top:7px;color:#b32727" onclick="editorDeletePointFromMap('+i+')">Удалить ППМ</button>').openPopup();});
    routeEditorLayers.push(marker);
  });
}
function editorSave() {
  if(!routeEditorDraft)return false;
  let clean;
  try {clean=parseImportedRoute(routeEditorDraft);}catch(e){alert('Маршрут не сохранён: '+e.message);return false;}
  const id=routeEditorSavedId||newUserRouteId();
  const old=userRoutes.find(r=>r.id===id);
  const now=Date.now();
  const item={id,name:clean.name,points:clean.points,closed:clean.closed,createdAt:old?.createdAt||now,updatedAt:now};
  const next=userRoutes.filter(r=>r.id!==id).concat(item);
  try {persistUserRoutes(next);}catch(e){alert('Не удалось записать маршрут на телефоне: '+e.message+' — экспортируйте его.');return false;}
  routeEditorSavedId=id;
  routeEditorDraft={name:clean.name,points:clean.points,closed:clean.closed};
  routeEditorSavedSnapshot=JSON.stringify(routeEditorDraft);
  routeEditorHistory=[cloneRoute(routeEditorDraft)];routeEditorHistoryIndex=0;
  routeEditorMapMode='none';routeEditorMoveIndex=-1;
  if(hsiState.routeKey===id){
    const fix=hsiCurrentFix();hsiState.legIndex=fix?hsiRouteBestLeg(ROUTES[id],fix):0;
    hsiNeedsInitialLegFix=!fix;persistHSISettings();renderHSIGuideLine();
  }
  const shown=document.getElementById('route'+id);if(shown)shown.checked=true;
  renderRoutes();renderRouteEditorOnMap();updateRouteEditorUI();
  recordConfigurationEvent('custom-route-saved');
  return true;
}
function editorClose() {
  if(routeEditorDraft && editorIsDirty()&&!confirm('Закрыть черновик без сохранения?'))return;
  clearRouteEditorOnMap();routeEditorDraft=null;routeEditorSavedId=null;
  routeEditorMapMode='none';routeEditorMoveIndex=-1;
  updateRouteEditorUI();
}
function editorDeleteSaved(id) {
  const r=userRoutes.find(x=>x.id===id);if(!r)return;
  if(!confirm('Удалить маршрут «'+r.name+'»? Это действие нельзя отменить.'))return;
  if(routeEditorSavedId===id){clearRouteEditorOnMap();routeEditorDraft=null;routeEditorSavedId=null;routeEditorMapMode='none';}
  try {persistUserRoutes(userRoutes.filter(x=>x.id!==id));}catch(e){alert('Не удалось удалить маршрут: '+e.message);}
}
function editorToHSI(id) {
  if(!ROUTES[id])return;
  if(routeEditorDraft && editorIsDirty()){
    if(!confirm('В HSI будет загружен СОХРАНЁННЫЙ маршрут. Продолжить без сохранения черновика?'))return;
  }
  setHSIMode('route');selectHSIRoute(id);
  const show=document.getElementById('route'+id);if(show){show.checked=true;renderUserRoutes();}
  updateRouteEditorUI();
}
function editorDownload(data,name) {
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json;charset=utf-8'});
  const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),20000);
}
function editorExport(id) {
  const r=userRoutes.find(x=>x.id===id);if(!r)return;
  editorDownload({format:'naebacia-custom-route',version:1,name:r.name,points:r.points,closed:!!r.closed},'naebacia_route_'+id+'.json');
}
function editorExportAll() {
  if(!userRoutes.length){alert('Сохранённых маршрутов нет');return;}
  editorDownload({format:'naebacia-user-routes',version:1,routes:userRoutes},'naebacia_all_routes.json');
}
async function editorImportFile(input) {
  const file=input.files?.[0];if(!file)return;
  try {
    if(file.size>1000000)throw new Error('Файл слишком большой');
    const obj=JSON.parse(await file.text());
    let candidates;
    if(obj.format==='naebacia-custom-route')candidates=[obj];
    else if(obj.format==='naebacia-user-routes' && Array.isArray(obj.routes))candidates=obj.routes;
    else throw new Error('Неизвестный формат маршрута');
    if(!candidates.length||candidates.length>60)throw new Error('Некорректное число маршрутов');
    const clean=candidates.map(parseImportedRoute);
    if(userRoutes.length+clean.length>60)throw new Error('Недостаточно места для новых маршрутов (максимум 60)');
    const now=Date.now();
    const used=new Set(userRoutes.map(r=>r.id));
    const additional=clean.map(r=>{
      let id;
      do{id=USER_ROUTE_PREFIX+Date.now()+'_'+Math.floor(Math.random()*1000000000);}while(used.has(id));
      used.add(id);
      return {id,name:r.name,points:r.points,closed:!!r.closed,createdAt:now,updatedAt:now};
    });
    persistUserRoutes(userRoutes.concat(additional));
    alert('Импортировано маршрутов: '+additional.length+'; их можно проверить и открыть в редакторе.');
  } catch(e){alert('Импорт не выполнен: '+e.message);}
  finally {input.value='';}
}
function updateRouteEditorUI() {
  const section=document.getElementById('myRouteEditor');if(!section)return;
  const editing=!!routeEditorDraft;
  const banner=document.getElementById('routeEditorBanner');
  if(banner){
    banner.hidden=!editing||currentTab!=='nav'||routeEditorBannerDismissed;
    if(!banner.hidden){
      const instruction=routeEditorMapMode==='move'?'Коснись нового положения ППМ №'+(routeEditorMoveIndex+1):
        routeEditorMapMode==='add'?'Коснись карты для нового ППМ. Нажми на участок, чтобы вставить ППМ между точками.':'Перетаскивай ППМ или выбери действие в меню.';
      document.getElementById('routeEditorBannerText').textContent=instruction;
      for(const [id,selected] of [['routeBannerMap',routeEditorMapMode==='none'],['routeBannerAdd',routeEditorMapMode==='add']]){
        const button=document.getElementById(id);
        button.classList.toggle('selected',selected);
        button.setAttribute('aria-pressed',selected?'true':'false');
      }
    }
  }
  const list=document.getElementById('mySavedRoutes');
  if(list)list.innerHTML=userRoutes.length?userRoutes.map(r=>
    '<div class="my-route-saved"><div><b>'+safeText(r.name)+'</b><span>'+r.points.length+' ППМ'+(r.closed?' · ⤺ кольцо':'')+'</span></div><div class="my-route-buttons">'+
    '<button type="button" onclick="editorEdit(\''+r.id+'\')">✎ Править</button>'+ 
    '<button type="button" onclick="editorToHSI(\''+r.id+'\')">🧭 HSI</button>'+ 
    '<button type="button" onclick="editorExport(\''+r.id+'\')">⬇ JSON</button>'+ 
    '<button type="button" class="danger" onclick="editorDeleteSaved(\''+r.id+'\')">×</button></div></div>'
  ).join(''):'<div class="hint">Сохранённых маршрутов нет</div>';
  const draftEl=document.getElementById('myRouteDraft');
  if(!draftEl)return;
  draftEl.hidden=!editing;
  if(!editing) return;
  const name=document.getElementById('routeDraftName');
  if(name && document.activeElement!==name)name.value=routeEditorDraft.name;
  const points=document.getElementById('myRoutePoints');
  points.innerHTML=routeEditorDraft.points.map((p,i)=>
    '<div class="my-route-point"><div class="my-route-point-head"><b>ППМ '+(i+1)+'</b>'+ 
    '<span>'+p.lat.toFixed(5)+'; '+p.lon.toFixed(5)+'</span></div>'+ 
    '<input aria-label="Название ППМ '+(i+1)+'" maxlength="65" value="'+safeText(p.name)+'" onchange="editorRenamePoint('+i+',this.value)">'+
    '<div class="my-route-buttons">'+
    '<button onclick="editorPointGo('+i+')">⌖</button>'+ 
    '<button onclick="editorShiftPoint('+i+',-1)" '+(i===0?'disabled':'')+'>↑</button>'+ 
    '<button onclick="editorShiftPoint('+i+',1)" '+(i===routeEditorDraft.points.length-1?'disabled':'')+'>↓</button>'+ 
    '<button onclick="editorSetMapMode(\'move\','+i+')">Перенести</button>'+ 
    '<button onclick="editorCoordinates('+i+')">Коорд.</button>'+ 
    '<button class="danger" onclick="editorDeletePoint('+i+')">×</button>'+ 
    '</div></div>').join('')||'<div class="hint">Коснись карты, чтобы добавить первый ППМ.</div>';
  const loopBtn=document.getElementById('routeLoopBtn');
  if(loopBtn){loopBtn.disabled=!routeEditorDraft.closed&&routeEditorDraft.points.length<3;
    loopBtn.textContent=routeEditorDraft.closed?'⤻ Разомкнуть маршрут':'⤺ Замкнуть маршрут';
    loopBtn.classList.toggle('selected',!!routeEditorDraft.closed);}
  document.getElementById('routeUndo').disabled=routeEditorHistoryIndex<=0;
  document.getElementById('routeRedo').disabled=routeEditorHistoryIndex>=routeEditorHistory.length-1;
  document.getElementById('routeDraftState').textContent=editorIsDirty()?'● Несохранённый черновик':'✓ Сохранено';
  document.getElementById('routeAddMode').classList.toggle('selected',routeEditorMapMode==='add');
  document.getElementById('routeStopMode').classList.toggle('selected',routeEditorMapMode==='none');
}
// === КОНЕЦ БЛОКА 34-A ===

// === БЛОК 34-C: НЕОБЯЗАТЕЛЬНАЯ ПАСХАЛКА ===
function initJokePreference(){
  const el=document.getElementById('toggleJokeArrow');
  if(el)el.checked=localStorage.getItem(JOKE_KEY)==='1';
  updateJokeMarker();
}
function toggleJokeArrow(){
  try {localStorage.setItem(JOKE_KEY,document.getElementById('toggleJokeArrow').checked?'1':'0');}catch(_){ }
  updateJokeMarker();
}
function updateJokeMarker(){
  if(jokeMarker){map.removeLayer(jokeMarker);jokeMarker=null;}
  if(!document.getElementById('toggleJokeArrow')?.checked||!rtTracking||!rtCurrentPosition)return;
  const html='<div class="joke-caption"><span>Гей</span><svg width="143" height="62" viewBox="0 0 143 62" aria-hidden="true"><path d="M10 8 Q68 10 134 54" fill="none" stroke="#ff8b16" stroke-width="6" stroke-linecap="round"/><path d="M111 51 L135 55 L129 31" fill="none" stroke="#ff8b16" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg></div>';
  jokeMarker=L.marker([rtCurrentPosition.lat,rtCurrentPosition.lon],{
    icon:L.divIcon({className:'',html,iconSize:[160,110],iconAnchor:[144,96]}),
    interactive:false,keyboard:false,zIndexOffset:1150
  }).addTo(map);
}
// === КОНЕЦ БЛОКА 34-C ===

// === БЛОК 34-B: HSI / OBS / ROUTE ===
// HSI: маршрут ROUTE выбирается вручную, активный участок выбирается и сменяется автоматически по GPS.
function hsiValidPoint(p) { return p && Number.isFinite(p.lat) && Number.isFinite(p.lon); }
function hsiCurrentFix(){
  // Инструментальная CDI только от свежего GPS: выбранная вручную/старая позиция — НЕ реальная девиация.
  if(!['gps','sim'].includes(getCurrentPosition()?.sourceType))return null;
  const p=getLiveGpsPosition();
  if(!p || (!simActive&&rtTracking && gpsQualityState().level==='red'))return null;
  return p;
}
function hsiDecl() { return getDecl(); }
function hsiCourseBetween(a,b) { return norm360(trueBearing(a,b) - hsiDecl()); }
function hsiPointAlong(anchor, trueCourse, meters) {
  const R=6371000, d=meters/R, lat=toRad(anchor.lat), lon=toRad(anchor.lon), c=toRad(trueCourse);
  const newLat=Math.asin(Math.sin(lat)*Math.cos(d)+Math.cos(lat)*Math.sin(d)*Math.cos(c));
  const newLon=lon+Math.atan2(Math.sin(c)*Math.sin(d)*Math.cos(lat),Math.cos(d)-Math.sin(lat)*Math.sin(newLat));
  return {lat:toDeg(newLat),lon:((toDeg(newLon)+540)%360)-180};
}
function hsiRouteInfo() {
  const route = ROUTES[hsiState.routeKey];
  if (!route || route.points.length < 2) return null;
  const idx=Math.max(0,Math.min(routeLegCount(route)-1,hsiState.legIndex));
  return {route,idx,A:route.points[idx],B:route.points[(idx+1)%route.points.length]};
}
function getHSIGuidance() {
  if (hsiState.mode === 'route') {
    const leg=hsiRouteInfo();
    if (!leg) return null;
    return {mode:'route',from:leg.A,to:leg.B,reference:leg.B,
      courseMag:hsiCourseBetween(leg.A,leg.B), name:leg.route.name+': '+leg.A.name+' → '+leg.B.name,
      index:leg.idx, routeKey:hsiState.routeKey};
  }
  if (hsiState.mode === 'obs') {
    if (!hsiValidPoint(hsiState.obsAnchor)) return null;
    const c=norm360(hsiState.obsCourse);
    const bearingTrue=norm360(c+hsiDecl());
    return {mode:'obs',from:hsiPointAlong(hsiState.obsAnchor,bearingTrue+180,45000),
      to:hsiPointAlong(hsiState.obsAnchor,bearingTrue,45000),reference:hsiState.obsAnchor,
      courseMag:c,name:'OBS · '+String(Math.round(c)).padStart(3,'0')+'°'};
  }
  if (!hsiValidPoint(navTarget)) return null;
  const start=navLineStart || hsiCurrentFix();
  if (!start) return null;
  return {mode:'direct',from:start,to:navTarget,reference:navTarget,
    courseMag:hsiCourseBetween(start,navTarget),name:'DIRECT · Цель'};
}
function hsiDeviation(p,g) {
  if (!hsiValidPoint(p) || !g) return null;
  const off=computeOffset(p,g.from,g.to);
  if (!off) return null;
  const signedKm=(off.side==='left'?1:off.side==='right'?-1:0)*(off.lbu/1000);
  let toFrom='—';
  if (g.mode==='obs') {
    // Отношение к выбранной опорной точке вдоль выбранного курса.
    const targetT=computeOffset(g.reference,g.from,g.to)?.t;
    toFrom=Number.isFinite(targetT) && off.t <= targetT ? 'TO' : 'FROM';
  } else {
    toFrom=off.t > 1 ? 'FROM' : 'TO';
  }
  return {signedKm,absKm:Math.abs(signedKm),side:off.side,toFrom,t:off.t};
}
// При ручном выборе маршрута выбираем наиболее близкий участок,
// затем переключаем только вперёд по порядку при достижении конечного ППМ.
function hsiRouteBestLeg(route,p) {
  if (!route || !hsiValidPoint(p)) return 0;
  const candidates=[];
  for (let i=0;i<routeLegCount(route);i++) {
    const A=route.points[i],B=route.points[(i+1)%route.points.length];
    const off=computeOffset(p,A,B);
    if (!off) continue;
    const len=distance(A,B);
    const beyond=(off.t<0?-off.t:off.t>1?off.t-1:0)*len;
    const spatialScore=off.lbu+1.25*beyond;
    candidates.push({idx:i,spatialScore,bearing:trueBearing(A,B)});
  }
  if(!candidates.length)return 0;
  candidates.sort((a,b)=>a.spatialScore-b.spatialScore);
  const nearest=candidates[0];
  // На земле, без корректного ФМПУ или при плохой точности — прежняя геометрия.
  const headingReliable=Number.isFinite(p.heading)&&Number.isFinite(p.speed)&&p.speed>5&&
    (!Number.isFinite(p.acc)||p.acc<=200);
  if(!headingReliable)return nearest.idx;
  // У перекрёстка маршрутов не выбираем противоположное направление при почти
  // равных расстояниях до участка. Большой разрыв по геометрии не перебиваем.
  let best=nearest,weightedScore=Infinity;
  for(const leg of candidates){
    if(leg.spatialScore>nearest.spatialScore+650)break;
    const diff=Math.abs(((p.heading-leg.bearing+540)%360)-180);
    const score=leg.spatialScore+900*(1-Math.cos(toRad(diff)))/2;
    if(score<weightedScore){weightedScore=score;best=leg;}
  }
  return best.idx;
}
function selectHSILeg(index) {
  const route=ROUTES[hsiState.routeKey],n=route?routeLegCount(route):0;
  if(hsiState.mode!=='route'||!Number.isInteger(index)||index<0||index>=n)return;
  hsiState.legIndex=index;hsiState.awaitingRouteFix=0;hsiNeedsInitialLegFix=false;
  hsiManualLegHoldUntil=Date.now()+15000;
  hsiLastRouteAdvanceAt=Date.now();hsiSnapCandidate=null;
  const picker=document.getElementById('hsiLegPicker');if(picker)picker.hidden=true;
  persistHSISettings();recordConfigurationEvent('route-leg-manual');
  renderHSIGuideLine();updateNavUI();updateRTUI();refreshHSIPanel();
}
function toggleHSILegPicker() {
  if(hsiState.mode!=='route')return;
  const picker=document.getElementById('hsiLegPicker');if(!picker)return;
  picker.hidden=!picker.hidden;
  if(!picker.hidden)document.getElementById('hsiLegSelect')?.focus();
}
function maybeLatchHSIRoute(p, currentLeg) {
  const now=Date.now();
  if(now<hsiManualLegHoldUntil||now-hsiLastRouteAdvanceAt<9000||
     !Number.isFinite(p.speed)||p.speed<5||!Number.isFinite(p.heading)||
     (Number.isFinite(p.acc)&&p.acc>250)) {hsiSnapCandidate=null;return;}
  const route=currentLeg.route,currOff=computeOffset(p,currentLeg.A,currentLeg.B);
  const count=routeLegCount(route);
  let chosen=null;
  for(let i=0;i<count;i++){
    if(i===currentLeg.idx)continue;
    const A=route.points[i],B=route.points[(i+1)%route.points.length];
    const off=computeOffset(p,A,B);
    if(!off||off.t<.03||off.t>.98||off.lbu>700)continue;
    const diff=Math.abs(((p.heading-trueBearing(A,B)+540)%360)-180);
    if(diff>28)continue;
    // Не перебиваем правильный текущий участок на пересечениях линий.
    if(currOff&&currOff.t>=0&&currOff.t<=1&&currOff.lbu<350&&off.lbu>=currOff.lbu-120)continue;
    const score=off.lbu+diff*12;
    if(!chosen||score<chosen.score)chosen={idx:i,score};
  }
  if(!chosen){hsiSnapCandidate=null;return;}
  if(!hsiSnapCandidate||hsiSnapCandidate.idx!==chosen.idx){hsiSnapCandidate={idx:chosen.idx,since:now,count:1};return;}
  hsiSnapCandidate.count++;
  if(now-hsiSnapCandidate.since<10000||hsiSnapCandidate.count<3)return;
  hsiState.legIndex=chosen.idx;hsiLastRouteAdvanceAt=now;
  hsiState.awaitingRouteFix=0;hsiSnapCandidate=null;
  persistHSISettings();recordConfigurationEvent('route-leg-snap');
  renderHSIGuideLine();updateNavUI();updateRTUI();refreshHSIPanel();
}
function maybeAdvanceHSIRoute(p) {
  if (hsiState.mode!=='route' || !rtTracking || !hsiValidPoint(p) || hsiNeedsInitialLegFix) return;
  const leg=hsiRouteInfo();
  if (!leg) return;
  const off=computeOffset(p,leg.A,leg.B);
  if (!off) return;
  // Защита от случайного переключения при стоянке или скачке GPS.
  const moving=Number.isFinite(p.speed) && p.speed>5;
  const accurate=!Number.isFinite(p.acc) || p.acc<=300;
  // На замыкающем участке проверяем направление: рядом с ИПМ возможны два разных участка.
  const courseOK=!Number.isFinite(p.heading)||
    Math.abs(((p.heading-trueBearing(leg.A,leg.B)+540)%360)-180)<100;
  const near=moving && accurate && courseOK && off.lbu<=2500 && off.t>=.985 && distance(p,leg.B)<=3500;
  if (!near) { hsiState.awaitingRouteFix=0;maybeLatchHSIRoute(p,leg);return; }
  hsiSnapCandidate=null;
  if(!leg.route.closed && leg.idx>=routeLegCount(leg.route)-1)return;
  if(Date.now()<hsiManualLegHoldUntil)return;
  hsiState.awaitingRouteFix++;
  if (hsiState.awaitingRouteFix<2 || Date.now()-hsiLastRouteAdvanceAt<7000) return;
  hsiState.legIndex=(leg.idx+1)%routeLegCount(leg.route);
  hsiSnapCandidate=null;
  hsiState.awaitingRouteFix=0;
  hsiLastRouteAdvanceAt=Date.now();
  persistHSISettings();
  recordConfigurationEvent('route-leg-auto');
  renderHSIGuideLine();
  updateNavUI();
}
function setHSIMode(next) {
  stopHSICourseHold();
  if(!['direct','route','obs'].includes(next)) return;
  if(next==='obs' && hsiState.mode!=='obs') {
    const guidance=getHSIGuidance();
    if(guidance){
      hsiState.obsCourse=guidance.courseMag;
      if(guidance.mode==='route')hsiState.obsRef='route:'+hsiState.routeKey+':'+(hsiState.legIndex+1);
      else hsiState.obsRef='target';
      hsiState.obsAnchor={lat:guidance.reference.lat,lon:guidance.reference.lon};
    } else if(!hsiValidPoint(hsiState.obsAnchor)) {
      const p=hsiCurrentFix();
      if(p){hsiState.obsRef='position';hsiState.obsAnchor={lat:p.lat,lon:p.lon};}
    }
  }
  hsiState.mode=next;
  hsiState.awaitingRouteFix=0;
  if (next==='route' && hsiState.routeKey) {
    const fix=hsiCurrentFix();
    if (fix) hsiState.legIndex=hsiRouteBestLeg(ROUTES[hsiState.routeKey],fix);
    hsiNeedsInitialLegFix=!fix;
  }
  persistHSISettings();
  recordConfigurationEvent('hsi-mode');
  updateNavUI();updateRTUI();renderHSIGuideLine();refreshHSIPanel();
}
function selectHSIRoute(key) {
  if(!Object.prototype.hasOwnProperty.call(ROUTES,key)) {
    hsiState.routeKey=''; hsiState.legIndex=0; hsiNeedsInitialLegFix=false;
  } else {
    hsiState.routeKey=key;
    const fix=hsiCurrentFix();
    hsiState.legIndex=fix?hsiRouteBestLeg(ROUTES[key],fix):0;
    hsiNeedsInitialLegFix=!fix;
    const toggle=document.getElementById('route'+key);
    if(toggle && !toggle.checked){toggle.checked=true;renderRoutes();}
  }
  hsiState.awaitingRouteFix=0;
  hsiLastRouteAdvanceAt=0;hsiManualLegHoldUntil=0;hsiSnapCandidate=null;
  persistHSISettings();recordConfigurationEvent('route-selected');
  updateNavUI();updateRTUI();renderHSIGuideLine();refreshHSIPanel();
}
function makeHSIReferenceOptions() {
  const items=[{key:'target',name:'Выбранная цель'}, {key:'position',name:'Положение при установке'}];
  PRESET.filter(a=>navaidHasCoordinates(a)&&!navaidIsDmeOnly(a)).forEach(p=>items.push({key:'stationid:'+p.id,name:p.name}));
  Object.entries(ROUTES).forEach(([key,r])=>(r.custom?r.points:r.points.slice(0,-1)).forEach((p,i)=>
    items.push({key:'route:'+key+':'+i,name:r.name+' · '+(i+1)+' '+p.name})));
  return items;
}
function hsiResolveRef(spec) {
  if(spec==='position'){
    const p=hsiCurrentFix();return hsiValidPoint(p)?{lat:p.lat,lon:p.lon}:null;
  }
  if(spec==='target')return hsiValidPoint(navTarget)?{...navTarget}:null;
  const stable=/^stationid:([a-z0-9-]+)$/.exec(spec);
  if(stable){const aid=navaidCatalog.find(a=>a.id===stable[1]);return navaidHasCoordinates(a)?{lat:aid.lat,lon:aid.lon}:null;}
  let m=/^station:(\d+)$/.exec(spec);
  if(m){const p=PRESET[+m[1]];return p?{lat:p.lat,lon:p.lon}:null;}
  m=/^route:([A-Z0-9_]+):(\d+)$/.exec(spec);
  if(m){const p=ROUTES[m[1]]?.points[+m[2]];return p?{lat:p.lat,lon:p.lon}:null;}
  return null;
}
function setHSIReference(spec) {
  const p=hsiResolveRef(spec);
  if(!p){alert('Для выбранной опорной точки пока нет координат. Сначала задайте цель или получите GPS.'); refreshHSIPanel();return;}
  hsiState.obsRef=spec;hsiState.obsAnchor=p;
  persistHSISettings();recordConfigurationEvent('obs-anchor');
  updateNavUI();updateRTUI();renderHSIGuideLine();refreshHSIPanel();
}
let hsiRepeatDelay = null;
let hsiRepeatInterval = null;
let hsiPointerStepAt = 0;
function stepHSICourse(n) { enterHSICourse(norm360(Math.round(hsiState.obsCourse)+n)); }
function stopHSICourseHold() {
  clearTimeout(hsiRepeatDelay); clearInterval(hsiRepeatInterval);
  hsiRepeatDelay = hsiRepeatInterval = null;
}
function startHSICourseHold(e, n) {
  if (e.button !== undefined && e.button !== 0) return;
  if (hsiState.mode !== 'obs') return;
  e.preventDefault();
  stopHSICourseHold();
  hsiPointerStepAt = Date.now();
  if (e.currentTarget.setPointerCapture) {
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
  }
  stepHSICourse(n);
  hsiRepeatDelay = setTimeout(() => {
    hsiRepeatDelay = null;
    hsiRepeatInterval = setInterval(() => {
      const seconds=(Date.now()-hsiPointerStepAt)/1000;
      stepHSICourse(n*(seconds>=2?3:1));
    }, 90);
  }, 430);
}
function clickHSICourse(e, n) {
  // Pointer event already changed the course; click only handles keyboard activation.
  if (e.detail === 0) stepHSICourse(n);
}
function enterHSICourse(v) {
  const text=String(v).trim();
  const c=Number(text);
  if(!/^\d{1,3}$/.test(text) || !Number.isFinite(c) || c<0 || c>359){
    document.getElementById('hsiCourseInput').value=String(Math.round(hsiState.obsCourse));
    refreshHSIPanel();return;
  }
  if(hsiState.mode!=='obs')return;
  hsiState.obsCourse=c;
  persistHSISettings();recordConfigurationEvent('obs-course');
  updateNavUI();updateRTUI();renderHSIGuideLine();refreshHSIPanel();
}
function persistHSISettings() {
  try {localStorage.setItem(HSI_SETTINGS_KEY,JSON.stringify({mode:hsiState.mode,
    routeKey:hsiState.routeKey,legIndex:hsiState.legIndex,obsCourse:hsiState.obsCourse,
    obsRef:hsiState.obsRef,obsAnchor:hsiState.obsAnchor,scaleKm:hsiState.scaleKm}));}catch(e){}
}
function loadHSISettings() {
  try {
    const o=JSON.parse(localStorage.getItem(HSI_SETTINGS_KEY)||'null');if(!o)return;
    if(['direct','route','obs'].includes(o.mode))hsiState.mode=o.mode;
    if(Object.prototype.hasOwnProperty.call(ROUTES,o.routeKey))hsiState.routeKey=o.routeKey;
    if(Number.isInteger(o.legIndex)&&o.legIndex>=0)hsiState.legIndex=o.legIndex;
    if(Number.isFinite(o.obsCourse))hsiState.obsCourse=norm360(o.obsCourse);
    if(typeof o.obsRef==='string')hsiState.obsRef=o.obsRef;
    if(hsiValidPoint(o.obsAnchor))hsiState.obsAnchor=o.obsAnchor;
    hsiNeedsInitialLegFix=hsiState.mode==='route' && !!hsiState.routeKey;
    hsiState.scaleKm=o.scaleKm===1?1:5;
  }catch(e){console.warn('HSI settings:',e);}
}
function renderHSIGuideLine() {
  if(hsiGuideLine){map.removeLayer(hsiGuideLine);hsiGuideLine=null;}
  if(hsiState.mode==='direct')return;
  const g=getHSIGuidance();if(!g)return;
  hsiGuideLine=L.polyline([[g.from.lat,g.from.lon],[g.to.lat,g.to.lon]],{
    color:g.mode==='obs'?'#bd6fe5':'#ffb94a',weight:4,opacity:.92,
    dashArray:g.mode==='obs'?'11,7':null, interactive:false
  }).addTo(map);
}
function guidanceSummaryHtml(p) {
  const g=getHSIGuidance();
  if(!g)return hsiState.mode==='route'
    ? 'ROUTE: выберите маршрут в HSI.'
    : 'OBS: выберите опорную точку или получите GPS.';
  const dev=hsiDeviation(p,g);
  let html='<b>'+g.mode.toUpperCase()+'</b>: '+g.name+'<br>'+
    '<b>ЗМПУ:</b> '+g.courseMag.toFixed(0)+'°';
  if(dev){html+='<br><b>ЛБУ:</b> '+fmtDist(dev.absKm*1000)+
    (dev.side==='left'?' влево':dev.side==='right'?' вправо':' на линии')+
    ' · <b>'+dev.toFrom+'</b>';}
  if(g.reference && p) html+='<br><b>До точки:</b> '+(distance(p,g.reference)/1000).toFixed(1)+' км';
  if(p)html+=freshnessWarning(p);
  return html;
}
function buildHSISelects() {
  const r=document.getElementById('hsiRouteSelect');
  const routeSignature=activeRegionChoice+'|'+Object.entries(ROUTES).map(([key,v])=>key+':'+v.name+':'+v.points.length).join('|');
  if(r.dataset.signature!==routeSignature){
    r.innerHTML='<option value="">Выберите маршрут</option>';
    Object.entries(ROUTES).filter(([key])=>regionalKeyIsVisible(key)||key===hsiState.routeKey).forEach(([key,route])=>r.add(new Option(route.name,key)));
    r.dataset.signature=routeSignature;
  }
  const legSelect=document.getElementById('hsiLegSelect');
  const selectedRoute=ROUTES[hsiState.routeKey];
  const legSignature=hsiState.routeKey+':'+(selectedRoute?.points.length||0)+':'+(selectedRoute?.closed?'1':'0');
  if(legSelect&&legSelect.dataset.signature!==legSignature){
    legSelect.innerHTML='';
    if(selectedRoute)for(let i=0;i<routeLegCount(selectedRoute);i++){
      const a=selectedRoute.points[i],b=selectedRoute.points[(i+1)%selectedRoute.points.length];
      legSelect.add(new Option((i+1)+'. '+a.name+' → '+b.name,String(i)));
    }
    legSelect.dataset.signature=legSignature;
  }
  const ref=document.getElementById('hsiObsReference');
  if(ref.dataset.signature!==routeSignature){
    ref.innerHTML='';
    makeHSIReferenceOptions().forEach(x=>ref.add(new Option(x.name,x.key)));
    ref.dataset.signature=routeSignature;
  }
}
function toggleHSIScale(){
  hsiState.scaleKm=hsiState.scaleKm===5?1:5;
  persistHSISettings();
  refreshHSIPanel();
}
function refreshHSIPanel() {
  const panel=document.getElementById('hsiPanel'); if(!panel)return;
  document.querySelectorAll('[data-hsi-mode]').forEach(btn=>{
    const active=btn.dataset.hsiMode===hsiState.mode;
    btn.classList.toggle('active',active);btn.setAttribute('aria-pressed',active?'true':'false');
  });
  const navSummary=document.getElementById('hsiNavSummary');
  if(navSummary)navSummary.textContent=hsiState.mode==='route'
    ?'ROUTE · '+(hsiRouteInfo()?.route.name||'выберите маршрут')
    :hsiState.mode==='obs'?'OBS · '+Math.round(hsiState.obsCourse)+'°':'DIRECT · цель на карте';
  buildHSISelects();
  const routeControls=document.getElementById('hsiRouteControls');
  const obsControls=document.getElementById('hsiObsControls');
  routeControls.hidden=hsiState.mode!=='route';obsControls.hidden=hsiState.mode!=='obs';
  const routeSelect=document.getElementById('hsiRouteSelect');routeSelect.value=hsiState.routeKey;
  const leg=hsiRouteInfo();
  document.getElementById('hsiLegRead').textContent=leg
    ? (leg.idx+1)+'. '+leg.A.name+' → '+leg.B.name
    : '—';
  const legSelect=document.getElementById('hsiLegSelect');if(legSelect&&leg)legSelect.value=String(leg.idx);
  const obsRefSelect=document.getElementById('hsiObsReference');
  if([...obsRefSelect.options].some(o=>o.value===hsiState.obsRef))obsRefSelect.value=hsiState.obsRef;
  document.getElementById('hsiCourseManual').hidden=hsiState.mode!=='obs';
  document.getElementById('hsiCourseAuto').hidden=hsiState.mode==='obs';
  const input=document.getElementById('hsiCourseInput');
  if(document.activeElement!==input)input.value=String(Math.round(hsiState.obsCourse));
  document.getElementById('hsiCourseAuto').firstElementChild.lastElementChild.textContent=
    hsiState.mode==='obs'?'ЗМПУ':'ЗМПУ (авто)';
  // Четыре риски и край линии — пятое деление: ±5 или ±1 км.
  const g=getHSIGuidance(), p=hsiCurrentFix();
  const d=hsiDeviation(p,g);
  const txt=document.getElementById('hsiXtk');
  const courseTxt=document.getElementById('hsiCourseRead');
  courseTxt.textContent=g?String(Math.round(g.courseMag)).padStart(3,'0')+'°':'—°';
  document.getElementById('hsiFromToName').textContent=g?g.name:'Нет активной ЛЗП';
  document.getElementById('hsiToFrom').textContent=d?d.toFrom:'—';
  const label=d?(d.absKm<1?(d.absKm*1000).toFixed(0)+' м':d.absKm.toFixed(2)+' км'):'—';
  txt.textContent='ЛБУ '+label+(d?(d.side==='left'?' · ЛЕВЕЕ':d.side==='right'?' · ПРАВЕЕ':''):'');
  const x=d?Math.max(-140,Math.min(140,d.signedKm/hsiState.scaleKm*140)):0;
  document.getElementById('hsiCdiNeedle').setAttribute('transform','translate('+x.toFixed(1)+' 0)');
  // CDI-планка отклоняется к ЛЗП: самолёт левее линии => планка справа.
  document.getElementById('hsiScaleLeft').textContent='−'+hsiState.scaleKm+' км';
  document.getElementById('hsiScaleRight').textContent='+'+hsiState.scaleKm+' км';
  document.getElementById('hsiScaleToggle').setAttribute('aria-label','Шкала ЛБУ ±'+hsiState.scaleKm+' км. Нажмите для изменения диапазона.');
  const distanceEl=document.getElementById('hsiDistance');
  const distanceLabel=g?.mode==='route'?'До ППМ':g?.mode==='direct'?'До цели':'До точки';
  const distM=(g&&p&&hsiValidPoint(g.reference))?distance(p,g.reference):null;
  distanceEl.textContent=distanceLabel+' '+(distM===null?'—':fmtDist(distM));
}
// Режим компактного индикатора не меняет расчет ЛБУ/курса и выбор маршрута.
function toggleHSICompact() {
  const panel=document.getElementById('hsiPanel');
  const compact=panel.classList.toggle('compact');
  const btn=document.getElementById('hsiCompactToggle');
  btn.textContent=compact?'▢':'▁';
  btn.setAttribute('aria-label',compact?'Развернуть HSI':'Свернуть HSI');
  btn.setAttribute('title',compact?'Развернуть HSI':'Компактный HSI');
  btn.setAttribute('aria-pressed',compact?'true':'false');
  requestAnimationFrame(()=>centerFollowedAircraft(false));
}
function openHSI() {
  hideHudSettings();
  const el=document.getElementById('hsiPanel');
  const hud=document.getElementById('hudContainer');
  el.classList.toggle('no-hud',hud.classList.contains('hidden'));
  el.classList.remove('hidden');refreshHSIPanel();
  // Дождаться размеров панели после открытия и поднять самолёт над ней.
  requestAnimationFrame(() => centerFollowedAircraft(false));
  document.getElementById('hsiClose').focus();
}
function closeHSI() {
  stopHSICourseHold();
  document.getElementById('hsiPanel').classList.add('hidden');
  // После закрытия HSI возвращаем обычное центрирование на самолёт.
  centerFollowedAircraft(false);
}
// Подстраиваем положение при повороте телефона и изменении высоты панели HSI.
window.addEventListener('resize', () => requestAnimationFrame(() => centerFollowedAircraft(false)));
if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(() => {
    const panel = document.getElementById('hsiPanel');
    if (panel && !panel.classList.contains('hidden')) {
      requestAnimationFrame(() => centerFollowedAircraft(false));
    }
  }).observe(document.getElementById('hsiPanel'));
}
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeHSI();});
// === КОНЕЦ БЛОКА 34-B ===

// Запись настроек, которые действительно действовали на каждом участке полёта.
// Используются для последующего восстановления расчётных МК, УС и заданной TAS.
function getWindNavConfiguration() {
  const num=id=>{const x=document.getElementById(id).value.trim().replace(',','.');return x!==''&&Number.isFinite(Number(x))?Number(x):null;};
  const g=getHSIGuidance();
  const delta=num('windDir'), u=getWindSpeedKmh(), tasNav=num('airspeed');
  const tasRT=getTASKmh();
  const rtCourse=num('courseRT');
  let planned=null;
  if(g&&delta!==null&&Number.isFinite(u)&&tasNav!==null&&tasNav>0){
    const uv=norm180(g.courseMag-delta);
    const sinUS=(u/tasNav)*Math.sin(toRad(uv));
    if(Math.abs(sinUS)<=1){
      const us=toDeg(Math.asin(sinUS));
      planned={desiredTrackMagDeg:g.courseMag,windCorrectionDeg:us,
        projectedMagHeadingDeg:norm360(g.courseMag-us),
        projectedGroundspeedKmh:tasNav*Math.cos(toRad(us))+u*Math.cos(toRad(uv))};
    } else planned={desiredTrackMagDeg:g.courseMag,unachievableCrosswind:true};
  }
  return {
    windFromMagDeg:delta,windSpeedKmh:Number.isFinite(u)?u:null,
    displayedWindUnit:document.getElementById('windSpeedUnit').checked?'ms':'kmh',
    navTrueAirspeedKmh:tasNav,rtTrueAirspeedKmh:Number.isFinite(tasRT)?tasRT:null,
    enteredMagCourseDeg:rtCourse,magneticDeclinationDeg:getDecl(),
    guidance:g?{mode:g.mode,desiredTrackMagDeg:g.courseMag,
      from:{lat:g.from.lat,lon:g.from.lon},to:{lat:g.to.lat,lon:g.to.lon},
      reference:{lat:g.reference.lat,lon:g.reference.lon},
      routeKey:g.routeKey||null,legIndex:Number.isInteger(g.index)?g.index:null}:null,
    calculated:planned
  };
}
function recordConfigurationEvent(reason) {
  const flight=getActiveFlight();
  if(!rtTracking||!flight)return;
  const config=getWindNavConfiguration();
  const events=flight.settingsEvents||(flight.settingsEvents=[]);
  if(events.length&&JSON.stringify(events[events.length-1].config)===JSON.stringify(config))return;
  events.push({t:Date.now(),reason,config});
  rtFlightLog.downloaded=false;
  saveFlightLog(true);
}
function saveWindNavPreference() {
  try {localStorage.setItem(WIND_NAV_KEY,JSON.stringify({
    windDir:document.getElementById('windDir').value,
    windSpd:document.getElementById('windSpd').value,
    windSpeedUnit:document.getElementById('windSpeedUnit').checked?'ms':'kmh',
    airspeed:document.getElementById('airspeed').value
  }));}catch(e){}
}
function loadWindNavPreference() {
  try {const o=JSON.parse(localStorage.getItem(WIND_NAV_KEY)||'null');if(!o)return;
    for(const key of ['windDir','windSpd','airspeed'])if(typeof o[key]==='string')document.getElementById(key).value=o[key];
    if(['ms','kmh'].includes(o.windSpeedUnit))document.getElementById('windSpeedUnit').checked=o.windSpeedUnit==='ms';
  }catch(e){}
}
function navConfigurationChanged(reason) {
  saveWindNavPreference();
  // Не пишем незаконченные числа после каждой клавиши. При потере фокуса — сразу,
  // иначе после короткой паузы. Изменение применённых данных попадёт в журнал.
  if(windChangeDebounce)clearTimeout(windChangeDebounce);
  if(reason==='change')recordConfigurationEvent('settings-edited');
  else windChangeDebounce=setTimeout(()=>recordConfigurationEvent('settings-edited'),900);
}
function setupConfigurationTracking() {
  for(const id of ['windDir','windSpd','airspeed','courseRT','windTAS']){
    const el=document.getElementById(id);
    el.addEventListener('input',()=>navConfigurationChanged('input'));
    el.addEventListener('change',()=>navConfigurationChanged('change'));
  }
  document.getElementById('tasUnit').addEventListener('change',()=>navConfigurationChanged('change'));
}

// === БЛОК 35: RTNAV ===
function toggleRT() { if(simActive){stopSimulator();return;} if (rtTracking) stopRT(); else startRT(); }

// Формат v2: один журнал смены, отдельный массив точек для каждого запуска РВ.
// Дата создания журнала не меняется, пока не выполнена «Очистить трек РВ».
function makeNewFlightLog() {
  return {
    format: 'naebacia-flight-log', version: 3,
    createdAt: Date.now(), nextFlightId: 1,
    downloaded: false, flights: []
  };
}

function getActiveFlight() {
  if (!rtFlightLog || rtSessionId === null) return null;
  return rtFlightLog.flights.find(f => f.id === rtSessionId) || null;
}

function beginFlightSegment() {
  if (!rtFlightLog) rtFlightLog = makeNewFlightLog();
  const flight = {
    id: rtFlightLog.nextFlightId++, startedAt: Date.now(),
    endedAt: null, status: 'recording', points: [], settingsEvents: []
  };
  rtFlightLog.flights.push(flight);
  rtSessionId = flight.id;
  rtFlightLog.downloaded = false;
  return flight;
}

function getFlightPointCount() {
  return rtFlightLog ? rtFlightLog.flights.reduce((n, f) => n + f.points.length, 0) : 0;
}

function rebuildVisibleTrack() {
  rtTrack = [];
  if (!rtFlightLog) return;
  for (const flight of rtFlightLog.flights) {
    for (const p of flight.points) rtTrack.push({ ...p, flightId: flight.id });
  }
  rtTrack = rtTrack.slice(-RT_MAX_POINTS);
}

function startRT() {
  if(simActive){stopSimulator();}
  if (!navigator.geolocation) { alert('Геолокация не поддерживается.'); return; }
  if (rtTracking) return;
  if (rtLogSaveWarning && !rtFlightLog) {
    alert('Прежний журнал не удалось прочитать. Новая запись может его перезаписать. Сначала сохраните резервную копию данных браузера.');
    return;
  }
  // Новый старт — новый сегмент того же журнала. Старые полёты не удаляем.
  rtCurrentPosition = null;
  gpsSignalIssue=''; gpsRejectedSamples=0;
  beginFlightSegment();
  rtLogSaveWarning = '';
  saveFlightLog(true);
  try { localStorage.removeItem(RT_TRACK_KEY); } catch (e) {}
  renderRTTrack();
  renderRTMarker();
  rtTracking = true;
  document.getElementById('rtToggleBtn').innerHTML = '<b>⏸ Стоп РВ</b>';
  document.getElementById('rtToggleBtn').classList.remove('gps');
  document.getElementById('rtToggleBtn').classList.add('stop');

  try {
    rtWatchId = navigator.geolocation.watchPosition(
      onRTPosition, onRTError,
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  } catch (err) {
    stopRT();
    const el = document.getElementById('rt-result');
    el.classList.add('error');
    el.textContent = '⚠️ Не удалось запустить GPS: ' + err.message;
    return;
  }
  document.getElementById('rt-result').innerHTML = 'Определение позиции...';
  document.getElementById('rt-result').classList.remove('error');
  requestWakeLock();
  updateRTUI();
  updateSpeedHudVisibility();
  recordConfigurationEvent('flight-start');
  updateFlightLogUI();
}

function stopRT() {
  if (rtWatchId !== null) {
    navigator.geolocation.clearWatch(rtWatchId);
    rtWatchId = null;
  }
  rtTracking = false;
  gpsSignalIssue=''; updateGpsQualityIndicator();
  if (windMeasuring) cancelWindMeasure();
  const flight = getActiveFlight();
  if (flight && flight.status === 'recording') {
    flight.endedAt = Date.now();
    flight.status = 'completed';
  }
  rtSessionId = null;
  saveFlightLog(true);
  document.getElementById('rtToggleBtn').innerHTML = '<b>▶ Старт РВ</b>';
  document.getElementById('rtToggleBtn').classList.remove('stop');
  document.getElementById('rtToggleBtn').classList.add('gps');
  releaseWakeLock();
  renderRTMarker();
  updateRTUI();
  updateSpeedHudVisibility();
  updateMapOrientation();
  updateFlightLogUI();
}

function finiteOrNull(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

// === Контроль качества GPS (индикатор и защита журнала) ===
function gpsQualityState() {
  if (simActive) return {level:'sim',label:'SIM · виртуальная позиция (без RAIM/GPS-проверок)'};
  if (!rtTracking) return {level:'off', label:'РВ выключена'};
  if (gpsSignalIssue) return {level:'red', label:gpsSignalIssue};
  if (!rtCurrentPosition) return {level:'red', label:'Нет подтверждённой позиции GPS'};
  const ageSec = (Date.now()-rtCurrentPosition.t)/1000;
  if (ageSec > GPS_STALE_SEC) return {level:'red', label:'GPS устарел: '+Math.round(ageSec)+' с'};
  if (ageSec > GPS_WARNING_AGE_SEC) return {level:'amber', label:'GPS давно не обновлялся: '+Math.round(ageSec)+' с'};
  const acc=rtCurrentPosition.acc;
  if (!Number.isFinite(acc)) return {level:'amber', label:'GPS: точность неизвестна'};
  if (acc > GPS_WARNING_ACCURACY_M) return {level:'amber', label:'GPS: точность ±'+Math.round(acc)+' м'};
  return {level:'good', label:'GPS: точность ±'+Math.round(acc)+' м'};
}
function updateGpsQualityIndicator() {
  const state=gpsQualityState();
  const badge=document.getElementById('gpsQualityBadge');
  if (badge) {
    const panel=document.getElementById('panel');
    const show=(state.level==='red'||state.level==='amber') && (!panel || panel.classList.contains('hidden'));
    badge.hidden=!show;
    badge.className='gps-quality-badge'+(document.getElementById('toggleBtn')?.classList.contains('menu-right')?' menu-right':'')+(show?' '+state.level:'');
    badge.title=state.label;
    badge.setAttribute('aria-label',state.label);
  }
  const text=document.getElementById('rt-gps-status');
  if (text) {
    text.textContent=state.level==='sim'?'🟣 SIM · виртуальная позиция (не GPS)':state.level==='good'?'🛰 GPS: сигнал пригоден':
      state.level==='off'?'':(state.level==='amber'?'🟡 🛰 ':'🔴 🛰 ')+state.label;
    text.className='gps-quality-text '+state.level;
  }
  if(state.level!=='good'&&state.level!=='sim'&&mapRotationAvailable&&typeof map.stopHeadingUp==='function')map.stopHeadingUp();
}
function rejectGpsSample(reason) {
  gpsRejectedSamples++;
  gpsSignalIssue=reason;
  updateGpsQualityIndicator();
  updateRTUI();
}
function gpsPointIsImplausible(last, lat, lon, t, speed, acc) {
  if (!last || !Number.isFinite(last.t) || t<=last.t) return false;
  const dt=(t-last.t)/1000;
  // Длинный перерыв не даёт права считать прямую между точками пройденным треком.
  if (dt>GPS_TRACK_GAP_SEC) return false;
  const delta=distance(last,{lat,lon});
  const uncertainty=(Math.max(0,acc||0)+Math.max(0,last.acc||0))*3;
  if (delta<=Math.max(150,uncertainty)) return false;
  // Не доверяем и самому speed из GPS: он тоже может ошибочно зашкалить.
  return delta/dt>GPS_SUSPICIOUS_SPEED_MPS;
}
// === Конец контроля качества GPS ===

function onRTPosition(pos) {
  if (!rtTracking||simActive) return;
  const flight = getActiveFlight();
  if (!flight) return;
  const lat = pos.coords.latitude;
  const lon = pos.coords.longitude;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
  const acc = finiteOrNull(pos.coords.accuracy);
  const speed = finiteOrNull(pos.coords.speed);
  const heading = finiteOrNull(pos.coords.heading);
  const alt = finiteOrNull(pos.coords.altitude); // WGS84, не QNH
  const altAcc = finiteOrNull(pos.coords.altitudeAccuracy);
  const receivedAt = Date.now();
  const t = Number.isFinite(pos.timestamp) && pos.timestamp > 0 ? pos.timestamp : receivedAt;
  const last = flight.points.length ? flight.points[flight.points.length - 1] : null;
  // Сначала проверка качества: отброшенные координаты не меняют HSI, цель, маркер и журнал.
  if (t > receivedAt + 10000 || receivedAt-t > GPS_STALE_SEC*1000) {
    rejectGpsSample('Непригодное время GPS-позиции'); return;
  }
  if (acc !== null && (acc<0 || acc>GPS_REJECT_ACCURACY_M)) {
    rejectGpsSample('GPS: низкая точность'+(acc===null?'':' ±'+Math.round(acc)+' м')); return;
  }
  if (last && t<=last.t) return; // повторный или старый отсчёт не является новой точкой.
  if (gpsPointIsImplausible(last,lat,lon,t,speed,acc)) {
    rejectGpsSample('Подозрительный скачок GPS — точка отклонена'); return;
  }
  gpsSignalIssue='';
  // Каждый полёт начинается собственной первой точкой: предыдущий полёт не влияет на фильтр.
  const validNewTime = !last || t > last.t;
  let shouldAdd = false;
  if (validNewTime && !last) shouldAdd = true;
  else if (validNewTime && distance(last, { lat, lon }) >= RT_MIN_STEP_M) shouldAdd = true;
  else if (validNewTime && t - last.t >= 5000) shouldAdd = true;

  if (shouldAdd) {
    const sample = { lat, lon, t, speed, heading, acc, alt, altAcc,
      breakBefore: !!last && (t-last.t) > GPS_TRACK_GAP_SEC*1000 };
    flight.points.push(sample);
    rtFlightLog.downloaded = false;
    rtTrack.push({ ...sample, flightId: flight.id });
    if (rtTrack.length > RT_MAX_POINTS) rtTrack.shift();
    saveFlightLog(flight.points.length === 1);
    renderRTTrack();
  }
  rtCurrentPosition = { lat, lon, t, speed, heading, acc };
  if(Number.isFinite(acc))acceptGoodGpsPoint(rtCurrentPosition);
  updateGpsQualityIndicator();
  updateMapOrientation();
  // Если цель была поставлена без определения места, начало DIRECT фиксируется
  // на первом полученном положении и затем больше не перемещается.
  if (hsiState.mode === 'direct' && navTarget && !navLineStart) {
    navLineStart = { lat, lon };
    recordConfigurationEvent('direct-start-fixed');
    updateNavUI();
  }
  // Маршрут выбирается вручную; GPS определяет текущий участок при первом
  // позиционировании и затем переключает его при прохождении ППМ.
  if (hsiState.mode==='route' && hsiNeedsInitialLegFix && hsiState.routeKey &&
      receivedAt>=t && receivedAt-t<=GPS_STALE_SEC*1000 &&
      (!Number.isFinite(acc) || acc<=300)) {
    hsiState.legIndex=hsiRouteBestLeg(ROUTES[hsiState.routeKey],rtCurrentPosition);
    hsiNeedsInitialLegFix=false;
    hsiState.awaitingRouteFix=0;
    persistHSISettings();
    recordConfigurationEvent('route-leg-initial');
    renderHSIGuideLine();
  } else if (receivedAt>=t && receivedAt-t<=GPS_STALE_SEC*1000) {
    maybeAdvanceHSIRoute(rtCurrentPosition);
  }
  if (windMeasuring) windMeasureData.push({ lat, lon, t });

  renderRTMarker();
  updateRTUI();
  updateFlightLogUI();
  refreshOpenPopup();
  refreshHSIPanel();
  if (isFollowOn() && currentTab === 'rtnav') centerFollowedAircraft(false);
}

function onRTError(err) {
  if(simActive)return;
  let msg = '⚠️ Ошибка GPS: ';
  switch (err.code) {
    case err.PERMISSION_DENIED: msg += 'доступ к геолокации запрещён.'; break;
    case err.POSITION_UNAVAILABLE: msg += 'GPS недоступен.'; break;
    case err.TIMEOUT: msg += 'превышено время ожидания.'; break;
    default: msg += err.message;
  }
  const el = document.getElementById('rt-result');
  el.classList.add('error');
  el.textContent = msg;
  gpsSignalIssue=msg;
  updateGpsQualityIndicator();
}

function saveFlightLog(force) {
  if (!rtFlightLog) return;
  const now = Date.now();
  if (!force && now - lastFlightSaveAt < FLIGHT_SAVE_INTERVAL_MS) return;
  try {
    localStorage.setItem(FLIGHT_LOG_KEY, JSON.stringify(rtFlightLog));
    lastFlightSaveAt = now;
    rtLogSaveWarning = '';
  } catch (e) {
    rtLogSaveWarning = '⚠ Не удалось сохранить журнал на телефоне. Скачайте JSON до закрытия страницы.';
  }
}

function normalizeStoredPoint(p) {
  const lat = Number(p.lat), lon = Number(p.lon);
  const t = Number(p.t);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(t)) return null;
  return {
    lat, lon, t,
    speed: finiteOrNull(p.speed), heading: finiteOrNull(p.heading),
    acc: finiteOrNull(p.acc), alt: finiteOrNull(p.alt), altAcc: finiteOrNull(p.altAcc),
    breakBefore: p.breakBefore === true
  };
}

function migrateOldFlightLog(parsed) {
  // Сохраняем точки v1.56, где весь журнал был одним массивом points.
  if (parsed.version >= 2 && Array.isArray(parsed.flights)) {
    const flights = parsed.flights.map((f, index) => ({
      id: Number.isInteger(f.id) ? f.id : index + 1,
      startedAt: f.startedAt, endedAt: f.endedAt ?? null,
      status: f.status || 'completed',
      points: Array.isArray(f.points) ? f.points.map(normalizeStoredPoint).filter(Boolean) : [],
      settingsEvents: Array.isArray(f.settingsEvents) ? f.settingsEvents.filter(e => e && Number.isFinite(e.t)).map(e => ({t:e.t,reason:e.reason,config:e.config})) : []
    }));
    return {
      format: 'naebacia-flight-log', version: 3,
      createdAt: parsed.createdAt || (flights[0] && flights[0].startedAt) || Date.now(),
      nextFlightId: Math.max(0, ...flights.map(f => f.id)) + 1,
      downloaded: !!parsed.downloaded, flights
    };
  }
  if (Array.isArray(parsed.points)) {
    const points = parsed.points.map(normalizeStoredPoint).filter(Boolean);
    const startedAt = parsed.startedAt || (points[0] && points[0].t) || Date.now();
    return {
      format: 'naebacia-flight-log', version: 3,
      createdAt: startedAt, nextFlightId: 2,
      downloaded: !!parsed.downloaded,
      flights: [{ id: 1, startedAt, endedAt: parsed.endedAt ?? null,
        status: parsed.status || 'completed', points, settingsEvents: [] }]
    };
  }
  return null;
}

function loadRTTrack() {
  try {
    const raw = localStorage.getItem(FLIGHT_LOG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.format !== 'naebacia-flight-log') throw new Error('Неподдерживаемый формат журнала');
      rtFlightLog = migrateOldFlightLog(parsed);
      if (!rtFlightLog) throw new Error('Не удалось прочитать журнал');
      let interrupted = parsed.version !== 3;
      for (const flight of rtFlightLog.flights) {
        if (flight.status === 'recording') {
          flight.status = 'interrupted';
          flight.endedAt = flight.points.length ? flight.points[flight.points.length-1].t : flight.startedAt;
          interrupted = true;
        }
      }
      rebuildVisibleTrack();
      if (interrupted) saveFlightLog(true);
      return;
    }
    // Совместимость со старым РВ до v1.56: переносим трек в первый сегмент.
    const old = localStorage.getItem(RT_TRACK_KEY);
    if (old) {
      const points = JSON.parse(old);
      if (Array.isArray(points) && points.length) {
        const valid = points.map(normalizeStoredPoint).filter(Boolean);
        if (valid.length) {
          rtFlightLog = makeNewFlightLog();
          rtFlightLog.createdAt = valid[0].t;
          rtFlightLog.nextFlightId = 2;
          rtFlightLog.flights.push({ id: 1, startedAt: valid[0].t,
            endedAt: valid[valid.length-1].t, status: 'imported', points: valid, settingsEvents: [] });
          rebuildVisibleTrack();
          saveFlightLog(true);
        }
      }
    }
  } catch (e) {
    // Не уничтожаем нечитаемые данные в localStorage и не перезаписываем их автоматически.
    rtFlightLog = null; rtTrack = [];
    rtLogSaveWarning = '⚠ Не удалось прочитать прежний журнал. Сохранённые данные не удалены; сначала сделайте резервную копию браузера.';
  }
}

function saveRTTrack() { saveFlightLog(); }

function clearRTTrack() {
  if(simActive){
    if(!confirm('Очистить только виртуальный трек SIM? Настоящий журнал РВ останется без изменений.'))return;
    simTrack=[];simLastTraceAt=0;renderRTTrack();updateRTUI();return;
  }
  if (getFlightPointCount() > 0) {
    if (!confirm('Очистить весь трек и все полёты в журнале? Убедитесь, что нужный JSON сохранён.')) return;
  }
  rtTrack = [];
  rtCurrentPosition = null;
  rtSessionId = null;
  rtFlightLog = null;
  rtLogSaveWarning = '';
  try {
    localStorage.removeItem(RT_TRACK_KEY);
    localStorage.removeItem(FLIGHT_LOG_KEY);
  } catch (e) {}
  if (rtTracking) {
    beginFlightSegment(); // При активном РВ очистка начинает свежий пустой журнал.
    saveFlightLog(true);
  }
  renderRTTrack();
  renderRTMarker();
  updateRTUI();
  updateFlightLogUI();
  document.getElementById('rt-result').textContent = 'Трек РВ очищен.';
  document.getElementById('rt-result').classList.remove('error');
}

function flightLogExportObject() {
  if (!rtFlightLog) return null;
  const toIso = t => Number.isFinite(Number(t)) ? new Date(Number(t)).toISOString() : null;
  return {
    format: 'naebacia-flight-log',
    version: 3, appVersion: '1.66',
    source: 'browser-geolocation',
    createdAt: toIso(rtFlightLog.createdAt),
    exportedAt: new Date().toISOString(),
    units: {
      coordinates: 'WGS84 decimal degrees',
      altitude: 'meters above WGS84 ellipsoid (GPS, not barometric/QNH)',
      speed: 'm/s', heading: 'true degrees', accuracy: 'meters'
    },
    flights: rtFlightLog.flights.map(f => ({
      id: f.id,
      startedAt: toIso(f.startedAt),
      endedAt: f.status === 'recording' ? null : toIso(f.endedAt),
      status: rtTracking && f.id === rtSessionId ? 'recording' : f.status,
      settingsHistory: (f.settingsEvents || []).map(e => ({
        timestamp: toIso(e.t), reason: e.reason, configuration: e.config
      })),
      points: f.points.map(p => ({
        timestamp: toIso(p.t),
        latitude: p.lat, longitude: p.lon,
        groundSpeedMps: p.speed ?? null,
        trueTrackDeg: p.heading ?? null,
        horizontalAccuracyM: p.acc ?? null,
        gpsAltitudeM: p.alt ?? null,
        altitudeAccuracyM: p.altAcc ?? null,
        trackBreakBefore: p.breakBefore === true
      }))
    }))
  };
}

function downloadRTLog() {
  if (getFlightPointCount() === 0) {
    alert('Нет записанных GPS-точек. Включите РВ и дождитесь координат.');
    return;
  }
  const json = JSON.stringify(flightLogExportObject(), null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const d = new Date(rtFlightLog.createdAt);
  const stamp = d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' +
    String(d.getDate()).padStart(2,'0') + '_' + String(d.getHours()).padStart(2,'0') + '-' +
    String(d.getMinutes()).padStart(2,'0');
  const a = document.createElement('a');
  a.href = url;
  a.download = 'NAEBACIA_' + stamp + '.json';
  document.body.appendChild(a);
  a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  rtFlightLog.downloaded = true;
  saveFlightLog(true);
  updateFlightLogUI();
}

function updateFlightLogUI() {
  const btn = document.getElementById('downloadRTLogBtn');
  const el = document.getElementById('rt-log-status');
  if (!btn || !el) return;
  const count = getFlightPointCount();
  const flights = rtFlightLog ? rtFlightLog.flights.length : 0;
  btn.disabled = count === 0;
  if (rtLogSaveWarning) {
    el.textContent = rtLogSaveWarning;
    el.classList.add('warning');
  } else {
    el.classList.remove('warning');
    if (simActive) el.textContent = 'SIM: виртуальные точки не сохраняются. Реальных полётов в журнале: '+flights+'.';
    else if (!rtFlightLog || !flights) el.textContent = 'Нет записанного полёта.';
    else if (rtTracking) el.textContent = 'Запись РВ · полётов: ' + flights + ' · точек: ' + count + '.';
    else el.textContent = 'Сохранено полётов: ' + flights + ' · точек: ' + count + '. Новый старт РВ добавит следующий полёт.';
  }
}

const ALTITUDE_PALETTE = ['#e84c4c', '#f58b3d', '#f7c344', '#dfce44', '#91ce49', '#71c96a', '#20bca6', '#20aaae', '#267fdb', '#3674ed'];
function toggleAltitudeView() {
  const enabled = document.getElementById('toggleAltitudeColors').checked;
  try { localStorage.setItem(ALT_COLORS_KEY, enabled ? '1' : '0'); } catch (e) {}
  document.getElementById('altitudeLegend').style.display = enabled ? 'block' : 'none';
  renderRTTrack();
}

function altitudeSegmentColor(a, b, min, max) {
  if (!Number.isFinite(a.alt) || !Number.isFinite(b.alt)) return '#888888';
  // Когда разброс меньше 50 м, не разукрашиваем шум высотомера во все цвета.
  const ratio = max - min < 50 ? 0.5 : Math.max(0, Math.min(1, ((a.alt + b.alt)/2 - min)/(max-min)));
  return ALTITUDE_PALETTE[Math.min(ALTITUDE_PALETTE.length-1, Math.floor(ratio*ALTITUDE_PALETTE.length))];
}

// Трек разбит на полёты: между разными запусками РВ линии не строятся.
function splitRTTrack(points=rtTrack) {
  const segments = [];
  for (const p of points) {
    const last = segments[segments.length - 1];
    if (!last || last[0].flightId !== p.flightId || p.breakBefore) segments.push([p]);
    else last.push(p);
  }
  return segments;
}

function renderRTTrack() {
  const show = currentTab === 'rtnav';
  if (rtLineLayer) { map.removeLayer(rtLineLayer); rtLineLayer = null; }
  if (rtStartMarker) { map.removeLayer(rtStartMarker); rtStartMarker = null; }
  const trace=simActive?simTrack:rtTrack;
  if (!show || trace.length === 0) return;
  const colored = document.getElementById('toggleAltitudeColors').checked;
  const altitudes = trace.map(p => p.alt).filter(v => Number.isFinite(v));
  const min = altitudes.length ? Math.min(...altitudes) : 0;
  const max = altitudes.length ? Math.max(...altitudes) : 0;
  const lines = [], startMarkers = [];
  for (const flightPts of splitRTTrack(trace)) {
    if (!flightPts.length) continue;
    const first = flightPts[0];
    const fullFlight = rtFlightLog && rtFlightLog.flights.find(f => f.id === first.flightId);
    // Если первые точки очень длинного полёта уже вытеснены из карты, ложный «старт» не рисуем.
    if ((simActive&&first===simTrack[0]) || (fullFlight && fullFlight.points.length && fullFlight.points[0].t === first.t)) {
      startMarkers.push(L.marker([first.lat, first.lon], { icon: rtStartIcon(), interactive: false }));
    }
    if (flightPts.length < 2) continue;
    if (!colored) {
      lines.push(L.polyline(flightPts.map(p => [p.lat,p.lon]), {
        color: '#08c', weight: 3, opacity: 0.85, interactive: false
      }));
      continue;
    }
    let currentColor = null, coordinates = null;
    function emit() {
      if (coordinates && coordinates.length >= 2) {
        lines.push(L.polyline(coordinates, { color: currentColor, weight: 4, opacity: 0.9, interactive: false }));
      }
    }
    for (let i=1; i<flightPts.length; i++) {
      const a=flightPts[i-1], b=flightPts[i];
      const c=altitudeSegmentColor(a,b,min,max);
      if (c !== currentColor) {
        emit(); currentColor=c; coordinates=[[a.lat,a.lon],[b.lat,b.lon]];
      } else coordinates.push([b.lat,b.lon]);
    }
    emit();
  }
  rtLineLayer = L.layerGroup(lines).addTo(map);
  rtStartMarker = L.layerGroup(startMarkers).addTo(map);
}

function renderRTMarker() {
  // В режиме SIM тот же маркер используется для виртуального полёта.
  const show = rtTracking;
  if (!show || !rtCurrentPosition) {
    if (rtMarker) { map.removeLayer(rtMarker); rtMarker = null; }
    updateJokeMarker();
    return;
  }
  // Ветер меняет траекторию/FМПУ, но маркер самолёта должен показывать направление носа.
  let course = simActive && Number.isFinite(rtCurrentPosition.aircraftHeadingTrue)
    ? rtCurrentPosition.aircraftHeadingTrue : rtCurrentPosition.heading;
  if (course === null || course === undefined || isNaN(course)) {
    if (rtTrack.length >= 2) {
      const a = rtTrack[rtTrack.length - 2];
      const b = rtTrack[rtTrack.length - 1];
      if (a.flightId === b.flightId && distance(a, b) > 1) course = trueBearing(a, b); else course = 0;
    } else course = 0;
  }
  const lat = rtCurrentPosition.lat;
  const lon = rtCurrentPosition.lon;
  if (rtMarker) {
    rtMarker.setLatLng([lat, lon]);
    rtMarker.setIcon(planeIconBlue(course));
  } else {
    rtMarker = L.marker([lat, lon], {
      icon: planeIconBlue(course), interactive: false, zIndexOffset: 1200
    }).addTo(map);
  }
  rtMarker._naebaciaCourseTrue=course;
  updateJokeMarker();
}

function updateRTUI() {
  const posEl = document.getElementById('rt-pos');
  const spEl = document.getElementById('rt-speed');
  const hdEl = document.getElementById('rt-heading');
  const acEl = document.getElementById('rt-acc');
  const agEl = document.getElementById('rt-age');
  const ptEl = document.getElementById('rt-points');
  const dsEl = document.getElementById('rt-dist');
  const tmEl = document.getElementById('rt-time');
  const avEl = document.getElementById('rt-avg');

  if (!rtCurrentPosition) {
    posEl.textContent = rtTracking ? 'Ожидание GPS...' : 'GPS не активен';
    spEl.textContent = '—'; hdEl.textContent = '—'; acEl.textContent = '—'; agEl.textContent = '—';
    const altEl=document.getElementById('rt-alt');if(altEl)altEl.textContent='—';
  } else {
    posEl.innerHTML = (simActive?'<b>SIM · ВИРТУАЛЬНО</b><br>':'')+'<b>' + ddToDM(rtCurrentPosition.lat, true) + '</b><br>' +
                      '<b>' + ddToDM(rtCurrentPosition.lon, false) + '</b>';
    if (rtCurrentPosition.speed !== null && gpsQualityState().level!=='red') {
      const v = convertSpeed(rtCurrentPosition.speed);
      spEl.textContent = v.toFixed(0) + ' ' + SPEED_UNITS[rtSpeedUnit].label;
    } else spEl.textContent = '—';

    const fmpu = getGPSHeadingMag();
    if (fmpu !== null) hdEl.textContent = fmpu.toFixed(0) + '°';
    else hdEl.textContent = '—';

    acEl.textContent = simActive?'SIM':Number.isFinite(rtCurrentPosition.acc) ? '±' + rtCurrentPosition.acc.toFixed(0) + ' м' : '—';
    const altEl=document.getElementById('rt-alt');if(altEl)altEl.textContent=simActive?Math.round(simAltitude)+' м · SIM':Number.isFinite(rtCurrentPosition.alt)?Math.round(rtCurrentPosition.alt)+' м':'—';
    const age = (Date.now() - rtCurrentPosition.t) / 1000;
    agEl.textContent = age.toFixed(1) + ' с';
  }

  ptEl.textContent = simActive?simTrack.length:getFlightPointCount();
  let totalDist = 0, totalSec = 0;
  // Статистика учитывает весь журнал, а не только последние 10 000 видимых на карте точек.
  const allFlights = simActive?[{points:simTrack}]:rtFlightLog ? rtFlightLog.flights : [];
  for (const flight of allFlights) {
    const points = flight.points;
    if (points.length < 2) continue;
    for (let i=1; i<points.length; i++) if (!points[i].breakBefore) totalDist += distance(points[i-1], points[i]);
    totalSec += Math.max(0, (points[points.length-1].t-points[0].t)/1000);
  }
  totalDist /= 1000;
  dsEl.textContent = totalDist.toFixed(2) + ' км';
  tmEl.textContent = fmtDuration(totalSec);
  avEl.textContent = totalSec > 0 ? (totalDist*3600/totalSec).toFixed(0)+' км/ч' : '—';

  const tgtEl = document.getElementById('rt-target');
  const guide=getHSIGuidance();
  if (guide && hsiState.mode !== 'direct') tgtEl.textContent = guide.name;
  else if (navTarget) tgtEl.innerHTML = ddToDM(navTarget.lat, true) + ' ' + ddToDM(navTarget.lon, false);
  else tgtEl.innerHTML = '<span style="color:#888">Задайте цель на вкладке Навигация</span>';

  if (rtCurrentPosition && rtCurrentPosition.speed !== null && gpsQualityState().level!=='red') {
    const v = convertSpeed(rtCurrentPosition.speed);
    document.getElementById('speedHudValue').textContent = v.toFixed(0);
  } else {
    document.getElementById('speedHudValue').textContent = '—';
  }
  updateHudHeading();

  const resEl = document.getElementById('rt-result');
  if (!resEl) return;
  resEl.classList.remove('error');
  if (!rtTracking && !rtCurrentPosition) { resEl.innerHTML = 'Нажмите «Старт РВ», чтобы начать.'; return; }
  if (!rtCurrentPosition) { resEl.innerHTML = 'Ожидание первой позиции GPS...'; return; }
  if (hsiState.mode !== 'direct') { resEl.innerHTML = guidanceSummaryHtml(rtCurrentPosition); return; }
  if (!navTarget) { resEl.innerHTML = 'Задайте цель на вкладке Навигация.'; return; }

  const n = computeNav();
  if (!n) { resEl.innerHTML = '—'; return; }
  const fmpu = getGPSHeadingMag();
  const gpsSpeedKmh = getGPSSpeedKmh();

  let html = '<b>До цели:</b> ' + n.distKm.toFixed(2) + ' км<br>';
  html += '<b>ЗМПУ:</b> ' + n.mpu.toFixed(0) + '°';

  if (navLineStart) {
    const offHtml = fmtOffset(rtCurrentPosition, navLineStart, navTarget);
    if (offHtml) {
      html += '<hr style="margin:6px 0;border:0;border-top:1px solid #ddd">';
      html += offHtml;
    }
  }

  if (fmpu !== null) {
    html += '<br><b>ФМПУ:</b> <span style="color:#08c">' + fmpu.toFixed(0) + '°</span>';
    let delta = norm360(fmpu - n.mpu);
    if (delta > 180) delta -= 360;
    if (Math.abs(delta) >= 3) {
      html += ' <span style="color:#c00">(' + (delta > 0 ? '+' : '') + delta.toFixed(0) + '°)</span>';
    }
  }
  if (n.wind) html += ' &nbsp; <b>МК:</b> ' + n.wind.mk.toFixed(0) + '°';
  if (gpsSpeedKmh !== null && gpsSpeedKmh > 1) {
    const v = convertSpeed(gpsSpeedKmh / 3.6);
    const etaSec = (n.distKm / gpsSpeedKmh) * 3600;
    html += '<br><b>Путевая '+(simActive?'(SIM)':'(GPS)')+':</b> ' + v.toFixed(0) + ' ' + SPEED_UNITS[rtSpeedUnit].label;
    html += '<br><b>ETE:</b> ' + fmtDuration(etaSec);
    html += '<br><b>ETA:</b> ' + fmtEtaAbs(etaSec);
  }
  resEl.innerHTML = html;
}

// ================================================================
// ============== РАСЧЁТ ВЕТРА ПО ФАКТУ ПОЛЁТА ====================
// ================================================================

function updateTasHint() {
  const unit = document.getElementById('tasUnit').value;
  document.getElementById('windTAS').placeholder = unit === 'kt' ? '92' : '170.4';
}
function getTASKmh() {
  const raw = document.getElementById('windTAS').value.trim().replace(',', '.');
  // Пустое поле всегда означает 92 узла независимо от выбранных единиц.
  if (!raw) return 92 * 1.852;
  const v = Number(raw);
  if (!Number.isFinite(v) || v <= 0) return null;
  const unit = document.getElementById('tasUnit').value;
  return unit === 'kt' ? v * 1.852 : v;
}

function updateMeasureLabel() {
  const s = document.getElementById('measureDuration').value;
  document.getElementById('measureDurationLabel').textContent = s + ' с';
}

function windMeasureBtnClick() {
  if (windMeasuring) cancelWindMeasure();
  else startWindMeasure();
}

function checkStraight(pts) {
  if (pts.length < 3) return { ok: false, spread: 0 };
  const bearings = [];
  for (let i = 1; i < pts.length; i++) {
    const d = distance(pts[i-1], pts[i]);
    if (d < 3) continue;
    bearings.push(trueBearing(pts[i-1], pts[i]));
  }
  if (bearings.length < 2) return { ok: false, spread: 0 };
  let sx = 0, sy = 0;
  for (const b of bearings) { sx += Math.cos(toRad(b)); sy += Math.sin(toRad(b)); }
  const avgB = toDeg(Math.atan2(sy, sx));
  let maxDev = 0;
  for (const b of bearings) {
    let d = Math.abs(norm360(b - avgB + 180) - 180);
    if (d > maxDev) maxDev = d;
  }
  return { ok: maxDev < 15, spread: maxDev };
}

function doWindCalc(pts) {
  const resultEl = document.getElementById('windResult');
  const V = getTASKmh();
  if (V === null) {
    resultEl.innerHTML = '<span class="warn">Укажите истинную скорость V.</span>';
    return;
  }
  const MK = getCourseMag();
  const decl = getDecl();

  const first = pts[0];
  const last = pts[pts.length - 1];
  const dt = (last.t - first.t) / 1000;
  if (dt < 3) {
    resultEl.innerHTML = '<span class="warn">Слишком короткий интервал.</span>';
    return;
  }
  const distKm = distance(first, last) / 1000;
  const W = distKm * 3600 / dt;
  const FMPU_true = trueBearing(first, last);
  const FMPU = norm360(FMPU_true - decl);

  let US = norm360(FMPU - MK);
  if (US > 180) US -= 360;

  const Ux = V * Math.sin(toRad(MK)) - W * Math.sin(toRad(FMPU));
  const Uy = V * Math.cos(toRad(MK)) - W * Math.cos(toRad(FMPU));
  const U = Math.sqrt(Ux*Ux + Uy*Uy);
  const delta = norm360(toDeg(Math.atan2(Ux, Uy)));

  const uKmh = U;
  const uMs = U / 3.6;
  const uKt = U / 1.852;

  resultEl.innerHTML =
    '<b>Результат:</b><br>' +
    '<b>ФМПУ:</b> ' + FMPU.toFixed(0) + '°<br>' +
    '<b>W (путевая):</b> ' + W.toFixed(0) + ' км/ч<br>' +
    '<b>УС:</b> ' + US.toFixed(1) + '°' +
      (Math.abs(US) > 0.3 ? (US > 0 ? ' <span style="color:#c00">вправо</span>' : ' <span style="color:#c00">влево</span>') : '') + '<br>' +
    '<hr style="margin:4px 0;border:0;border-top:1px solid #ddd">' +
    '<b>δ (ветер от):</b> <span style="color:#2a7"><b>' + delta.toFixed(0) + '°</b></span><br>' +
    '<b>U:</b> <span style="color:#2a7"><b>' + uKmh.toFixed(1) + ' км/ч / ' +
      uMs.toFixed(1) + ' м/с / ' + uKt.toFixed(1) + ' уз</b></span>' +
    '<button class="primary" onclick="applyWindToFields(' + delta.toFixed(1) + ',' + U.toFixed(1) + ')" style="width:100%;margin-top:6px;">Применить к полям ветра</button>';
}

function applyWindToFields(delta, uKmh) {
  document.getElementById('windDir').value = delta.toFixed(0);
  const showMs = document.getElementById('windSpeedUnit').checked;
  document.getElementById('windSpd').value = (showMs ? uKmh / 3.6 : uKmh).toFixed(showMs ? 1 : 0);
  saveWindNavPreference();
  recordConfigurationEvent('wind-measurement-applied');
  updateNavUI();
  document.getElementById('windResult').innerHTML += '<br><span style="color:#2a7">✓ Применено к полям ветра на вкладке Навигация</span>';
}

function calcWindInstant() {
  const resultEl = document.getElementById('windResult');
  if (!rtTracking) {
    resultEl.innerHTML = '<span class="warn">Сначала запустите РВ.</span>';
    return;
  }
  const cutoff = Date.now() - 60000;
  const seg = rtTrack.filter(p => p.flightId === rtSessionId && p.t >= cutoff);
  if (seg.length < 5) {
    resultEl.innerHTML = '<span class="warn">Мало данных за последнюю минуту. Полетайте ещё.</span>';
    return;
  }
  const straight = checkStraight(seg);
  if (!straight.ok) {
    resultEl.innerHTML = '<span class="warn">Трек не прямолинейный (разброс ' + straight.spread.toFixed(1) + '°). Летите ровнее или используйте «Измерить».</span>';
    return;
  }
  doWindCalc(seg);
}

function startWindMeasure() {
  const resultEl = document.getElementById('windResult');
  if (!rtTracking) {
    resultEl.innerHTML = '<span class="warn">Сначала запустите РВ.</span>';
    return;
  }
  if (windMeasuring) return;

  windMeasureDuration = parseInt(document.getElementById('measureDuration').value) || 30;
  windMeasureStart = Date.now();
  windMeasureData = [];
  windMeasuring = true;

  const btn = document.getElementById('windMeasureBtn');
  btn.disabled = false;
  btn.classList.add('stop');
  btn.innerHTML = '✕ Отмена';

  windMeasureTick = setInterval(() => {
    const left = Math.ceil((windMeasureStart + windMeasureDuration * 1000 - Date.now()) / 1000);
    if (left <= 0) {
      stopWindMeasure();
    } else {
      btn.innerHTML = '✕ Отмена (' + left + ' с)';
    }
  }, 200);

  resultEl.innerHTML = 'Измерение... ' + windMeasureDuration + ' с. Летите прямо с постоянным курсом.';
}

function stopWindMeasure() {
  if (windMeasureTick) {
    clearInterval(windMeasureTick);
    windMeasureTick = null;
  }
  windMeasuring = false;
  restoreWindMeasureButton();

  const data = windMeasureData;
  windMeasureData = [];

  const resultEl = document.getElementById('windResult');
  if (data.length < 5) {
    resultEl.innerHTML = '<span class="warn">Мало данных за интервал измерения.</span>';
    return;
  }
  const straight = checkStraight(data);
  if (!straight.ok) {
    resultEl.innerHTML = '<span class="warn">Трек не прямолинейный (разброс ' + straight.spread.toFixed(1) + '°). Летите ровнее и повторите.</span>';
    return;
  }
  doWindCalc(data);
}

function cancelWindMeasure() {
  if (windMeasureTick) {
    clearInterval(windMeasureTick);
    windMeasureTick = null;
  }
  windMeasuring = false;
  windMeasureData = [];
  restoreWindMeasureButton();
  document.getElementById('windResult').innerHTML = '<span style="color:#888">Измерение отменено.</span>';
}

function restoreWindMeasureButton() {
  const btn = document.getElementById('windMeasureBtn');
  btn.classList.remove('stop');
  btn.disabled = false;
  btn.innerHTML = '⏱ Измерить';
}
// === КОНЕЦ БЛОКА 35: RTNAV ===

// === БЛОК 36: GPS ONCE ===
function getMyPosition() {
  const resultEl = document.getElementById('result');
  if(simActive&&simPoint){
    resultEl.classList.remove('error');
    resultEl.innerHTML='<b>SIM · виртуальная позиция</b><br>'+ddToDM(simPoint.lat,true)+' '+ddToDM(simPoint.lon,false)+'<br>Не является GPS-измерением.';
    refreshPositionConsumers();return;
  }
  resultEl.classList.remove('error');
  if (!navigator.geolocation) {
    resultEl.classList.add('error');
    resultEl.textContent = '⚠️ Геолокация не поддерживается устройством.';
    return;
  }
  const btn = document.getElementById('gpsBtn');
  btn.disabled = true;
  btn.innerHTML = '<b>📍 Определение...</b>';
  resultEl.textContent = 'Определение местоположения по GPS...';

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      btn.disabled = false;
      btn.innerHTML = '<b>📍 Получить МС</b>';
      const lat = pos.coords.latitude;
      const lon = pos.coords.longitude;
      const acc = pos.coords.accuracy;
      const t=Number.isFinite(pos.timestamp)&&pos.timestamp>0?pos.timestamp:Date.now();
      if(!Number.isFinite(acc)||acc>GPS_REJECT_ACCURACY_M||Date.now()-t>GPS_STALE_SEC*1000){
        resultEl.classList.add('error');resultEl.textContent='⚠️ Полученная GPS-точка слишком неточная или устаревшая. Не используем для расчёта.';return;
      }
      acceptGoodGpsPoint({lat,lon,t,acc});

      if (gpsMarker) map.removeLayer(gpsMarker);
      gpsMarker = L.marker([lat, lon], { icon: gpsIcon() }).addTo(map);
      map.setView([lat, lon], Math.max(map.getZoom(), 12));

      let html = '<b>📍 МС по GPS</b><br>' +
                 '<b>Широта:</b> ' + ddToDM(lat, true) + '<br>' +
                 '<b>Долгота:</b> ' + ddToDM(lon, false) + '<br>' +
                 '<b>Точность:</b> ±' + acc.toFixed(0) + ' м';
      html += '<hr style="margin:4px 0;border:0;border-top:1px solid #ccc">';
      html += '<b>Пеленги от МС:</b><br>';
      const decl = getDecl();
      for (let i = 0; i < PRESET.length; i++) {
        const s = PRESET[i];
        if(navaidIsDmeOnly(s))continue;
        const dkm = distance({ lat, lon }, s) / 1000;
        if (s.type === 'VOR') {
          const rad = norm360(trueBearing(s, { lat, lon }) - decl);
          html += '<b>' + s.name + '</b>: радиал <b>' + rad.toFixed(0) + '°</b> / ' + dkm.toFixed(1) + ' км<br>';
        } else {
          const mpr = norm360(trueBearing({ lat, lon }, s) - decl);
          html += '<b>' + s.name + '</b>: МПР <b>' + mpr.toFixed(0) + '°</b> / ' + dkm.toFixed(1) + ' км<br>';
        }
      }
      html += '<br><span style="color:#666;font-size:11px">Нажмите «📍 Привести к GPS», чтобы подставить пеленги.</span>';
      gpsMarker.bindPopup(html);

      trackGps.push({ lat, lon, t });
      saveTrackGps();
      renderTrack();
      refreshOpenPopup();

      resultEl.innerHTML = html;
      updateNavUI();
      updateRTUI();
    },
    (err) => {
      btn.disabled = false;
      btn.innerHTML = '<b>📍 Получить МС</b>';
      resultEl.classList.add('error');
      let msg = '⚠️ Не удалось получить координаты. ';
      switch (err.code) {
        case err.PERMISSION_DENIED: msg += 'Доступ к геолокации запрещён.'; break;
        case err.POSITION_UNAVAILABLE: msg += 'GPS недоступен.'; break;
        case err.TIMEOUT: msg += 'Превышено время ожидания.'; break;
        default: msg += err.message;
      }
      resultEl.textContent = msg;
    },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
  );
}
// === КОНЕЦ БЛОКА 36 ===

// === БЛОК 37: CALC ===
function calculate() {
  const decl = getDecl();
  const sources = [];

  PRESET.forEach((a,i)=>{
    if(!navaidHasCoordinates(a)||navaidIsDmeOnly(a))return;
    const input=document.getElementById('brg'+(i+1));if(!input)return;
    const text=input.value.trim();if(!text)return;
    const value=Number(text.replace(',','.'));
    if(!Number.isFinite(value))return;
    const vor=navaidIsVor(a);
    const distInput=document.getElementById('vorDist'+(i+1));
    const dist=vor&&distInput?stationDistanceKm(a,i):null;
    sources.push({idx:i,type:vor?'VOR':'NDB',name:a.name,
      data:{lat:a.lat,lon:a.lon},ips:stationBearingFromInput(a,value),
      inputLabel:(vor?'Радиал ':(stationDirection(a)==='mps'?'МПС ':'МПР '))+value.toFixed(0)+'°',color:a.color||'#2473b6',dist});
  });

  const resultEl = document.getElementById('result');
  resultEl.classList.remove('error');
  stationLines.forEach(l => map.removeLayer(l));
  stationLines = [];
  clearErrorLines();
  if (posMarker) { map.removeLayer(posMarker); posMarker = null; }

  if (sources.length === 0) { resultEl.textContent = 'Введите хотя бы один МПР / радиал.'; return; }

  const lat0 = sources.reduce((s, x) => s + x.data.lat, 0) / sources.length;
  const lon0 = sources.reduce((s, x) => s + x.data.lon, 0) / sources.length;
  const R = 6371000;
  const cosLat0 = Math.cos(toRad(lat0));
  const project = (lat, lon) => ({ x: R * toRad(lon - lon0) * cosLat0, y: R * toRad(lat - lat0) });
  const unproject = (x, y) => ({ lat: lat0 + toDeg(y / R), lon: lon0 + toDeg(x / (R * cosLat0)) });

  let pos = null, resultNote = '', usedForLines = sources, errorMsg = null;

  const vorDirect = sources.find(s => s.type === 'VOR' && s.dist !== null);
  if (vorDirect) {
    const rad = toRad(vorDirect.ips);
    const vp = project(vorDirect.data.lat, vorDirect.data.lon);
    const dx = Math.sin(rad) * vorDirect.dist * 1000;
    const dy = Math.cos(rad) * vorDirect.dist * 1000;
    pos = unproject(vp.x + dx, vp.y + dy);
    resultNote = 'Точка по VOR (радиал + дальность).';
    usedForLines = [vorDirect];
  } else if (sources.length >= 2) {
    const vecs = sources.map(s => ({
      p: project(s.data.lat, s.data.lon),
      v: { x: Math.sin(toRad(s.ips)), y: Math.cos(toRad(s.ips)) }
    }));
    let bestScore = -1, bestPos = null, bestPair = null;
    for (let i = 0; i < vecs.length; i++) {
      for (let j = i + 1; j < vecs.length; j++) {
        const a = vecs[i], b = vecs[j];
        const cross = a.v.x * b.v.y - a.v.y * b.v.x;
        if (Math.abs(cross) < 1e-9) continue;
        const dx = b.p.x - a.p.x, dy = b.p.y - a.p.y;
        const t1 = (dx * b.v.y - dy * b.v.x) / cross;
        const t2 = (dx * a.v.y - dy * a.v.x) / cross;
        if (t1 < 0 || t2 < 0) continue;
        const ix = a.p.x + t1 * a.v.x, iy = a.p.y + t1 * a.v.y;
        const candPos = unproject(ix, iy);
        const d1 = distance(sources[i].data, candPos) / 1000;
        const d2 = distance(sources[j].data, candPos) / 1000;
        if (d1 > MAX_DIST_KM || d2 > MAX_DIST_KM) continue;
        let diff = norm360(sources[i].ips - sources[j].ips);
        if (diff > 180) diff = 360 - diff;
        const ang = Math.min(diff, 180 - diff);
        if (ang < ANGLE_ERROR_DEG) continue;
        const score = 90 - Math.abs(90 - ang);
        if (score > bestScore) { bestScore = score; bestPos = candPos; bestPair = [i, j, ang]; }
      }
    }
    if (!bestPos) {
      errorMsg = 'Линии пеленгов не пересекаются в правдоподобной точке:<br>' +
        '— параллельны, или<br>' +
        '— угол между ними < ' + ANGLE_ERROR_DEG + '°, или<br>' +
        '— пересечение позади одной из станций, или<br>' +
        '— точка дальше ' + MAX_DIST_KM + ' км от станции.';
    } else {
      pos = bestPos;
      resultNote = 'Пересечение: ' + sources[bestPair[0]].name + ' + ' + sources[bestPair[1]].name +
                   ' (угол ' + bestPair[2].toFixed(1) + '°).';
      usedForLines = [sources[bestPair[0]], sources[bestPair[1]]];
    }
  } else {
    errorMsg = 'Для расчёта нужно: либо VOR с дальностью, либо минимум два МПР/радиала.';
  }

  if (pos) {
    usedForLines.forEach(s => {
      const popup = '<b>' + s.name + '</b><br>' + s.inputLabel + ' → ИПС ' + s.ips.toFixed(0) + '°<br>' +
                    'Расстояние: <b>' + (distance(s.data, pos) / 1000).toFixed(1) + ' км</b>';
      const pair = makeClickableLine(
        [[s.data.lat, s.data.lon], [pos.lat, pos.lon]],
        { color: s.color, weight: 2, opacity: 0.85 }, popup
      );
      stationLines.push(pair[0], pair[1]);
    });

    lastCalculatedNRT={lat:pos.lat,lon:pos.lon,t:Date.now()};
    track.push({ lat: pos.lat, lon: pos.lon, t: Date.now() });
    saveTrack();
    renderTrack();
    refreshOpenPopup();

    let geomWarning = '';
    if (usedForLines.length === 2) {
      let diff = norm360(usedForLines[0].ips - usedForLines[1].ips);
      if (diff > 180) diff = 360 - diff;
      const ang = Math.min(diff, 180 - diff);
      if (ang >= ANGLE_ERROR_DEG && ang < ANGLE_WARN_DEG) {
        geomWarning = '<br><span class="warn">⚠️ Средняя геометрия (' + ang.toFixed(1) + '°). Возможна погрешность.</span>';
      }
    }

    const courseMag = getCourseMag();
    let html = '<b>' + resultNote + '</b><br>' +
               '<b>Широта:</b> ' + pos.lat.toFixed(5) + ' (' + ddToDM(pos.lat, true) + ')<br>' +
               '<b>Долгота:</b> ' + pos.lon.toFixed(5) + ' (' + ddToDM(pos.lon, false) + ')<br>' +
               '<b>Курс МК:</b> ' + courseMag.toFixed(0) + '°';
    usedForLines.forEach(s => {
      const dkm = distance(s.data, pos) / 1000;
      html += '<br>«' + s.name + '» (' + s.inputLabel + ') → <b>' + dkm.toFixed(1) + ' км</b>';
    });
    html += geomWarning;
    html += '<br><span style="color:#666;font-size:11px">Точек в треке ОПРС: ' + track.length + '</span>';
    html += '<br><button type="button" class="primary" onclick="acceptNrtPosition()" style="margin-top:8px">📍 Принять как мою позицию</button>';
    resultEl.innerHTML = html;
    resultEl.classList.remove('error');
  } else {
    drawErrorLines(sources);
    resultEl.classList.add('error');
    resultEl.innerHTML = '⚠️ <b>Данные недостоверны.</b><br>' + errorMsg +
      '<br>Проверьте пеленги. Линии показаны на карте (50 км).';
  }

  updateNavUI();
  updateRTUI();

  if (window.innerWidth <= 600) {
    document.getElementById('panel').classList.add('hidden');
    document.getElementById('toggleBtn').textContent = '☰';
    document.getElementById('infoBtn').hidden = false;
  }
}

function onCourseChange() {
  const a = document.getElementById('course');
  const b = document.getElementById('courseRT');
  if (a && b && a.value !== b.value) b.value = a.value;
  if (track.length > 0 || trackGps.length > 0) renderTrack();
}

function onCourseRTInput() {
  const a = document.getElementById('course');
  const b = document.getElementById('courseRT');
  if (a && b) a.value = b.value;
  onCourseChange();
}
// === КОНЕЦ БЛОКА 37 ===

// === БЛОК 37-SIM: ВИРТУАЛЬНЫЙ НАВИГАЦИОННЫЙ ПОЛЁТ ===
// Без физического GPS, записи в реальный полётный журнал и ложного статуса RAIM.
let simSavedHSI=null,simSavedNavStart=null,simSavedNavTarget=null;
let simSavedNeedsInitialLegFix=false,simSavedLastAdvance=0;
let simLastTraceAt=0,simLastPaintAt=0;
function simClamp(v,min,max){return Math.min(max,Math.max(min,v));}
function loadSimPreferences(){
  try{simControlsVisible=localStorage.getItem(SIM_CONTROLS_KEY)!=='0';}catch(e){}
  try{
    const data=JSON.parse(localStorage.getItem(SIM_SETTINGS_KEY)||'{}');
    if(Number.isFinite(data.heading))simTargetHeading=simClamp(Math.round(data.heading),0,359);
    if(Number.isFinite(data.speed))simTargetSpeed=simClamp(Math.round(data.speed),0,400);
    if(Number.isFinite(data.altitude))simTargetAltitude=simClamp(Math.round(data.altitude),0,12000);
  }catch(e){}
  syncSimControls();
}
function saveSimPreferences(){
  try{localStorage.setItem(SIM_SETTINGS_KEY,JSON.stringify({heading:simTargetHeading,speed:simTargetSpeed,altitude:simTargetAltitude}));}catch(e){}
}
function syncSimControls(){
  const ids={simHeadingInput:simTargetHeading,simHeadingSlider:simTargetHeading,
    simSpeedInput:simTargetSpeed,simSpeedSlider:simTargetSpeed,
    simAltitudeInput:simTargetAltitude,simAltitudeSlider:simTargetAltitude};
  Object.entries(ids).forEach(([id,v])=>{
    const el=document.getElementById(id);
    if(el && el!==document.activeElement)el.value=v;
  });
  const heading=document.getElementById('simHeadingRead');
  if(heading)heading.textContent=String(simTargetHeading).padStart(3,'0')+'°';
  const spd=document.getElementById('simSpeedRead');if(spd)spd.textContent='TAS '+simTargetSpeed+' км/ч';
  const actual=document.getElementById('simActual');
  if(actual){
    if(simActive){
      const gs=simPoint&&Number.isFinite(simPoint.speed)?Math.round(simPoint.speed*3.6):0;
      const track=simPoint&&Number.isFinite(simPoint.heading)?
        String(Math.round(norm360(simPoint.heading-getDecl()))).padStart(3,'0')+'°':'—';
      actual.textContent='TAS '+Math.round(simSpeed)+' км/ч · МК '+
        String(Math.round(norm360(simHeading))).padStart(3,'0')+'° · ФМПУ '+track+
        ' · Путевая '+gs+' км/ч · '+Math.round(simAltitude)+' м';
    }else actual.textContent='Стартовая точка — центр карты (или выбранная позиция). Высота условная.';
  }
  const pause=document.getElementById('simPauseBtn');if(pause)pause.textContent=simPaused?'▶ Продолжить':'⏸ Пауза';
}
function setSimTarget(which,raw){
  const value=Number(String(raw).replace(',','.'));
  if(!Number.isFinite(value))return false;
  const n=Math.round(value);
  if(which==='heading'){if(n<0||n>359)return false;simTargetHeading=n;}
  else if(which==='speed'){if(n<0||n>400)return false;simTargetSpeed=n;}
  else if(which==='altitude'){if(n<0||n>12000)return false;simTargetAltitude=n;}
  else return false;
  saveSimPreferences();syncSimControls();return true;
}
function stepSimHeading(step){setSimTarget('heading',norm360(simTargetHeading+step));}
function stepSimSpeed(step){setSimTarget('speed',simClamp(simTargetSpeed+step,0,400));}
// Touch/pointer hold for ± SIM controls: no long-press text selection.
let simHoldState=null;
function stopSimButtonHold(){
  if(!simHoldState)return;
  clearTimeout(simHoldState.delay);clearInterval(simHoldState.interval);
  simHoldState=null;
}
function initSimHoldButtons(){
  const root=document.getElementById('simControls');if(!root)return;
  root.querySelectorAll('button[data-sim-axis][data-sim-step]').forEach(btn=>{
    const axis=btn.dataset.simAxis,step=Number(btn.dataset.simStep);
    if(!['heading','speed'].includes(axis)||!Number.isFinite(step))return;
    const once=()=>axis==='heading'?stepSimHeading(step):stepSimSpeed(step);
    btn.addEventListener('contextmenu',e=>e.preventDefault());
    btn.addEventListener('selectstart',e=>e.preventDefault());
    btn.addEventListener('pointerdown',e=>{
      if(e.pointerType==='mouse'&&e.button!==0)return;
      e.preventDefault();
      stopSimButtonHold();
      const state={id:e.pointerId,button:btn,start:Date.now(),delay:null,interval:null};
      simHoldState=state;
      try{btn.setPointerCapture(e.pointerId)}catch(_){}
      once();
      state.delay=setTimeout(()=>{
        if(simHoldState!==state)return;
        state.interval=setInterval(()=>{
          if(simHoldState!==state)return;
          const mult=Date.now()-state.start>=2500?3:1;
          if(axis==='heading')stepSimHeading(step*mult);
          else stepSimSpeed(step*mult);
        },100);
      },400);
    });
    for(const type of ['pointerup','pointercancel','lostpointercapture'])btn.addEventListener(type,e=>{
      if(simHoldState?.id===e.pointerId)stopSimButtonHold();
    });
    btn.addEventListener('click',e=>{if(e.detail===0)once();else e.preventDefault();});
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopSimButtonHold()});
  window.addEventListener('blur',stopSimButtonHold);
}

function editSimHeading(){
  const button=document.getElementById('simHeadingRead'),editor=document.getElementById('simHeadingEditor');
  if(!button||!editor)return;
  button.hidden=true;editor.hidden=false;editor.value=String(simTargetHeading);
  editor.focus({preventScroll:true});editor.select(); // Цифры выделяются автоматически; стирать не нужно.
}
function finishSimHeading(cancel=false){
  const editor=document.getElementById('simHeadingEditor'),button=document.getElementById('simHeadingRead');
  if(!editor||editor.hidden)return;
  if(!cancel&&!setSimTarget('heading',editor.value)){
    editor.setCustomValidity('Введите курс от 0 до 359°');editor.reportValidity();
    editor.value=String(simTargetHeading);editor.setCustomValidity('');
  }
  editor.hidden=true;button.hidden=false;syncSimControls();
}
let simSettingsReturnFocus=null;
function openSimSettings(){
  if(!simActive)return;
  const overlay=document.getElementById('simSettingsOverlay');
  if(!overlay)return;
  simSettingsReturnFocus=document.activeElement;
  overlay.hidden=false;
  syncSimControls();
  document.getElementById('simSettingsClose').focus();
}
function closeSimSettings(){
  const overlay=document.getElementById('simSettingsOverlay');
  if(!overlay||overlay.hidden)return;
  overlay.hidden=true;
  if(simSettingsReturnFocus&&simSettingsReturnFocus.isConnected&&!simSettingsReturnFocus.hidden)simSettingsReturnFocus.focus();
  simSettingsReturnFocus=null;
}
window.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!document.getElementById('simSettingsOverlay').hidden){e.preventDefault();closeSimSettings();}
});
function updateSimVisibility(){
  const panel=document.getElementById('panel');
  const menuHidden=!panel||panel.classList.contains('hidden');
  const btn=document.getElementById('simControlBtn');
  if(btn)btn.hidden=!simActive||!menuHidden;
  const controls=document.getElementById('simControls');
  if(controls)controls.hidden=!simActive||!simControlsVisible;
  document.body.classList.toggle('sim-active',simActive);
  document.body.classList.toggle('sim-controls-visible',simActive&&simControlsVisible);
  const cb=document.getElementById('simEnabled');if(cb)cb.checked=simActive;
  const panelCheckbox=document.getElementById('simControlsToggle');if(panelCheckbox)panelCheckbox.checked=simControlsVisible;
  const rt=document.getElementById('rtToggleBtn');
  if(rt && simActive){rt.innerHTML='<b>■ Отключить SIM</b>';rt.classList.remove('gps');rt.classList.add('stop');}
  const state=document.getElementById('simStateLabel');if(state)state.textContent=simActive?'ВКЛ · не GPS':'ВЫКЛ';
  const navTasHint=document.getElementById('simTasNavHint');if(navTasHint)navTasHint.hidden=!simActive;
  if(!simActive)closeSimSettings();
}
function setSimControlsVisible(visible){
  simControlsVisible=!!visible;
  try{localStorage.setItem(SIM_CONTROLS_KEY,simControlsVisible?'1':'0');}catch(e){}
  updateSimVisibility();updateSpeedHudVisibility();
}
function toggleSimPaused(){if(!simActive)return;simPaused=!simPaused;simLastTick=Date.now();syncSimControls();}
// Телепортация доступна только в SIM. Старый виртуальный трек не соединяется
// с новой точкой, а реальная GPS-позиция и журнал полётов не изменяются.
function simAtPosition(lat,lon){
  if(!simActive||!simPoint||!Number.isFinite(lat)||!Number.isFinite(lon)||
     Math.abs(lat)>90||Math.abs(lon)>180)return false;
  if(windMeasuring)cancelWindMeasure(); // прыжок не должен попасть в измерение ветра
  simPoint.lat=lat;simPoint.lon=lon;simPoint.t=Date.now();simPoint.alt=simAltitude;
  simUpdateGroundPosition(0);
  rtCurrentPosition=simPoint;
  simTrack=[];simLastTraceAt=0;simLastPaintAt=0;simLastTick=Date.now();
  if(hsiState.mode==='route'&&hsiState.routeKey){
    const route=ROUTES[hsiState.routeKey];
    if(route){
      hsiState.legIndex=hsiRouteBestLeg(route,simPoint);
      hsiState.awaitingRouteFix=0;hsiNeedsInitialLegFix=false;
      hsiLastRouteAdvanceAt=Date.now();
      persistHSISettings();
    }
  }else if(hsiState.mode==='direct'&&navTarget){
    navLineStart={lat,lon};
  }
  renderRTTrack();renderHSIGuideLine();publishSimPosition(true);
  return true;
}
function simAtMapCenter(){
  if(!simActive)return;
  const p=map.getCenter();
  simAtPosition(p.lat,p.lng);
}
// Вектор движения SIM: магнитный курс и δ (направление, ОТКУДА дует ветер)
// переводим в истинные направления по текущему склонению, затем складываем скорости.
// Все скорости здесь в км/ч, а результат для rtCurrentPosition.speed переводится в м/с.
function simGroundVector(magneticHeadingDeg,tasKmh,windFromMagDeg,windSpeedKmh,declinationDeg){
  const noseTrue=norm360(magneticHeadingDeg+declinationDeg);
  const hasWind=Number.isFinite(windFromMagDeg)&&windFromMagDeg>=0&&windFromMagDeg<=360&&
    Number.isFinite(windSpeedKmh)&&windSpeedKmh>=0;
  const windToTrue=norm360(windFromMagDeg+180+declinationDeg);
  const east=tasKmh*Math.sin(toRad(noseTrue))+
    (hasWind?windSpeedKmh*Math.sin(toRad(windToTrue)):0);
  const north=tasKmh*Math.cos(toRad(noseTrue))+
    (hasWind?windSpeedKmh*Math.cos(toRad(windToTrue)):0);
  const groundSpeedKmh=Math.hypot(east,north);
  // Нет перемещения — нет ФМПУ, но нос самолёта всё ещё смотрит по заданному курсу.
  const trackTrue=groundSpeedKmh>0.001?norm360(toDeg(Math.atan2(east,north))):null;
  return {noseTrue,trackTrue,groundSpeedKmh};
}
function simCurrentGroundVector(){
  const windRaw=document.getElementById('windDir').value.trim().replace(',','.');
  const windFrom=windRaw!==''?Number(windRaw):NaN;
  const windSpeed=getWindSpeedKmh(); // учитывает км/ч ↔ м/с в Навигации
  return simGroundVector(simHeading,simSpeed,windFrom,windSpeed,getDecl());
}
function simUpdateGroundPosition(dt){
  const motion=simCurrentGroundVector();
  const traveled=motion.groundSpeedKmh/3.6*dt;
  if(traveled>0 && motion.trackTrue!==null){
    const next=hsiPointAlong(simPoint,motion.trackTrue,traveled);
    simPoint.lat=next.lat;simPoint.lon=next.lon;
  }
  // ФМПУ и путевая скорость — от вектора земли, а не от носа или TAS.
  simPoint.heading=motion.trackTrue;
  simPoint.aircraftHeadingTrue=motion.noseTrue;
  simPoint.speed=motion.groundSpeedKmh/3.6;
}
function startSimulator(){
  if(simActive)return;
  if(rtLogSaveWarning){
    alert('Сначала сохраните резервную копию повреждённого GPS-журнала: SIM не должен менять эти данные.');return;
  }
  // При включении SIM корректно закрываем настоящий полёт и отпускаем GPS-наблюдение.
  const lastPosition=getCurrentPosition();
  if(rtTracking)stopRT();
  const start=activeRegionChoice==='sasovo'?REGION_START_POINTS.sasovo:
    (lastPosition&&Number.isFinite(lastPosition.lat)&&Number.isFinite(lastPosition.lon)?
      {lat:lastPosition.lat,lon:lastPosition.lon}:(REGION_START_POINTS[activeRegionChoice]||map.getCenter()));
  simSavedNavStart=navLineStart?{...navLineStart}:null;
  simSavedNavTarget=navTarget?{lat:navTarget.lat,lon:navTarget.lon}:null;
  simSavedHSI=JSON.parse(JSON.stringify(hsiState));
  simSavedNeedsInitialLegFix=hsiNeedsInitialLegFix;simSavedLastAdvance=hsiLastRouteAdvanceAt;
  simActive=true;simPaused=false;simTrack=[];simLastTraceAt=0;simLastPaintAt=0;
  simHeading=simTargetHeading;simSpeed=simTargetSpeed;simAltitude=simTargetAltitude;
  simPoint={lat:start.lat,lon:Number.isFinite(start.lon)?start.lon:start.lng,t:Date.now(),
    heading:null,speed:0,alt:simAltitude,acc:0,sim:true};
  simUpdateGroundPosition(0); // рассчитанные ФМПУ и путевая доступны сразу после включения SIM
  rtCurrentPosition=simPoint;rtTracking=true;gpsSignalIssue='';
  if(hsiState.mode==='direct'&&navTarget)navLineStart={lat:simPoint.lat,lon:simPoint.lon};
  if(hsiState.mode==='route'&&hsiState.routeKey){
    const route=ROUTES[hsiState.routeKey];
    if(route){hsiState.legIndex=hsiRouteBestLeg(route,simPoint);hsiNeedsInitialLegFix=false;hsiState.awaitingRouteFix=0;}
  }
  updateSimVisibility();syncSimControls();
  simLastTick=Date.now();
  simTimer=setInterval(simTick,200);
  renderHSIGuideLine();publishSimPosition(true);
  updateSpeedHudVisibility();updateFlightLogUI();
}
function stopSimulator(){
  if(!simActive)return;
  if(windMeasuring)cancelWindMeasure();
  clearInterval(simTimer);simTimer=null;simActive=false;simPaused=false;
  rtTracking=false;rtCurrentPosition=null;simPoint=null;simTrack=[];
  const targetStillSame=(!simSavedNavTarget&&!navTarget)||
    (simSavedNavTarget&&navTarget&&simSavedNavTarget.lat===navTarget.lat&&simSavedNavTarget.lon===navTarget.lon);
  navLineStart=targetStillSame?simSavedNavStart:null;
  if(simSavedHSI){hsiState=simSavedHSI;persistHSISettings();}
  hsiNeedsInitialLegFix=simSavedNeedsInitialLegFix;hsiLastRouteAdvanceAt=simSavedLastAdvance;
  simSavedHSI=null;simSavedNavStart=null;simSavedNavTarget=null;
  const rt=document.getElementById('rtToggleBtn');
  if(rt){rt.innerHTML='<b>▶ Старт РВ</b>';rt.classList.remove('stop');rt.classList.add('gps');}
  updateSimVisibility();syncSimControls();
  renderRTTrack();renderRTMarker();updateNavUI();updateRTUI();updateMyPositionUI();
  updateGpsQualityIndicator();updateMapOrientation();updateSpeedHudVisibility();
  renderHSIGuideLine();refreshHSIPanel();updateFlightLogUI();
}
function toggleSimulator(){if(simActive)stopSimulator();else startSimulator();}
function simTick(){
  if(!simActive||!simPoint)return;
  const now=Date.now();
  const dt=simClamp((now-simLastTick)/1000,0,.35);simLastTick=now;
  if(simPaused||document.visibilityState==='hidden')return;
  const speedDelta=simTargetSpeed-simSpeed;
  simSpeed+=Math.sign(speedDelta)*Math.min(Math.abs(speedDelta),18*dt); // плавная скорость
  const difference=((simTargetHeading-simHeading+540)%360)-180;
  simHeading=norm360(simHeading+Math.sign(difference)*Math.min(Math.abs(difference),3*dt)); // 3°/с
  const altDelta=simTargetAltitude-simAltitude;
  simAltitude+=Math.sign(altDelta)*Math.min(Math.abs(altDelta),3*dt); // 3 м/с, без физики
  simUpdateGroundPosition(dt);
  simPoint.t=now;simPoint.alt=simAltitude;
  rtCurrentPosition=simPoint;
  publishSimPosition(false);
}
function publishSimPosition(force){
  if(!simActive||!simPoint)return;
  const now=Date.now();
  const previous=simTrack[simTrack.length-1];
  if(force||!previous||distance(previous,simPoint)>=5||now-simLastTraceAt>=1000){
    simTrack.push({...simPoint,flightId:'SIM'});
    if(simTrack.length>RT_MAX_POINTS)simTrack.shift();
    simLastTraceAt=now;
    if(currentTab==='rtnav')renderRTTrack();
  }
  if(hsiState.mode==='route')maybeAdvanceHSIRoute(simPoint);
  // Измерение ветра может использовать SIM-трек для проверки математики; в журнал он не попадает.
  if(windMeasuring)windMeasureData.push({lat:simPoint.lat,lon:simPoint.lon,t:now});
  if(!force&&now-simLastPaintAt<200)return;
  simLastPaintAt=now;
  updateGpsQualityIndicator();updateMapOrientation();renderRTMarker();
  updateMyPositionUI();updateNavUI();updateRTUI();refreshHSIPanel();
  if(isFollowOn()&&currentTab==='rtnav')centerFollowedAircraft(false);
  if(force)refreshOpenPopup();
  syncSimControls();
}
// === КОНЕЦ БЛОКА 37-SIM ===

// === БЛОК 38: INIT ===
setInterval(() => {
  if (rtTracking) {
    updateGpsQualityIndicator();
    updateMyPositionUI();
    if(currentTab==='nav')updateNavUI();
    updateHudHeading();
    if (currentTab === 'rtnav') updateRTUI();
  }
}, 1000);

loadMagneticDeclination();
loadPreset();
loadSimPreferences();
initSimHoldButtons();
updateAircraftSkinUI();
loadTrack();
loadTrackGps();
loadRTTrack();
loadUserRoutes();
loadHSISettings();
buildHSISelects();
changeMenuSide(localStorage.getItem(MENU_SIDE_KEY) === 'right');
changePanelSide(localStorage.getItem(MENU_PANEL_SIDE_KEY) === 'right');
setNaebaciaTheme(naebaciaTheme);
setInterval(updateThemeShortcutVisibility,60000);
document.getElementById('windSpeedUnit').checked = localStorage.getItem(WIND_SPEED_UNIT_KEY) === 'ms';
setHudHeadingVisible(localStorage.getItem(HUD_HEADING_KEY) === '1');
loadWindNavPreference();
setupConfigurationTracking();
updateTasHint();
// Автономный запрос разрешения при загрузке не включает РВ и не записывает трек.
requestGpsPermissionAtStartup();

updateFollowBtn();
updateSpeedUnitLabel();

renderTrack();
renderRoutes();
updateRouteEditorUI();
initJokePreference();
renderCircle();
renderAreas();
setActiveRegion(activeRegionChoice);
if(activeRegionChoice==='sasovo'&&!rtTracking&&!simActive){
  const start=REGION_START_POINTS.sasovo;map.setView([start.lat,start.lon],10);
}
document.getElementById('toggleAltitudeColors').checked = localStorage.getItem(ALT_COLORS_KEY) === '1';
toggleAltitudeView();
updateNavUI();
updateMyPositionUI();
updateRTUI();
updateGpsQualityIndicator();
updateFlightLogUI();
renderHSIGuideLine();
refreshHSIPanel();

// Браузер сам решает, показать ли диалог повторно для разрешения «только сейчас».
function requestGpsPermissionAtStartup() {
  if (!navigator.geolocation) return;
  try {
    navigator.geolocation.getCurrentPosition(
      pos => {
        // Однократный достоверный GPS-фикс для AUTO; без запуска РВ и без записи в журнал.
        const c=pos.coords,t=Number.isFinite(pos.timestamp)?pos.timestamp:Date.now();
        if(Number.isFinite(c.latitude)&&Number.isFinite(c.longitude)&&Number.isFinite(c.accuracy)&&
           c.accuracy<=GPS_REJECT_ACCURACY_M && c.accuracy>=0 && Date.now()-t<=GPS_STALE_SEC*1000){
          acceptGoodGpsPoint({lat:c.latitude,lon:c.longitude,t,acc:c.accuracy});
          updateNavUI();refreshHSIPanel();
        }
      },
      () => { /* Ничего не пишем; кнопки РВ и «Получить МС» остаются доступны. */ },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  } catch (e) { console.warn('Запрос GPS при запуске:', e); }
}

// Сохраняем данные при уходе браузера в фон; iOS может выгружать вкладку.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveFlightLog(true);
});
window.addEventListener('pagehide', () => saveFlightLog(true));
// === КОНЕЦ БЛОКА 38 ===
