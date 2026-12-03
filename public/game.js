// Original procedural station backdrop. A story can substitute its own art per scene.
const canvas = document.querySelector('#world');
function paint() {
  const w=canvas.clientWidth,h=canvas.clientHeight,d=Math.min(devicePixelRatio || 1,2);
  canvas.width=w*d;canvas.height=h*d;
  const c=canvas.getContext('2d'); c.scale(d,d);
  const sky=c.createLinearGradient(0,0,0,h);
  sky.addColorStop(0,'#213c57');sky.addColorStop(.45,'#819598');sky.addColorStop(.72,'#47616d');sky.addColorStop(1,'#1f3547');
  c.fillStyle=sky;c.fillRect(0,0,w,h);
  function poly(color,pts){c.fillStyle=color;c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x*w,y*h):c.moveTo(x*w,y*h));c.closePath();c.fill();}
  function line(color,x,y,u,v,size){c.strokeStyle=color;c.lineWidth=size;c.beginPath();c.moveTo(x*w,y*h);c.lineTo(u*w,v*h);c.stroke();}
  for(let i=0;i<48;i++){
    const x=i/47,roof=.43-.11*(.5+.5*Math.sin(i*13.3))-.035*Math.cos(i*2);
    c.fillStyle=i%2?'#526a79':'#5b707c';c.fillRect(x*w,roof*h,w/43,(.53-roof)*h);
    if(i%3===0){c.fillStyle='#cdb891';c.fillRect(x*w+2,(roof+.024)*h,3,3);}
  }
  poly('#455762',[[0,.5],[1,.49],[1,.54],[0,.57]]);
  poly('#536875',[[0,.56],[1,.52],[1,1],[0,1]]);
  poly('#273d4a',[[0,.63],[.92,.51],[1,.52],[0,.85]]);
  for(let i=0;i<2;i++)line('#bac4bb',0,.66+i*.12,.97,.515,2);
  poly('#83908c',[[0,.91],[1,.52],[1,1],[0,1]]);
  line('#e9c893',0,.94,1,.53,4);
  poly('#263c4b',[[0,0],[1,0],[1,.09],[0,.30]]);
  for(let i=0;i<9;i++)line('#49606a',i/8,0,i/8-.16,.29-(i/8)*.21,3);
  line('#152c3a',0,.29,1,.08,10);
  for(const x of [.15,.44,.69,.88]){
    const top=.29-x*.21,bottom=.89-x*.33;
    line('#334958',x,top,x,bottom,Math.max(3,9*(1-x)));
    line('#78888a',x+.004,top,x+.004,bottom,1);
    const lx=x+.045,ly=top-.008,r=Math.min(w,h)*.075;
    const glow=c.createRadialGradient(lx*w,ly*h,0,lx*w,ly*h,r);
    glow.addColorStop(0,'#ffe3a7aa');glow.addColorStop(1,'#ffe3a700');c.fillStyle=glow;c.fillRect(lx*w-r,ly*h-r,2*r,2*r);
    line('#ffe8b3',lx-.016,ly,lx+.018,ly-.003,4);
  }
  // Station clock. Scale in CSS pixels so its face stays round on mobile.
  const radius=Math.min(w,h)*.05,x=w*.7,y=h*.27;
  line('#293d45',.7,.14,.7,.27,4);
  c.beginPath();c.arc(x,y,radius,0,Math.PI*2);c.fillStyle='#e4d9ba';c.fill();c.lineWidth=4;c.strokeStyle='#39494a';c.stroke();
  c.strokeStyle='#334553';c.lineWidth=2;c.beginPath();c.moveTo(x-radius*.18,y-radius*.56);c.lineTo(x,y);c.lineTo(x+radius*.70,y+radius*.18);c.stroke();
  for(let i=0;i<120;i++){const rx=(i*.61803)%1,ry=(i*.4191)%1;line('#d6e2e539',rx,ry,rx-.002,ry+.013,1);}
}
new ResizeObserver(paint).observe(canvas);

const el=id=>document.getElementById(id);
let current, busy=false;
async function request(url, options) {
  const res=await fetch(url,options),data=await res.json();
  if(!res.ok) throw Error(data.error || '请求失败');return data;
}
function render(node) {
  current=node;
  for(const id of ['scene','speaker','line']) el(id).textContent=id==='line'?node.text:node[id];
  const reply=node.mode==='reply';
  el('reply').hidden=el('label').hidden=el('help').hidden=!reply;
  el('reply').required=reply;el('help').open=false;
  el('examples').textContent=node.hints.join('　／　');
  el('go').textContent=reply?'回应 →':node.mode==='end'?'重新阅读 ↺':'继续阅读 →';
  for (const id of ['art','portrait']) {
    const image=el(id);image.hidden=!node[id];
    if(node[id]) image.src='/art/'+node[id]; else image.removeAttribute('src');
  }
}
async function play(restart=false) {
  if(busy)return;
  busy=true;el('go').disabled=el('restart').disabled=el('reply').disabled=true;
  try {
    if(restart || !current || current.mode==='end'){
      const data=await request('/api/start');el('title').textContent=document.title=data.title;
      el('matcher').textContent=data.matcher;render(data.node);el('reply').value='';el('notice').textContent='';
    } else {
      const data=await request('/api/turn',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({current:current.id,reply:el('reply').value})});
      render(data.node);el('notice').textContent=data.notice || '';if(!data.notice)el('reply').value='';
    }
  } catch(err){el('notice').textContent=err.message;}
  finally{busy=false;el('go').disabled=el('restart').disabled=el('reply').disabled=false;}
}
el('form').addEventListener('submit',e=>{e.preventDefault();play();});
el('restart').addEventListener('click',()=>play(true));
play(true);
