(function(){
  'use strict';
  const deg = 180/Math.PI;
  const angleDelta = (a,b) => Math.atan2(Math.sin(a-b),Math.cos(a-b));
  const axes = (a,b) => a.map((v,i)=>v-b[i]);
  const divided = (a,n) => a.map(v=>v/n);
  const anglePair = ([x,y,z]) => [Math.atan2(y,x),Math.atan2(z,Math.hypot(x,y))];
  const fields = ['cameraSpeed','speed','cameraAcceleration','aimSpeed','height'];
  const labels = ['Угловая скорость камеры, °/с','Скорость движения, ед./с','Угловое ускорение камеры, °/с²','Угловая скорость прицеливания, °/с','Высота, ед.'];
  const colors = {player:'#64c5ac',bot:'#f4ad70'};
  const names = {player:'Человек',bot:'Бот'};

  window.installMovementRecorder = function(api){
    const panel=document.createElement('details');
    panel.id='movementRecorder';
    panel.style.cssText='position:fixed;right:12px;bottom:48px;z-index:2000;width:min(560px,calc(100vw - 24px));background:#202020;color:#eee;border:1px solid #474747;border-radius:10px;padding:12px;font:13px system-ui';
    panel.innerHTML=`<summary style="cursor:pointer">Movement &amp; Camera Recorder</summary>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:12px 0">
      <section style="padding:8px;border:1px solid #555;border-radius:6px"><strong>Player Mode</strong><br><button data-source="player">Запись человека</button></section>
      <section style="padding:8px;border:1px solid #555;border-radius:6px"><strong>Bot POV</strong><br><select aria-label="Бот"></select> <button data-source="bot">Запись бота</button></section></div>
      <p role="status" style="min-height:1em"></p>
      <label>Метрика <select data-plot>${labels.map((label,i)=>`<option value="${fields[i]}">${label}</option>`).join('')}</select></label>
      <canvas width="1020" height="320" style="position:static;display:block;width:100%;height:auto;pointer-events:none" aria-label="График сравнения"></canvas>
      <div style="text-align:center"><span style="color:#64c5ac">● Человек</span> &nbsp; <span style="color:#f4ad70">● Бот</span></div>
      <input type="range" min="0" max="1000" value="0" aria-label="Время сравнения" style="width:100%">
      <output style="display:block;min-height:2em"></output>
      <button data-action="play">Воспроизвести график</button> <button data-action="json">JSON</button> <button data-action="csv">CSV</button>`;
    document.body.append(panel);
    const status=panel.querySelector('[role=status]'), chooser=panel.querySelector('select'), cursor=panel.querySelector('input');
    const plot=panel.querySelector('[data-plot]'), canvas=panel.querySelector('canvas'), ctx=canvas.getContext('2d');
    const out=panel.querySelector('output'), tracks={}, buttons=Array.from(panel.querySelectorAll('[data-source]'));
    let source=null, start=0, previous=null, mouse=[0,0], playing=null;
    const seconds=()=>Math.max(0,...Object.values(tracks).map(track=>track.samples.at(-1)?.time||0));
    function draw(){
      const W=canvas.width,H=canvas.height,L=80,R=W-20,T=14,B=H-35;
      const duration=seconds(), metric=plot.value, time=duration*Number(cursor.value)/1000;
      const values=Object.values(tracks).flatMap(track=>track.samples.map(row=>row[metric])).filter(Number.isFinite);
      let min=0,max=1; for(const v of values){min=Math.min(min,v);max=Math.max(max,v);}
      if(min===0 && max===1 && !values.length) out.textContent='График появится после записи';
      const x=t=>L+(R-L)*t/(duration||1), y=v=>B-(B-T)*(v-min)/(max-min);
      ctx.clearRect(0,0,W,H); ctx.font='20px system-ui'; ctx.lineWidth=1;
      for(let i=0;i<=4;i++){
        const v=min+(max-min)*i/4;ctx.strokeStyle='#444';ctx.beginPath();ctx.moveTo(L,y(v));ctx.lineTo(R,y(v));ctx.stroke();
        ctx.fillStyle='#ccc';ctx.fillText(v.toFixed(0),3,y(v)+6);
      }
      if(!values.length) return;
      const parts=[`${time.toFixed(2)} с`];
      for(const [kind,track] of Object.entries(tracks)){
        if(!track.samples.length) continue;
        ctx.strokeStyle=colors[kind];ctx.lineWidth=4;ctx.setLineDash(kind==='bot'?[10,8]:[]);ctx.beginPath();
        let connected=false;
        for(const s of track.samples){
          if(!Number.isFinite(s[metric])){connected=false;continue;}
          if(connected && !s.gap)ctx.lineTo(x(s.time),y(s[metric]));else ctx.moveTo(x(s.time),y(s[metric]));
          connected=true;
        }ctx.stroke();ctx.setLineDash([]);
        const sample=track.samples.find(s=>s.time>=time);
        if(sample && Number.isFinite(sample[metric])) parts.push(`${names[kind]} ${sample[metric].toFixed(1)} · XYZ ${sample.position.map(v=>v.toFixed(0)).join(' / ')}`);
      }
      ctx.strokeStyle='#aaa';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x(time),T);ctx.lineTo(x(time),B);ctx.stroke();
      out.textContent=parts.join(' | ');
    }
    function stop(){
      if(!source) return;
      status.textContent=`${names[source]} · ${tracks[source].samples.length} кадров`;
      source=null;recorder.active=false;
      buttons.forEach(b=>b.textContent=`Запись ${b.dataset.source==='player'?'человека':'бота'}`);draw();
    }
    function toggle(kind){
      if(source===kind){stop();return;}
      if(source)stop();
      const id=kind==='bot'?chooser.value:null;
      if(kind==='bot'&&!id)return;
      if(kind==='bot')api.follow(id);
      tracks[kind]={source:kind,botId:id,map:api.map,createdAt:new Date().toISOString(),samples:[]};
      previous=null;mouse=[0,0];start=performance.now();source=kind;recorder.botId=id;recorder.active=true;
      buttons.find(b=>b.dataset.source===kind).textContent='Остановить запись';
      status.textContent=kind==='player'?'Запись включена. Активируй управление игроком.':'Запись Bot POV. Движение начнётся после окончания закупки.';
    }
    const recorder=window.movementRecorder={active:false,botId:null,
      mouse(dx,dy){if(source==='player'){mouse[0]+=dx;mouse[1]+=dy;}},
      frame(simTick,p,bot,cam,toWorld,fpId,tickHz,support,shotAim,attempt){
        if(source==='player'&&!p || source==='bot'&&!bot)return;
        const now=performance.now(); if(!previous) start=now;
        const time=(now-start)/1000;
        const human=source==='player', tick=human?p.motionTick:simTick;
        if(previous && (human ? tick===previous.tick : time-previous.time<1/65))return;
        const position=human?[p.motion.x,p.motion.y,p.motion.z]:[...toWorld(bot.x,bot.y),bot.z??0];
        const aim=human?[-p.yaw,p.pitch]:[-(bot.facing||0),Number.isFinite(bot._aimPitch)?-bot._aimPitch/deg:null];
        const camera=human||fpId===bot.id?{...cam,eye:[...toWorld(cam.eye[0],cam.eye[1]),cam.eye[2]],target:[...toWorld(cam.target[0],cam.target[1]),cam.target[2]]}:null;
        const angles=camera?anglePair(axes(camera.target,camera.eye)):null;
        const dt=previous?time-previous.time:0;
        const tickDelta=previous?tick-previous.tick:0;
        const hz=human?64:tickHz;
        const gap=previous && (dt>0.1 || tickDelta<0 || tickDelta>Math.ceil(hz*0.1)) ? {wallSeconds:dt,tickDelta} : null;
        const velocity=human?[p.motion.vx,p.motion.vy,p.motion.vz]:bot._pmotion?[bot._pmotion.vx,bot._pmotion.vy,bot._pmotion.vz]:!previous||gap?null:tickDelta>0
          ? divided(axes(position,previous.position),tickDelta/hz) : previous.velocity;
        const angular=(a,b)=>a&&b&&!gap&&dt>0?a.map((v,i)=>Number.isFinite(v)&&Number.isFinite(b[i])?angleDelta(v,b[i])*deg/dt:null):null;
        const magnitude=(v)=>v && v.every(Number.isFinite)?Math.hypot(...v):null;
        const cameraVelocity=angular(angles,previous?.cameraAngles), aimVelocity=angular(aim,previous?.aim);
        const path=human?null:bot.path?.[bot.pathIdx];
        const row={time,tick,simTick,tickSource:human?'player-physics':'match',gap,position,velocity,
          acceleration:velocity&&previous?.velocity&&!gap&&tickDelta>0?divided(axes(velocity,previous.velocity),tickDelta/hz):null,
          aim,tracerDirection:shotAim,cameraAngles:angles,cameraVelocity,aimVelocity,
          cameraAngularAcceleration:cameraVelocity&&previous?.cameraVelocity&&!gap?divided(axes(cameraVelocity,previous.cameraVelocity),dt):null,
          camera,grounded:human?p.motion.onGround:support,groundedSource:human||bot._pmotion?'physics':'geometry-probe',
          jumping:human?!p.motion.onGround&&p.motion.vz>0:!!(bot._jc||bot._climb?.jump),
          crouching:human?!!p.duck:!!bot.crouching,inputs:human?{keys:[...p.keys],mouse:mouse.slice()}:null,
          command:human?null:{heading:Number.isFinite(bot.heading)?-bot.heading:null,waypoint:path?[...toWorld(path[0],path[1]),path[2]??null]:null,walk:!!bot.walking,requestedSpeed:bot.curSpeed==null?null:bot.curSpeed*Math.hypot(...axes(toWorld(1,0),toWorld(0,0))),reason:bot._moveWhy??null,stopReason:bot._stopWhy??null,lookReason:bot.lookReason??null,step:attempt},
          speed:velocity?Math.hypot(velocity[0],velocity[1]):null,cameraSpeed:magnitude(cameraVelocity),aimSpeed:magnitude(aimVelocity),height:position[2]};
        row.cameraAcceleration=magnitude(row.cameraAngularAcceleration);
        mouse=[0,0];previous=row;
        const samples=tracks[source].samples;samples.push(row);
        if(samples.length>=38400){stop();return;}
        if(samples.length%20===1)draw();
      }
    };
    panel.addEventListener('toggle',()=>{
      if(!panel.open)return;
      const selected=chooser.value;
      chooser.replaceChildren(...api.bots().map(b=>new Option(`${b.team} ${b.id}`,b.id)));
      if(selected)chooser.value=selected;
      draw();
    });
    buttons.forEach(b=>b.onclick=()=>toggle(b.dataset.source));
    cursor.oninput=draw;plot.onchange=draw;
    panel.querySelector('[data-action=play]').onclick=function(){
      if(playing!==null){cancelAnimationFrame(playing);playing=null;this.textContent='Воспроизвести график';return;}
      const duration=seconds();if(!duration)return;
      const base=performance.now();this.textContent='Пауза графика';
      const frame=now=>{cursor.value=Math.min(1000,(now-base)/duration);draw();if(Number(cursor.value)<1000)playing=requestAnimationFrame(frame);else{playing=null;this.textContent='Воспроизвести график';}};
      playing=requestAnimationFrame(frame);
    };
    function exportTracks(format){
      if(!Object.values(tracks).some(t=>t.samples.length))return;
      let content;
      if(format==='json')content=JSON.stringify({version:2,coordinates:{space:"game-world",up:"Z",angles:"radians, positive pitch up",angularRates:"degrees/sec"},tracks},null,2);
      else{
        const keys=Object.keys(Object.values(tracks).find(t=>t.samples.length).samples[0]);
        const csv=value=>`"${String(typeof value==='object'?JSON.stringify(value):value).replaceAll('"','""')}"`;
        content=['source,map,botId,'+keys.join(','),...Object.values(tracks).flatMap(t=>t.samples.map(s=>[t.source,t.map,t.botId,...keys.map(k=>s[k])].map(csv).join(',')))].join('\r\n');
      }
      const uri=URL.createObjectURL(new Blob([content],{type:format==='json'?'application/json':'text/csv'}));
      const link=document.createElement('a');link.href=uri;link.download=`movement-${api.map}.${format}`;link.click();setTimeout(()=>URL.revokeObjectURL(uri),1000);
    }
    for(const f of ['json','csv'])panel.querySelector(`[data-action=${f}]`).onclick=()=>exportTracks(f);
  };
})();
