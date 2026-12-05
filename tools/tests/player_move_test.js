'use strict';
const assert = require('node:assert/strict');
require('../dmath/global');
const { playerMoveTick, simHoldsPM } = require('../nades_ai/lineup_exec');
const { NADE_P: physics } = require('../../engine/nades/flight');
const traceFloor = (a,b,r) => b[2] < a[2] && a[2] >= r && b[2] <= r
  ? { f:(a[2]-r)/(a[2]-b[2]), n:[0,0,1] } : null;

function run(fps, inputs, trace = traceFloor, initial = {}) {
  const state = {x:0,y:0,z:0,vx:0,vy:0,vz:0,onGround:true,...initial};
  const rows = [];
  for(let frame=1; frame<=2*fps; frame++){
    const due = Math.floor(frame*physics.TICK/fps);
    while(rows.length < due){
      playerMoveTick(state, inputs(rows.length), 0, trace, physics, false);
      rows.push({...state});
    }
  }
  return rows;
}

const input = i => i < 45 ? {w:true} : i === 45 ? {space:true} : {a:i < 75};
const rows = run(60,input);
for(const fps of [30,144,240]) assert.deepEqual(run(fps,input),rows);
assert.equal(rows[44].vx,245);
assert.equal(rows[56].vx,rows[44].vx);
assert.equal(rows[56].vy,30);
assert.ok(Math.abs(Math.max(...rows.map(p=>p.z))-physics.JUMP_V**2/(2*physics.GRAV_P)) < 0.1);
assert.equal(rows.at(-1).onGround,true);
assert.equal(rows.at(-1).z,0);
const braking = run(60,i=>({w:i<45}));
assert.ok(braking[45].vx>0 && braking[45].vx<braking[44].vx);
const counter = run(60,i=>i<45?{w:true}:{s:true});
assert.ok(counter[45].vx<braking[45].vx && counter[45].vx>0);
const ledge = run(60,()=>({}),()=>null,{z:18});
assert.equal(ledge[0].z,18);
assert.equal(ledge[0].onGround,false);
assert.ok(ledge[1].z<18 && ledge[1].z>17);

const {playerMotionTick}=require('../../engine/nades/flight');
const base={x:0,y:0,z:0,vx:245,vy:0,vz:0,onGround:true};
const steering=playerMotionTick(base,{x:0,y:1,speed:245,crouch:false,jump:true},traceFloor,physics);
assert.ok(steering.jumped && steering.x>3 && steering.y>0);
assert.equal(steering.vx,245);
const stopped=playerMotionTick(base,{x:0,y:0,speed:245,crouch:false,brake:true},traceFloor,physics);
assert.ok(stopped.vx>0 && stopped.vx<braking[45].vx);
const slowed=playerMotionTick(base,{x:1,y:0,speed:130,crouch:false},traceFloor,physics);
assert.equal(slowed.vx,braking[45].vx);
assert.ok(slowed.vx>130);
let approaching = {...base,vx:0};
for(let i=0;i<20;i++) approaching = playerMotionTick(approaching,{x:1,y:0,speed:42,accelerationSpeed:130},traceFloor,physics);
assert.equal(approaching.vx,42);
const obstacle=playerMotionTick(base,{x:1,y:0,speed:245,crouch:false,bodies:[[34,0,0,72]]},traceFloor,physics);
assert.ok(obstacle.x>0 && obstacle.x<2 && obstacle.vx===0);
const stair=(a,b,r)=>{
  const edge=40-r,height=12;
  if(b[0]>a[0]&&a[0]<=edge&&b[0]>=edge&&a[2]-r<height)return {f:(edge-a[0])/(b[0]-a[0]),n:[-1,0,0]};
  const z=(a[0]>=edge?height:0)+r;
  return b[2]<a[2]&&a[2]>=z&&b[2]<=z ? {f:(a[2]-z)/(a[2]-b[2]),n:[0,0,1]} : null;
};
const climbed=run(60,()=>({w:true}),stair);
assert.ok(climbed.some(s=>s.z===12 && s.onGround));
assert.ok(climbed.at(-1).x>50);

const rampFloor=(a,b,r,surface)=>{
  if(surface!==1) return null;
  const start=a[2]-r-a[0]/2, end=b[2]-r-b[0]/2;
  return start>=0 && end<0 ? {f:start/(start-end),n:[-1/Math.sqrt(5),0,2/Math.sqrt(5)]} : null;
};
const rampLanding=playerMotionTick({...base,z:0.5,vz:-100,onGround:false},
  {x:1,y:0,speed:245,crouch:false},rampFloor,physics);
assert.equal(rampLanding.onGround,true);
assert.equal(rampLanding.vz,0);
assert.ok(rampLanding.x>0 && rampLanding.x<base.vx/physics.TICK);
assert.ok(Math.abs(rampLanding.z-rampLanding.x/2)<1e-8);

const batch = simHoldsPM([{key:'w',startMs:0,endMs:700},{key:'space',startMs:703,endMs:716},{key:'a',startMs:719,endMs:1170}],0,2000,0,[0,0,0],false,false,{trace:traceFloor},physics,{recordSteps:true});
assert.deepEqual(batch.pos,[rows.at(-1).x,rows.at(-1).y,rows.at(-1).z]);
if(process.argv.includes('--csv')){
  console.log('tick,run_jump_vx,run_jump_vy,run_jump_vz,run_jump_z,brake_vx,counterstrafe_vx');
  rows.forEach((s,i)=>console.log([i,s.vx,s.vy,s.vz,s.z,braking[i].vx,counter[i].vx].join(',')));
} else console.log('Player Mode: move, jump, air strafe, counter-strafe, ledge and 4 frame schedules OK');
