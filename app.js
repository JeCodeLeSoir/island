import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TerrainSystem } from './src/terrain/TerrainSystem.js?v=webgpu-187f';
import { OceanSystem } from './src/world/OceanSystem.js?v=webgpu-187g';
import { CloudVolumeSystem } from './src/world/CloudVolumeSystem.js?v=webgpu-187f';
import { CENTER } from './src/config.js';
import { bearingLabel, haversine, project } from './src/geo.js';
import { fetchEarthquakes } from './src/data/earthquakes.js';
import { cleanPlace, escapeHtml, formatReunionDate, formatReunionTime } from './src/ui/format.js';

const state = { events: [], filtered: [], objects: [], selected: null, depthLines: true, clouds: true, period: 1, minMag: 0 };
const els = Object.fromEntries(['scene','loading','liveState','liveText','eventCount','maxMagnitude','lastEvent','eventList','eventShown','signalQuakes','magnitude','magnitudeValue','tooltip','refreshBtn','homeBtn','toggleDepthBtn','toggleCloudsBtn','cloudCover','windState','cycloneState'].map(id => [id, document.getElementById(id)]));
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

let renderer, scene, camera, controls, quakeGroup, raycaster, pointer, ocean, islandGroup, terrainSystem, cloudSystem;
let animationId = 0;

async function initScene() {
  scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x071311, 0.008);
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 900);
  camera.position.set(42, 40, 58);
  renderer = new THREE.WebGPURenderer({ antialias: true, alpha: true, forceWebGL: !navigator.gpu });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(els.scene.clientWidth, els.scene.clientHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  await renderer.init();
  els.scene.appendChild(renderer.domElement);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = !reducedMotion;
  controls.dampingFactor = .055;
  controls.minDistance = 18;
  controls.maxDistance = 255;
  controls.maxPolarAngle = Math.PI * .48;
  controls.target.set(0, -2, 0);

  scene.add(new THREE.HemisphereLight(0xd0f5e4, 0x07100d, 3.1));
  const sun = new THREE.DirectionalLight(0xffead5, 4.1); sun.position.set(-80, 120, 55); scene.add(sun);
  const rim = new THREE.DirectionalLight(0x3bdcb1, 1.4); rim.position.set(90, 30, -80); scene.add(rim);

  ocean = new OceanSystem(scene);
  loadGameTerrain();
  createGrid();
  quakeGroup = new THREE.Group(); scene.add(quakeGroup);
  cloudSystem = new CloudVolumeSystem(scene);
  raycaster = new THREE.Raycaster(); pointer = new THREE.Vector2();
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerleave', () => els.tooltip.hidden = true);
  renderer.domElement.addEventListener('click', onCanvasClick);
  addEventListener('resize', resize);
  resize(); animate();
}

async function loadGameTerrain() {
  try {
    terrainSystem = await new TerrainSystem(scene).load();
    islandGroup = terrainSystem.group;
  } catch (error) {
    console.error('Terrain officiel indisponible.', error);
    setStatus('error', 'Terrain indisponible');
  }
}

function createGrid() {
  const grid = new THREE.GridHelper(260, 20, 0x35685c, 0x24493f); grid.position.y=-9.7;
  grid.material.transparent=true; grid.material.opacity=.16; scene.add(grid);
}

function resize() {
  if (!renderer) return;
  const w=els.scene.clientWidth, h=els.scene.clientHeight;
  camera.aspect=w/h; camera.updateProjectionMatrix(); renderer.setSize(w,h,false);
}

function animate(time=0) {
  animationId=requestAnimationFrame(animate); controls.update();
  ocean?.update(time, reducedMotion);
  terrainSystem?.update(camera, controls.target);
  if (!reducedMotion) {
    state.objects.forEach((obj,i)=>{ if(obj.userData.pulse) obj.userData.pulse.scale.setScalar(1+Math.sin(time*.003+i)*.16); });

  }
  renderer.render(scene,camera);
}

function createCloudVolume(samples) {
  const center=samples.reduce((best,s)=>haversine(CENTER.lat,CENTER.lon,s.latitude,s.longitude)<haversine(CENTER.lat,CENTER.lon,best.latitude,best.longitude)?s:best,samples[0]);
  cloudSystem.updateFromWeather(center.current);
  cloudSystem.visible=state.clouds;
  return center.current;
}

async function loadWeather(){
  try{
    const coordinates=[];
    for(let row=0;row<5;row++)for(let col=0;col<5;col++)coordinates.push({lat:-21.75+row*.34,lon:54.85+col*.39});
    const latitudes=coordinates.map(p=>p.lat).join(','),longitudes=coordinates.map(p=>p.lon).join(',');
    const [weatherResponse,gdacsResponse]=await Promise.all([
      fetch(`https://api.open-meteo.com/v1/forecast?latitude=${latitudes}&longitude=${longitudes}&current=cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,precipitation,wind_speed_10m,wind_direction_10m,wind_gusts_10m&timezone=Indian%2FReunion`),
      fetch('https://www.gdacs.org/gdacsapi/api/Events/geteventlist/EVENTS4APP')
    ]);
    if(!weatherResponse.ok)throw new Error(`Météo HTTP ${weatherResponse.status}`);
    const payload=await weatherResponse.json(),samples=Array.isArray(payload)?payload:[payload],weather=createCloudVolume(samples);
    els.cloudCover.textContent=`${Math.round(weather.cloud_cover)} %`;
    els.windState.textContent=`${Math.round(weather.wind_speed_10m)} km/h`;
    if(gdacsResponse.ok){
      const gdacs=await gdacsResponse.json();
      const cyclones=gdacs.features.filter(f=>f.properties?.eventtype==='TC'&&f.properties?.iscurrent==='true'&&f.geometry?.type==='Point'&&f.geometry.coordinates[0]>=25&&f.geometry.coordinates[0]<=105&&f.geometry.coordinates[1]>=-45&&f.geometry.coordinates[1]<=2).map(f=>({feature:f,distance:haversine(CENTER.lat,CENTER.lon,f.geometry.coordinates[1],f.geometry.coordinates[0])})).sort((a,b)=>a.distance-b.distance);
      if(cyclones.length){const c=cyclones[0],coords=c.feature.geometry.coordinates;els.cycloneState.textContent=`${c.feature.properties.eventname.replace(/-\d+$/,'')} · ${Math.round(c.distance).toLocaleString('fr-FR')} km · ${bearingLabel(CENTER.lat,CENTER.lon,coords[1],coords[0])}`;}
      else els.cycloneState.textContent='Aucun dans le bassin';
    }else els.cycloneState.textContent='Flux indisponible';
  }catch(error){console.warn('Météo indisponible',error);els.cloudCover.textContent='Indisponible';els.windState.textContent='—';els.cycloneState.textContent='Indisponible';}
}

async function loadEarthquakes() {
  setStatus('loading','Actualisation du catalogue…');
  els.loading.classList.remove('hidden');
  try {
    state.events = await fetchEarthquakes(state.period);
    applyFilters();
    setStatus('ready', `À jour · ${formatReunionTime(Date.now())} · La Réunion`);
  } catch (error) {
    console.error(error);
    setStatus('error','Données sismiques indisponibles');
    els.eventList.innerHTML='<li class="empty">Impossible de joindre le catalogue OVPF. Vérifiez la connexion puis réessayez.</li>';
  } finally {
    els.loading.classList.add('hidden');
  }
}

function setStatus(type,text) {
  // Le chargement est déjà indiqué au centre de la carte : ne pas le dupliquer dans l'en-tête.
  if(type==='loading') return;
  els.liveState.className=`live-state ${type}`; els.liveText.textContent=text;
}
function colorForMag(mag) { return mag>=4?0xff6a3d:mag>=2.5?0xffc857:0x72e0b7; }

function applyFilters() {
  state.filtered=state.events.filter(e=>e.mag>=state.minMag);
  renderQuakes(); renderList(); renderStats();
}

function renderQuakes() {
  quakeGroup.clear(); state.objects=[];
  const lineMat=new THREE.LineBasicMaterial({color:0x9ad4c0,transparent:true,opacity:.34,depthTest:false});
  state.filtered.forEach((e,i)=>{
    const p=project(e.lat,e.lon,e.depth), color=colorForMag(e.mag), radius=Math.max(.68,.58+e.mag*.3);
    const group=new THREE.Group(); group.position.copy(p); group.userData.event=e;
    const sphere=new THREE.Mesh(new THREE.SphereGeometry(radius,18,14),new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:.85,roughness:.35,depthTest:false})); sphere.userData.event=e; sphere.renderOrder=5; group.add(sphere);
    const pulse=new THREE.Mesh(new THREE.RingGeometry(radius*1.35,radius*1.6,32),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.55,side:THREE.DoubleSide,depthWrite:false,depthTest:false})); pulse.rotation.x=Math.PI/2; pulse.userData.event=e; pulse.renderOrder=5; group.add(pulse); group.userData.pulse=pulse;
    if(state.depthLines){
      const top=project(e.lat,e.lon,0);top.y=terrainSystem?terrainSystem.heightAt(e.lat,e.lon)+.25:-8;
      const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0,0,0),top.clone().sub(p)]),lineMat);line.renderOrder=4;group.add(line);
      const surfaceRing=new THREE.Mesh(new THREE.RingGeometry(radius*1.15,radius*1.48,30),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.8,side:THREE.DoubleSide,depthTest:false,depthWrite:false}));
      surfaceRing.position.copy(top.clone().sub(p));surfaceRing.rotation.x=-Math.PI/2;surfaceRing.renderOrder=5;group.add(surfaceRing);
    }
    quakeGroup.add(group); state.objects.push(group);
  });
}

function renderStats() {
  els.eventCount.textContent=state.filtered.length.toLocaleString('fr-FR');
  els.signalQuakes.textContent=state.filtered.length ? `${state.filtered.length} signal${state.filtered.length>1?'s':''}` : 'Calme';
  els.maxMagnitude.textContent=state.filtered.length?Math.max(...state.filtered.map(e=>e.mag)).toFixed(1).replace('.',','):'—';
  els.lastEvent.textContent=state.filtered.length?formatReunionDate(state.filtered[0].time,true):'—';
  els.eventShown.textContent=`${state.filtered.length} affiché${state.filtered.length>1?'s':''}`;
}

function renderList() {
  els.eventList.replaceChildren();
  if(!state.filtered.length){ els.eventList.innerHTML='<li class="empty">Aucun séisme trouvé avec ces filtres.</li>'; return; }
  state.filtered.slice(0,12).forEach(e=>{
    const li=document.createElement('li'), button=document.createElement('button'); button.type='button';
    button.className=`event-card ${e.mag>=4?'severe':e.mag>=2.5?'moderate':''}`; button.dataset.id=e.id;
    button.setAttribute('aria-label',`Magnitude ${e.mag.toFixed(1)}, ${e.place}, profondeur ${Math.round(e.depth)} kilomètres`);
    button.innerHTML=`<span class="mag">${e.mag.toFixed(1)}</span><span class="event-info"><strong>${escapeHtml(cleanPlace(e.place))}</strong><span>${formatReunionDate(e.time)}</span></span><span class="event-depth">${Math.round(e.depth)} km<br>prof.</span>`;
    button.addEventListener('click',()=>selectEvent(e)); li.appendChild(button); els.eventList.appendChild(li);
  });
}

function selectEvent(e) {
  state.selected=e.id; document.querySelectorAll('.event-card').forEach(x=>x.classList.toggle('active',x.dataset.id===e.id));
  const p=project(e.lat,e.lon,e.depth),focus=p.clone();focus.y=Math.max(-7,p.y);
  controls.target.copy(focus); camera.position.set(focus.x+52,focus.y+48,focus.z+70); controls.update();
}

function hitEvent(ev) {
  const rect=renderer.domElement.getBoundingClientRect(); pointer.x=((ev.clientX-rect.left)/rect.width)*2-1; pointer.y=-((ev.clientY-rect.top)/rect.height)*2+1;
  raycaster.setFromCamera(pointer,camera); return raycaster.intersectObjects(quakeGroup.children,true).find(h=>h.object.userData.event);
}
function onPointerMove(ev) {
  const hit=hitEvent(ev); if(!hit){els.tooltip.hidden=true;return;} const e=hit.object.userData.event;
  els.tooltip.innerHTML=`<strong>M ${e.mag.toFixed(1)} · ${Math.round(e.depth)} km</strong><span>${escapeHtml(cleanPlace(e.place))}<br>${formatReunionDate(e.time)} · heure de La Réunion</span>`;
  els.tooltip.hidden=false; const rect=els.scene.getBoundingClientRect(); els.tooltip.style.left=`${Math.min(ev.clientX-rect.left+14,rect.width-210)}px`; els.tooltip.style.top=`${Math.max(12,ev.clientY-rect.top-72)}px`;
}
function onCanvasClick(ev){ const hit=hitEvent(ev); if(hit) selectEvent(hit.object.userData.event); }

document.querySelectorAll('input[name="period"]').forEach(r=>r.addEventListener('change',e=>{state.period=Number(e.target.value);loadEarthquakes();}));
els.magnitude.addEventListener('input',e=>{state.minMag=Number(e.target.value);els.magnitudeValue.textContent=state.minMag===0?'Toutes':`M ${state.minMag.toFixed(1).replace('.',',')}+`;applyFilters();});
els.refreshBtn.addEventListener('click',loadEarthquakes);
els.homeBtn.addEventListener('click',()=>{
  state.selected=null;document.querySelectorAll('.event-card').forEach(x=>x.classList.remove('active'));
  controls.target.set(0,-2,0);camera.position.set(42,40,58);camera.lookAt(controls.target);controls.update();renderer.render(scene,camera);
});
els.toggleDepthBtn.addEventListener('click',()=>{state.depthLines=!state.depthLines;els.toggleDepthBtn.setAttribute('aria-pressed',String(state.depthLines));renderQuakes();});
els.toggleCloudsBtn.addEventListener('click',()=>{state.clouds=!state.clouds;cloudSystem.visible=state.clouds;els.toggleCloudsBtn.setAttribute('aria-pressed',String(state.clouds));});

async function bootstrap() {
  try {
    await initScene();
    await Promise.allSettled([loadEarthquakes(), loadWeather()]);
    setInterval(loadEarthquakes,300000);
    setInterval(loadWeather,900000);
  } catch(err) {
    console.error(err);
    els.loading.innerHTML='<p>Le rendu WebGPU/WebGL n’est pas disponible sur cet appareil.</p>';
    setStatus('error','3D indisponible');
    loadEarthquakes();
  }
}

bootstrap();

