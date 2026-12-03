import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compileStory,modelMatcher,offlineMatch,turn} from '../engine.mjs';
import {convert} from '../tools/import-story.mjs';
const sample=JSON.parse(readFileSync(new URL('../stories/night-platform.json',import.meta.url)));
const story=compileStory(sample), branch=story.nodes.get('offer');

test('both endings are reached through authored routes', async()=>{
  assert.equal((await turn(story,'arrival','',offlineMatch)).node.id,'offer');
  const heard=await turn(story,'offer','先放给我听吧！',offlineMatch);
  assert.equal(heard.node.id,'play');
  assert.equal((await turn(story,'play','',offlineMatch)).node.id,'dawn');
  assert.equal((await turn(story,'offer','我想上车',offlineMatch)).node.id,'depart');
});
test('unmatched, ambiguous and out-of-scene decisions stay on the current node',async()=>{
  for(const id of [null,'dawn','invalid']){
    assert.equal((await turn(story,'offer','试一试',async()=>id)).node.id,'offer');
  }
  assert.equal(offlineMatch(branch,'我不想上车'),null);
  const copy=structuredClone(branch);copy.options[0].examples.push('我想上车');
  assert.equal(offlineMatch(copy,'我想上车'),null);
});
test('LLM adapter sends line and candidates and validates the response',async()=>{
  let content='{"id":"listen"}';
  const match=modelMatcher('https://example.invalid/v1','test-model','demo',async(url,opts)=>{
    assert.equal(url.pathname,'/v1/chat/completions');
    const req=JSON.parse(opts.body);
    assert.equal(req.model,'test-model');
    assert.equal(JSON.parse(req.messages[1].content).reply,'能不能让我再听听她？');
    return Response.json({choices:[{message:{content}}]});
  });
  const line='能不能让我再听听她？';
  assert.equal((await turn(story,'offer',line,match)).node.id,'play');
  content='{"id":null}';assert.equal(await match(branch,line),null);
  for(content of ['hello','{}','{"id":1}'])await assert.rejects(match(branch,line));
});
test('invalid graphs are rejected on load',()=>{
  for(const change of [s=>s.nodes.push(s.nodes[0]), s=>s.nodes[0].next='missing',
    s=>s.nodes[1].options[1].id=s.nodes[1].options[0].id, s=>s.nodes[0].ending=true]){
    const s=structuredClone(sample);change(s);assert.throws(()=>compileStory(s));
  }
});
test('import keeps authored destinations and rejects gated options',()=>{
  const old={title:'样例',start:'a',nodes:[
    {id:'a',title:'月台',speaker_name:'小雨',content:'留下吗？',node_mode:'branching',options:[{id:'yes',text:'好',next_node_id:'b'}]},
    {id:'b',title:'尾声',content:'留下。',is_chapter_end:true}]};
  const result=convert(old);
  assert.equal(result.nodes[0].options[0].next,'b');assert.equal(result.nodes[1].ending,true);
  old.nodes[0].options[0].required_item_id='ticket';assert.throws(()=>convert(old));
});

test('character reference drives speaker, optional portrait and model context',async()=>{
  const sampleWithArt=structuredClone(sample);
  sampleWithArt.characters[0].portrait='station.webp';
  const node=compileStory(sampleWithArt).nodes.get('offer');
  assert.equal(node.speaker,'时雨');assert.equal(node.portrait,'station.webp');
  const match=modelMatcher('https://example.invalid/v1','test','',async(url,opts)=>{
    const msg=JSON.parse(JSON.parse(opts.body).messages[1].content);
    assert.equal(msg.character.knowledge,sampleWithArt.characters[0].knowledge);
    return Response.json({choices:[{message:{content:'{"id":"listen"}'}}]});
  });
  assert.equal(await match(node,'留下来'),'listen');
  sampleWithArt.characters=[];assert.throws(()=>compileStory(sampleWithArt),/未知角色/);
});
