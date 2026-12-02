(() => {
 'use strict';
 const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
 const stage=$('#stage'), canvas=$('#panorama'), TAU=Math.PI*2, MAX_FOV=1.46, START_FOV=1.12;
 const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
 const safePath=p=>typeof p==='string' && /^assets\/walkthrough-20261202\/(?:[123]kk|v\d{2})\/[a-z-]+\.webp$/.test(p);
 const query=new URLSearchParams(location.search), seen=new Map(), cache=new Map();
 const unitFrom=params=>(window.ALEXANDRA_UNITS||[]).find(unit=>unit.id===Number(params.get('jednotka')));
 let contextUnit=unitFrom(query), authorMode=false, authorIndex=0;
 let manifest, apartment, current, requested, requestSerial=0, view={yaw:0,pitch:0,fov:MAX_FOV}, hotspots=[], ready=false, gl, program, texture, uniforms, renderPending=false;
 let controlsEnabled=true;
 function effectiveFov(){const aspect=canvas.clientWidth/Math.max(1,canvas.clientHeight);return 2*Math.atan(Math.tan(view.fov/2)*Math.min(1,(16/9)/aspect));}
 function initGL(){
  gl=canvas.getContext('webgl',{alpha:false,antialias:false,preserveDrawingBuffer:true}); if(!gl) return false;
  const vertex='attribute vec2 a;varying vec2 uv;void main(){uv=a;gl_Position=vec4(a,0.,1.);}';
  const fragment=`precision highp float;varying vec2 uv;uniform sampler2D tex;uniform float yaw,pitch,fov,aspect;
   void main(){float sy=sin(yaw),cy=cos(yaw),sp=sin(pitch),cp=cos(pitch);vec3 r=vec3(cy,-sy,0.);vec3 f=vec3(sy*cp,cy*cp,sp);vec3 u=vec3(-sy*sp,-cy*sp,cp);vec3 d=normalize(r*uv.x*aspect*tan(fov*.5)+u*uv.y*tan(fov*.5)+f);vec2 t=vec2(fract(atan(d.x,d.y)/6.283185307+.5),.5-asin(clamp(d.z,-1.,1.))/3.141592654);gl_FragColor=texture2D(tex,t);}`;
  const shader=(type,source)=>{const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error('Shader unavailable');return s;};
  program=gl.createProgram();gl.attachShader(program,shader(gl.VERTEX_SHADER,vertex));gl.attachShader(program,shader(gl.FRAGMENT_SHADER,fragment));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Renderer unavailable');gl.useProgram(program);
  const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);const a=gl.getAttribLocation(program,'a');gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);
  texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  uniforms=Object.fromEntries(['yaw','pitch','fov','aspect'].map(k=>[k,gl.getUniformLocation(program,k)]));return true;
 }
 function draw(){
  renderPending=false;if(!ready||!gl||!canvas.clientWidth)return;
  const ratio=Math.min(devicePixelRatio||1,2),w=Math.round(canvas.clientWidth*ratio),h=Math.round(canvas.clientHeight*ratio);
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;gl.viewport(0,0,w,h);}
  gl.uniform1f(uniforms.yaw,view.yaw);gl.uniform1f(uniforms.pitch,view.pitch);gl.uniform1f(uniforms.fov,effectiveFov());gl.uniform1f(uniforms.aspect,w/h);gl.drawArrays(gl.TRIANGLES,0,6);projectHotspots();
 }
 function schedule(){if(!renderPending){renderPending=true;requestAnimationFrame(draw);}}
 function move(dx,dy,dz=0){if(!controlsEnabled)return;view.yaw=(view.yaw+dx)%TAU;view.pitch=Math.max(-1.35,Math.min(1.35,view.pitch+dy));view.fov=Math.max(.5,Math.min(MAX_FOV,view.fov+dz));schedule();}
 function upload(im){
  let source=im;const max=gl.getParameter(gl.MAX_TEXTURE_SIZE);
  if(im.width>max||im.height>max){const c=document.createElement('canvas');const scale=Math.min(max/im.width,max/im.height);c.width=Math.round(im.width*scale);c.height=Math.round(im.height*scale);c.getContext('2d').drawImage(im,0,0,c.width,c.height);source=c;}
  gl.bindTexture(gl.TEXTURE_2D,texture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,source);ready=true;schedule();
 }
 function image(url){
  if(cache.has(url))return cache.get(url);
  const promise=new Promise((resolve,reject)=>{const im=new Image();im.decoding='async';im.onload=()=>resolve(im);im.onerror=()=>{cache.delete(url);reject(Error('Image unavailable'));};im.src=url;});cache.set(url,promise);
  // Keep only a few full panoramas in memory on phones.
  const cacheLimit=matchMedia('(max-width:768px)').matches?3:6;if(cache.size>cacheLimit)cache.delete(cache.keys().next().value);return promise;
 }
 function defaultView(node){const t=node.target||[node.position[0],node.position[1]+1,node.position[2]],p=node.position;const dx=t[0]-p[0],dy=t[1]-p[1],dz=t[2]-p[2];return {yaw:Math.atan2(dx,dy),pitch:Math.atan2(dz,Math.hypot(dx,dy)),fov:START_FOV};}
 function matchingContext(){return contextUnit&&manifest.unitLayouts[contextUnit.id]===apartment.id?contextUnit:null;}
 function unitOptions(){
  const chooser=$('#tour-unit');
  for(let floor=1;floor<=6;floor++){
   const group=document.createElement('optgroup');group.label=floor+'. NP';
   for(const unit of (window.ALEXANDRA_UNITS||[]).filter(u=>u.floor===floor&&manifest.unitLayouts[u.id]).sort((a,b)=>a.id-b.id)){
    const option=document.createElement('option');option.value=unit.id;option.textContent='Byt '+String(unit.id).padStart(2,'0')+' · '+unit.layout;
    group.append(option);
   }
   if(group.children.length)chooser.append(group);
  }
  chooser.onchange=()=>{
   if(!apartment)return;
   contextUnit=(window.ALEXANDRA_UNITS||[]).find(u=>String(u.id)===chooser.value);
   chooseApartment(contextUnit?.layout||apartment.typology,'living');
  };
 }
 function updateURL(mode='replace'){if(mode==='none')return;const url=new URL(location.href);url.searchParams.set('byt',apartment.typology);url.searchParams.set('mistnost',current.id);const unit=matchingContext();if(unit){url.searchParams.set('jednotka',unit.id);url.searchParams.set('podlazi',unit.floor);}else{url.searchParams.delete('jednotka');url.searchParams.delete('podlazi');}if(url.href!==location.href)history[mode==='push'?'pushState':'replaceState'](null,'',url);}
 function returnToSelection(){const unit=matchingContext();const href=unit?`index.html?podlazi=${unit.floor}&byt=${unit.id}#byty`:'index.html#byty';$$('[data-tour-return]').forEach(link=>{link.href=href;link.setAttribute('aria-label',unit?`Zpět na výběr bytů, byt ${String(unit.id).padStart(2,'0')}`:'Zpět na výběr bytů');});const context=$('#tour-unit-context');if(context){context.hidden=!unit;context.textContent=unit?`Byt ${String(unit.id).padStart(2,'0')} · ${unit.layout} · ${unit.floor}. NP`:'';}const catalog=$('#tour-bathroom-link');if(catalog){catalog.href=`index.html#bathroom-${apartment.typology}`;catalog.textContent=`Vybavení koupelny ${apartment.label}`;}}
 function syncUI(historyMode){
  const visitKey=matchingContext()?.id||apartment.id;
  const visited=seen.get(visitKey)||new Set();visited.add(current.id);seen.set(visitKey,visited);
  $('#room-meta').textContent=`${apartment.label} / 360° NÁVRH INTERIÉRU`;
  $('#room-title').textContent=current.label;
  canvas.setAttribute('aria-label',`${current.label}, ${apartment.label}, 360° interiér. Šipky mění směr, plus a minus přibližují. Místnosti vyberete tlačítky pod prohlídkou.`);
  $('#fallback-image').alt=`Náhled místnosti ${current.label}, ${apartment.label}`;
  $('#tour-summary').textContent=`${apartment.nodes.length} propojených stanovišť`;
  $('#tour-unit').value=matchingContext()?.id||'';
  $('#source-plan').href=matchingContext()?.plan || `plans/byty-20261124/byt-${String(apartment.sourceUnit).padStart(2,'0')}.pdf`;
  $('#apartment-note').textContent='';
  $('#room-description').textContent='';
  const gallery=new URL('interiors.html',location.href);
  gallery.searchParams.set('typology',apartment.label);
  const category=roomReferences()[0]?.category;
  if(category)gallery.searchParams.set('room',category);
  if(matchingContext())gallery.searchParams.set('jednotka',contextUnit.id);
  gallery.searchParams.set('mistnost',current.id);
  $('#room-gallery').href=gallery.pathname+gallery.search+'#gallery';
  $('#room-gallery').hidden=Boolean(apartment.study);
  $('#tour-bathroom-link').hidden=Boolean(apartment.study);
  $('#study-note').hidden=!apartment.study;
  $$('[data-apartment]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.apartment===apartment.typology)));
  $('#room-list').innerHTML=apartment.nodes.map((n,i)=>`<button type="button" class="room-card ${visited.has(n.id)?'visited':''}" data-node="${escape(n.id)}" aria-current="${n.id===current.id}" aria-label="Přejít do místnosti: ${escape(n.label)}"><img src="${escape(n.thumb)}" alt="" loading="lazy" width="480" height="290"><small aria-hidden="true">${visited.has(n.id)?'✓':String(i+1).padStart(2,'0')}</small><span>${escape(n.label)}</span></button>`).join('');
  $('#visited-count').textContent=`Prohlédnuto ${visited.size} z ${apartment.nodes.length} stanovišť`;
  $('#adjacent-rooms').innerHTML=(current.links||[]).map(link=>{const n=apartment.nodes.find(n=>n.id===link.to);return n?`<button type="button" data-adjacent="${escape(n.id)}">${escape(n.label)} <span aria-hidden="true">${window.AlexandraArrows.svg('arrow-right')}</span></button>`:'';}).join('');
  renderMap();buildHotspots();returnToSelection();updateURL(historyMode);showMode();
 }
 function roomReferences(){return apartment?.study?[]:manifest?.references[apartment?.typology]?.[current?.id]||[];}
 function showMode(){
  const refs=roomReferences(), active=Boolean(authorMode&&refs.length);
  stage.classList.toggle('is-author-view',active);
  $('#show-panorama').setAttribute('aria-pressed',String(!active));
  $('#show-author').setAttribute('aria-pressed',String(active));
  $('#show-author').disabled=!refs.length;
  $('#show-author').hidden=!refs.length;
  const picture=$('#author-view');
  picture.hidden=!active;
  $('#author-controls').hidden=!active||refs.length<2;
  $('#author-status').hidden=!active;
  if(active){
   const ref=refs[authorIndex]||refs[0];
   if(picture.getAttribute('src')!==ref.src){picture.sizes='100vw';picture.srcset=ref.fullWidth>ref.width?ref.src+' '+ref.width+'w, '+ref.full+' '+ref.fullWidth+'w':'';picture.src=ref.src;}
   picture.alt=ref.title+' · '+apartment.label+' · vizualizace autora';
   $('#author-status').textContent=`${authorIndex+1} / ${refs.length} · ${ref.title}`;
  }
  $('#room-meta').textContent=apartment.label+(active?' / TYPOVÁ VIZUALIZACE AUTORA':' / 360° NÁVRH INTERIÉRU');
  canvas.tabIndex=active?-1:0;
  $('#hotspots').inert=active;
 }
 $('#show-panorama').onclick=()=>{if(current){authorMode=false;showMode();schedule();}};
 $('#show-author').onclick=()=>{if(current){authorMode=true;showMode();}};
 for(const [selector,delta] of [['#author-prev',-1],['#author-next',1]]){
  $(selector).onclick=()=>{const count=roomReferences().length;if(count){authorIndex=(authorIndex+delta+count)%count;showMode();}};
 }
 function mapRoom(label){
  const s=label.toLocaleLowerCase('cs');
  if(s.includes('koupel'))return 'bathroom';
  if(s.includes('ložnic'))return 'bedroom';
  if(s.includes('předsí')||s.includes('chodb'))return 'hall';
  if(s.includes('wc')||s.includes('toalet'))return 'wc';
  if(s.includes('komor')||s.includes('pracov'))return apartment.nodes.some(n=>n.id==='komora')?'komora':'storage';
  if(s.includes('obýv')||s.includes('obytn')||s.includes('kuchy'))return 'living';
  return '';
 }
 function renderMap(){
  const unitId=matchingContext()?.id||Number(apartment.sourceUnit);
  const plan=manifest.unitPlans[unitId], markers=manifest.planMarkers[plan];
  if(markers&&/^byt-\d{2}$/.test(plan)){
   const pins=markers.rooms.map(r=>{
    const node=mapRoom(r.label);
    if(!apartment.nodes.some(n=>n.id===node)||!Number.isFinite(r.x)||!Number.isFinite(r.y))return '';
    return `<button type="button" class="iso-pin" style="left:${r.x*100}%;top:${r.y*100}%" data-map-node="${node}" aria-current="${node===current.room}" aria-label="${escape(r.label)}" title="${escape(r.label)}">${r.number}</button>`;
   }).join('');
   const study=Boolean(apartment.study);
   const src=study?'assets/pudorysy-20261124/byt-51.webp':`assets/podklady-20261126/${plan}.webp`;
   $('#floor-map').innerHTML=`<div class="tour-isometry ${study?'study-plan':''}"><img loading="lazy" decoding="async" src="${src}" width="${study?551:640}" height="${study?922:640}" alt="Půdorys bytu ${unitId} od autora projektu">${pins}</div>`;
   $('#map-caption').textContent=`Byt ${String(unitId).padStart(2,'0')} · vyberte místnost v půdorysu nebo v seznamu.`;
  }else{
  const [w,d]=apartment.bounds;
  const polygons=(apartment.rooms||[]).map(r=>`<polygon class="map-room ${r.id===current.room?'active':''}" points="${r.polygon.map(p=>`${p[0]},${d-p[1]}`).join(' ')}"><title>${escape(r.label)}</title></polygon>`).join('');
  const points=apartment.nodes.map((n,i)=>`<g data-map-node="${escape(n.id)}" role="button" tabindex="0" aria-label="Přejít: ${escape(n.label)}"><circle class="map-node ${n.id===current.id?'active':''}" cx="${n.position[0]}" cy="${d-n.position[1]}" r=".19"/><text class="map-text" x="${n.position[0]}" y="${d-n.position[1]+.055}" ${n.id===current.id?'style="fill:white"':''}>${i+1}</text><title>${escape(n.label)}</title></g>`).join('');
  $('#floor-map').innerHTML=`<svg viewBox="-.25 -.25 ${w+.5} ${d+.5}" role="group" aria-label="Orientační půdorys ${escape(apartment.label)}">${polygons}<path id="map-bearing" class="map-bearing" d="M0,0 L-.4,-.75 Q0,-.95 .4,-.75Z" aria-hidden="true"/>${points}</svg>`;
   $('#map-caption').textContent='Vyberte místnost v půdorysu nebo v seznamu.';
  }
  $('#map-room-list').innerHTML=apartment.nodes.map((n,i)=>`<button type="button" data-map-node="${escape(n.id)}" aria-current="${n.id===current.id}"><span aria-hidden="true">${String(i+1).padStart(2,'0')}</span>${escape(n.label)}</button>`).join('');
 }
 function buildHotspots(){
  hotspots=[];$('#hotspots').replaceChildren();
  for(const link of current.links||[]){const target=apartment.nodes.find(n=>n.id===link.to);if(!target)continue;const b=document.createElement('button');b.type='button';b.className='hotspot';b.setAttribute('aria-label',`Přejít: ${target.label}`);b.innerHTML=`<span class="dot" aria-hidden="true">${window.AlexandraArrows.svg('chevron-up')}</span><span class="hotspot-label">${escape(target.label)}</span>`;b.onclick=()=>navigate(target.id);$('#hotspots').append(b);const p=link.portal||[target.position[0],target.position[1],.45];hotspots.push({element:b,vector:p.map((v,i)=>v-current.position[i])});}
  projectHotspots();
 }
 function projectHotspots(){
  const w=canvas.clientWidth,h=canvas.clientHeight,sy=Math.sin(view.yaw),cy=Math.cos(view.yaw),sp=Math.sin(view.pitch),cp=Math.cos(view.pitch),tan=Math.tan(effectiveFov()/2);
  const topLimit=$('.stage-top').offsetHeight+40,bottomLimit=$('.stage-bottom').offsetHeight+40;
  const bearing=$('#map-bearing');if(bearing&&current)bearing.setAttribute('transform',`translate(${current.position[0]},${apartment.bounds[1]-current.position[1]}) rotate(${view.yaw*180/Math.PI})`);
  for(const {element,vector:[x,y,z]} of hotspots){const right=x*cy-y*sy,along=x*sy+y*cy,forward=along*cp+z*sp,up=-along*sp+z*cp;const px=w/2+(right/forward)/(tan*w/h)*w/2,py=h/2-(up/forward)/tan*h/2;const visible=ready&&forward>.05&&px>32&&px<w-32&&py>topLimit&&py<h-bottomLimit;element.hidden=!visible;if(visible){element.style.left=`${px}px`;element.style.top=`${py}px`;element.classList.toggle('label-left',px>w*.5);}}
 }
 function busy(value,label){stage.setAttribute('aria-busy',String(value));$('#loading').hidden=!value;if(label)$('#load-status').textContent=label;}
 async function navigate(id,selectedApartment=apartment,{historyMode='push',revealStage=false}={}){
  const node=selectedApartment.nodes.find(n=>n.id===id);if(!node)return;const initiatingElement=document.activeElement;const focusKind=initiatingElement?.closest('[data-node]')?'room':initiatingElement?.closest('[data-map-node]')?'map':initiatingElement?.closest('.hotspot,[data-adjacent]')?'canvas':null;requested={node,apartment:selectedApartment};const serial=++requestSerial;busy(true,`Vstupujeme: ${node.label}…`);$('#error-panel').hidden=true;
  try{
   const first=gl?await image(node.preview).catch(()=>image(node.src)):await image(node.thumb);
   if(serial!==requestSerial)return;
   apartment=selectedApartment;current=node;view=defaultView(node);authorIndex=0;
   if(gl){upload(first);canvas.hidden=false;$('#fallback-image').hidden=true;}
   else{canvas.hidden=true;$('#fallback-image').src=node.thumb;$('#fallback-image').hidden=false;$('#show-panorama').textContent='Pohled do místnosti';$('#navigation-hint').textContent='Další místnost vyberete v půdorysu nebo pod prohlídkou.';}
   stage.dataset.quality=gl?'preview':'still';
   ready=!!gl;busy(false);syncUI(historyMode);schedule();
   const actionStillFocused=document.activeElement===initiatingElement||(document.activeElement===document.body&&!initiatingElement?.isConnected);
   if(revealStage&&actionStillFocused){
    const focusTarget=canvas.hidden||authorMode?$('#room-title'):canvas;
    if(focusTarget!==canvas)focusTarget.setAttribute('tabindex','-1');
    focusTarget.focus({preventScroll:true});
    stage.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
   }else if(focusKind&&!initiatingElement.isConnected&&document.activeElement===document.body){const focusTarget=focusKind==='room'?$(`[data-node="${CSS.escape(node.id)}"]`):focusKind==='map'?$(`[data-map-node="${CSS.escape(node.id)}"]`):canvas;focusTarget?.focus({preventScroll:true});}
   if(gl){
    const limit=gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const compact=limit<manifest.width||navigator.connection?.saveData;
    const detail=limit<=2048?node.preview:compact?node.medium:node.src;
    image(detail).then(full=>{
     if(serial!==requestSerial||!gl||gl.isContextLost())return;
     upload(full);stage.dataset.quality='full';
     if(!navigator.connection?.saveData){
      const neighbor=selectedApartment.nodes.find(n=>n.id===node.links?.[0]?.to);
      if(neighbor)image(neighbor.preview).catch(()=>{});
     }
    }).catch(()=>{ /* The smaller panorama remains fully navigable. */ });
   }
  }catch(error){if(serial!==requestSerial)return;console.warn('Panorama could not be displayed:',error.message);busy(false);$('#error-panel').hidden=false;$('#error-detail').textContent=`Místnost „${node.label}“ se nepodařilo načíst. Zkuste to znovu nebo vyberte jinou místnost.`;}
 }
 function chooseApartment(id,nodeId,historyMode='push'){
  const type=window.AlexandraLayouts.mediaId(id);
  const key=contextUnit&&window.AlexandraLayouts.mediaId(contextUnit.layout)===type?manifest.unitLayouts[contextUnit.id]:type;
  const a=manifest.apartments.find(item=>item.id===key);
  if(!a)return false;
  for(const name of ['map','help'])togglePanel(name,false);
  navigate(a.nodes.some(n=>n.id===nodeId)?nodeId:a.defaultNode||a.nodes[0].id,a,{historyMode});
  return true;
 }
 const pointers=new Map();let previousPinch=0;
 canvas.addEventListener('pointerdown',e=>{canvas.setPointerCapture(e.pointerId);canvas.focus({preventScroll:true});pointers.set(e.pointerId,[e.clientX,e.clientY]);previousPinch=0;});
 canvas.addEventListener('pointermove',e=>{if(!pointers.has(e.pointerId))return;const previous=pointers.get(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY]);if(pointers.size===2){const p=[...pointers.values()],distance=Math.hypot(p[0][0]-p[1][0],p[0][1]-p[1][1]);if(previousPinch)move(0,0,(previousPinch-distance)*.004);previousPinch=distance;}else{move(-(e.clientX-previous[0])*.0045,(e.clientY-previous[1])*.0045);}});
 for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,e=>{pointers.delete(e.pointerId);previousPinch=0;});
 canvas.addEventListener('wheel',e=>{if(document.activeElement!==canvas)return;e.preventDefault();move(0,0,e.deltaY*.001);},{passive:false});
 canvas.addEventListener('keydown',e=>{if(e.altKey||e.ctrlKey||e.metaKey)return;const delta={ArrowLeft:[-.12,0],ArrowRight:[.12,0],ArrowUp:[0,.1],ArrowDown:[0,-.1],'+':[0,0,-.1],'=':[0,0,-.1],'-':[0,0,.1],Home:null}[e.key];if(e.key==='Home'){e.preventDefault();if(current){view=defaultView(current);schedule();}}else if(delta){e.preventDefault();move(...delta);}});
 $('#look-left').onclick=()=>move(-.22,0);$('#look-right').onclick=()=>move(.22,0);$('#look-up').onclick=()=>move(0,.16);$('#look-down').onclick=()=>move(0,-.16);$('#zoom-in').onclick=()=>move(0,0,-.12);$('#zoom-out').onclick=()=>move(0,0,.12);$('#view-reset').onclick=()=>{if(current){view=defaultView(current);schedule();}};
 const inertSiblings=new Map();
 function isolateStage(value){
  if(value){let branch=stage;while(branch.parentElement&&branch!==document.body){for(const sibling of branch.parentElement.children){if(sibling!==branch&&!inertSiblings.has(sibling)){inertSiblings.set(sibling,sibling.inert);sibling.inert=true;}}branch=branch.parentElement;}}
  else{for(const [element,wasInert] of inertSiblings)element.inert=wasInert;inertSiblings.clear();}
 }
 function fullscreenState(value){$('#fullscreen').setAttribute('aria-label',value?'Ukončit celou obrazovku':'Celá obrazovka');$('#fullscreen').title=value?'Ukončit celou obrazovku':'Celá obrazovka';$('#fullscreen').setAttribute('aria-pressed',String(value));}
 function expandStage(value){stage.classList.toggle('is-expanded',value);document.body.classList.toggle('tour-expanded',value);isolateStage(value);fullscreenState(value);if(value)$('#fullscreen').focus({preventScroll:true});schedule();}
 $('#fullscreen').onclick=async()=>{if(stage.classList.contains('is-expanded')){expandStage(false);return;}try{if(document.fullscreenElement)await document.exitFullscreen();else if(stage.requestFullscreen)await stage.requestFullscreen();else expandStage(true);}catch(_){expandStage(true);}};
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){const name=['map','help'].find(n=>!$(`#${n}-panel`).hidden);if(name){e.preventDefault();togglePanel(name,false);$(`#${name}-toggle`).focus();return;}if(stage.classList.contains('is-expanded')){e.preventDefault();expandStage(false);$('#fullscreen').focus();}}
  if(e.key==='Tab'&&(stage.classList.contains('is-expanded')||document.fullscreenElement===stage)){const focusable=[...stage.querySelectorAll('button:not(:disabled),summary,a[href],canvas[tabindex="0"],[role="button"][tabindex="0"]')].filter(el=>!el.closest('[hidden]')&&el.getClientRects().length);const first=focusable[0],last=focusable.at(-1);if(e.shiftKey&&(document.activeElement===first||!stage.contains(document.activeElement))){e.preventDefault();last?.focus();}else if(!e.shiftKey&&(document.activeElement===last||!stage.contains(document.activeElement))){e.preventDefault();first?.focus();}}
 });
 document.addEventListener('fullscreenchange',()=>{const active=document.fullscreenElement===stage;fullscreenState(active);if(!active)$('#fullscreen').focus({preventScroll:true});schedule();});
 function togglePanel(name,open){const p=$(`#${name}-panel`),b=$(`#${name}-toggle`);const value=open??p.hidden;p.hidden=!value;b.setAttribute('aria-expanded',String(value));if(value){const other=name==='map'?'help':'map';$(`#${other}-panel`).hidden=true;$(`#${other}-toggle`).setAttribute('aria-expanded','false');p.scrollTop=0;$(`#${name}-close`).focus({preventScroll:true});}}
 for(const name of ['map','help']){$(`#${name}-toggle`).onclick=()=>togglePanel(name);$(`#${name}-close`).onclick=()=>{togglePanel(name,false);$(`#${name}-toggle`).focus();};}
 document.addEventListener('pointerdown',e=>{for(const name of ['map','help']){const panel=$(`#${name}-panel`);if(!panel.hidden&&!panel.contains(e.target)&&!$(`#${name}-toggle`).contains(e.target))togglePanel(name,false);}});
 $('#room-list').onclick=e=>{const b=e.target.closest('[data-node]');if(b)navigate(b.dataset.node,apartment,{revealStage:true});};
 $('#adjacent-rooms').onclick=e=>{const b=e.target.closest('[data-adjacent]');if(b)navigate(b.dataset.adjacent,apartment,{revealStage:true});};
 function mapNavigate(e){const b=e.target.closest('[data-map-node]');if(b){navigate(b.dataset.mapNode);togglePanel('map',false);if(!canvas.hidden)canvas.focus({preventScroll:true});else $('#map-toggle').focus({preventScroll:true});}}
 $('#floor-map').onclick=mapNavigate;$('#map-room-list').onclick=mapNavigate;
 $('#floor-map').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){const b=e.target.closest('[data-map-node]');if(b){e.preventDefault();mapNavigate(e);}}};
 $$('[data-apartment]').forEach(b=>b.onclick=()=>{if(manifest)chooseApartment(b.dataset.apartment);});
 $('#retry').onclick=()=>manifest&&requested?navigate(requested.node.id,requested.apartment):load();
 function enablePanoramaControls(value){
  controlsEnabled=value;
  $$('.view-controls button,.direction-controls button').forEach(b=>{if(b.id!=='fullscreen')b.disabled=!value;});
 }
 canvas.addEventListener('webglcontextlost',e=>{
  e.preventDefault();ready=false;gl=null;enablePanoramaControls(false);
  if(requested)navigate(requested.node.id,requested.apartment,{historyMode:'replace'});
 });
 canvas.addEventListener('webglcontextrestored',()=>{
  try{
   if(initGL()){
    enablePanoramaControls(true);$('#show-panorama').textContent='Prohlídka 360°';
    $('#navigation-hint').textContent='Táhněte pro rozhlédnutí · značky vás provedou bytem';
    if(requested)navigate(requested.node.id,requested.apartment,{historyMode:'replace'});
   }
  }catch(_){gl=null;enablePanoramaControls(false);}
 });
 function chooseFromURL(params,historyMode){
  contextUnit=unitFrom(params);
  const type=contextUnit?.layout||params.get('byt')||'3kk';
  if(!chooseApartment(type,params.get('mistnost'),historyMode))chooseApartment('3kk',null,historyMode);
 }
 window.addEventListener('popstate',()=>{if(manifest)chooseFromURL(new URLSearchParams(location.search),'none');});
 new ResizeObserver(schedule).observe(stage);
 async function load(){
  busy(true,'Načítání prohlídky…');$('#error-panel').hidden=true;
  try{
   const r=await fetch('assets/walkthrough-20261202/manifest.json',{cache:'no-cache'});
   if(!r.ok)throw Error('Manifest');
   manifest=await r.json();
   if(manifest.version!==4||!manifest.apartments?.length)throw Error('No apartments');
   for(const a of manifest.apartments){
    if(!a.nodes?.length||a.nodes.some(n=>![n.src,n.preview,n.thumb,n.medium].every(safePath)))throw Error('Invalid assets');
   }
   if(!$('#tour-unit optgroup'))unitOptions();
   try{initGL();}catch(_){gl=null;}
   enablePanoramaControls(!!gl);
   chooseFromURL(query,'replace');
  }
  catch(_){busy(false);$('#error-panel').hidden=false;$('#error-detail').textContent='Prohlídku se nepodařilo načíst. Zkuste stránku obnovit.';}
 }
 load();
})();
