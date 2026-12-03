import {compileStory} from '/engine.mjs';

const $ = id => document.getElementById(id);
const modes = {next:'过场',options:'分支',ending:'结局'};
const type = node => Object.keys(modes).find(key => Object.hasOwn(node,key));
let story, tab='plot', nodeId, personId, dirty=false;

function tag(name, text, cls) {
  const element=document.createElement(name);
  if(text !== undefined) element.textContent=text;
  if(cls) element.className=cls;
  return element;
}
function button(text, click, cls) {
  const el=tag('button',text,cls); el.onclick=click;return el;
}
function changed() {
  dirty=true;$('status').textContent='有未导出的修改'; drawBoard();
}
function field(title, value, write, {choices, long=false}={}) {
  const label=tag('label',title);
  const el=tag(choices?'select':long?'textarea':'input');
  if(choices) for(const [value,text] of choices) el.add(new Option(text,value));
  el.value=value ?? '';
  el.addEventListener(choices?'change':'input',()=>{write(el.value);changed();});
  label.append(el);return label;
}
function newId(prefix, items) {
  let n=1;while(items.some(item=>item.id===prefix+n)) n++;
  return prefix+n;
}
function activate(data) {
  compileStory(data);
  story=data; story.characters ??= [];
  nodeId=story.nodes.find(n=>n.options)?.id ?? story.start;
  personId=story.characters[0]?.id;
  dirty=false;$('status').textContent='已载入剧情';render();
}
function drawGraph() {
  const graph=tag('div',undefined,'graph'), groups=[];
  const nodes=new Map(story.nodes.map(n=>[n.id,n]));
  const edges=n=>n.options?.map(o=>o.next) ?? (n.next?[n.next]:[]);
  const seen=new Set();
  // Breadth-first layers keep forks, merges and cycles selectable. Include new,
  // disconnected scenes so the author can wire them up later.
  for(const root of [story.start,...nodes.keys()]){
    if(seen.has(root))continue;
    let layer=[root];seen.add(root);
    while(layer.length){
      groups.push(layer);const next=[];
      for(const id of layer)for(const dst of edges(nodes.get(id))){
        if(nodes.has(dst)&&!seen.has(dst)){seen.add(dst);next.push(dst);}
      }
      layer=next;
    }
  }
  const height=Math.max(360,...groups.map(g=>g.length*120+60)), width=groups.length*192+12;
  graph.style.width=width+'px';graph.style.height=height+'px';
  const coords=new Map();
  groups.forEach((group,col)=>group.forEach((id,row)=>coords.set(id,{x:14+192*col,y:height/2+(row-(group.length-1)/2)*120-40})));
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
  svg.setAttribute('width',width);svg.setAttribute('height',height);graph.append(svg);
  for(const n of story.nodes){
    const p=coords.get(n.id);
    for(const dst of edges(n)){
      const q=coords.get(dst);if(!q)continue;
      const x=p.x+158,y=p.y+40,end=q.x,ey=q.y+40,path=document.createElementNS(ns,'path');
      path.setAttribute('d','M'+x+' '+y+' C'+(x+22)+' '+y+' '+(end-22)+' '+ey+' '+end+' '+ey);
      path.setAttribute('fill','none');path.setAttribute('stroke',n.id===nodeId?'#297864':'#849b8b');path.setAttribute('stroke-width','2');
      svg.append(path);
    }
    const b=button('',()=>{nodeId=n.id;render();},'node'+(nodeId===n.id?' active':'')+(n.ending?' end':''));
    b.style.left=p.x+'px';b.style.top=p.y+'px';b.dataset.node=n.id;
    b.append(tag('small',n.id),tag('span',n.scene),tag('em',(n.id===story.start?'开场 · ':'')+modes[type(n)]));
    graph.append(b);
  }
  return graph;
}
function drawBoard(){
  $('title').textContent=story.title;
  $('metrics').textContent=story.nodes.length+' 个节点　/　'+story.nodes.filter(n=>n.ending).length+' 个结局　/　'+story.characters.length+' 位角色';
  const area=$('map'),scroll=area.scrollLeft;area.replaceChildren();
  if(tab==='plot'){area.append(drawGraph());area.scrollLeft=scroll;return;}
  const list=tag('div',undefined,'people'); area.append(list);
  for(const p of story.characters)list.append(button(p.name || p.id,()=>{personId=p.id;render();},'person'+(p.id===personId?' active':'')));
  const p=story.characters.find(c=>c.id===personId);
  if(!p)return;
  const sheet=tag('article',undefined,'sheet');
  if(p.portrait && /^[\w-]+\.(png|jpe?g|webp)$/i.test(p.portrait)){
    const image=tag('img');image.src='/art/'+p.portrait;image.alt=p.name+'的立绘';sheet.append(image);
  }
  sheet.append(tag('small',p.role),tag('h3',p.name),tag('blockquote',p.voice || '尚未填写口头禅'),tag('small','出场节点'));
  const scenes=story.nodes.filter(n=>n.character===p.id);
  if(!scenes.length)sheet.append(tag('p','尚未关联场景'));
  for(const n of scenes) sheet.append(button(n.scene,()=>{tab='plot';nodeId=n.id;render();}));
  area.append(sheet);
}
const destinations=()=>story.nodes.map(n=>[n.id,n.scene+' · '+n.id]);
function plotFields(n, box){
  const dest=destinations();
  box.append(field('场景标题',n.scene,v=>n.scene=v));
  const row=tag('div',undefined,'row');
  row.append(field('出场角色',n.character || '',v=>{
    if(v)n.character=v;else {n.speaker=story.characters.find(p=>p.id===n.character)?.name||n.speaker||'旁白';delete n.character;}
    render();
  },{choices:[['','自定义说话人'],...story.characters.map(p=>[p.id,p.name])]}),
  field('节点类型',type(n),v=>{
    if((n.options?.length || n.next) && !confirm('更换节点类型将移除当前连线。继续？')){render();return;}
    delete n.next;delete n.options;delete n.ending;
    if(v==='ending')n.ending=true;
    else if(v==='next')n.next=dest.find(([id])=>id!==n.id)?.[0]||n.id;
    else n.options=[{id:'option1',intent:'',examples:[],next:dest[0][0]}];
    render();
  },{choices:Object.entries(modes)}));box.append(row);
  if(!n.character)box.append(field('说话人',n.speaker,v=>n.speaker=v));
  box.append(field('台词',n.text,v=>n.text=v,{long:true}));
  if(n.next)box.append(field('下一节点',n.next,v=>n.next=v,{choices:dest}));
  if(n.options){
    box.append(field('未匹配时的回应',n.retry,v=>{if(v)n.retry=v;else delete n.retry;}));
    for(const opt of n.options){
      const part=tag('div',undefined,'option');
      part.append(field('分支意图 · '+opt.id,opt.intent,v=>opt.intent=v),
        field('玩家说法（每行一句）',opt.examples.join('\n'),v=>opt.examples=v.split('\n').map(s=>s.trim()).filter(Boolean),{long:true}),
        field('转至场景',opt.next,v=>opt.next=v,{choices:dest}),
        button('移除此分支',()=>{n.options=n.options.filter(o=>o!==opt);changed();render();}));
      box.append(part);
    }
    box.append(button('＋ 添加分支',()=>{n.options.push({id:newId('option',n.options),intent:'',examples:[],next:story.start});changed();render();}));
  }
  box.append(button('移除节点',()=>{
    if(n.id===story.start || story.nodes.some(other=>other!==n && (other.next===n.id || other.options?.some(o=>o.next===n.id)))){
      alert('请先更改开场节点或指向此节点的连线。');return;
    }
    if(!confirm('移除这个节点？'))return;
    story.nodes=story.nodes.filter(other=>other!==n);nodeId=story.start;changed();render();
  }));
  box.append(button(n.id===story.start?'当前开场节点':'设为开场',()=>{story.start=n.id;changed();}));
}
function render(){
  const plot=tab==='plot', list=plot?story.nodes:story.characters;
  const obj=list.find(o=>o.id===(plot?nodeId:personId));
  $('plot').classList.toggle('on',plot);$('cast').classList.toggle('on',!plot);
  $('kind').textContent=plot?'剧情工作区':'角色工作区';
  $('board-title').textContent=plot?'场景路线图':'角色档案';
  $('add').textContent=plot?'＋ 新建节点':'＋ 新建角色';
  $('inspector').textContent=plot?'节点编辑':'人设编辑';
  $('identity').textContent=obj?.id||'';
  drawBoard();const box=$('fields');box.replaceChildren();
  if(!obj)return;
  if(plot){plotFields(obj,box);return;}
  for(const [key,title,long] of [['name','角色名'],['role','身份'],['personality','性格设定',true],['knowledge','知识范围',true],['voice','口头禅 / 说话方式',true],['portrait','立绘文件名（可选）']]){
    box.append(field(title,obj[key],v=>{if(v||key==='name')obj[key]=v;else delete obj[key];},{long}));
  }
  box.append(button('移除角色',()=>{
    if(story.nodes.some(n=>n.character===obj.id)){alert('请先更改引用此角色的节点。');return;}
    if(!confirm('移除这个角色？'))return;
    story.characters=story.characters.filter(p=>p!==obj);personId=story.characters[0]?.id;changed();render();
  }));
}
$('plot').onclick=()=>{if(story){tab='plot';render();}};
$('cast').onclick=()=>{if(story){tab='cast';render();}};
$('add').onclick=()=>{
  if(!story)return;
  if(tab==='plot'){nodeId=newId('scene',story.nodes);story.nodes.push({id:nodeId,scene:'新场景',speaker:'旁白',text:'在这里写下台词。',ending:true});}
  else{personId=newId('person',story.characters);story.characters.push({id:personId,name:'新角色'});}
  changed();render();
};
$('export').onclick=()=>{
  if(!story)return;
  try{
    compileStory(story);
    const url=URL.createObjectURL(new Blob([JSON.stringify(story,null,2)+'\n'],{type:'application/json'}));
    const a=tag('a');a.href=url;a.download='story.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
    dirty=false;$('status').textContent='已导出 story.json';
  }catch(err){$('status').textContent='导出失败：'+err.message;}
};
$('import').onclick=()=>$('file').click();
$('file').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  try{if(!dirty || confirm('导入会替换未导出的修改，继续？'))activate(JSON.parse(await file.text()));}
  catch(err){$('status').textContent='导入失败：'+err.message;}finally{e.target.value='';}
};
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
try{const res=await fetch('/story.json');if(!res.ok)throw Error('请检查 STORY_FILE');activate(await res.json());}
catch(err){$('status').textContent='载入失败：'+err.message;}
