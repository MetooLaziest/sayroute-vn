// Convert only authored dialogue and routes. External assets and deployment
// settings have no place in a portable story file.
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {compileStory} from '../engine.mjs';

export function convert({title,start,nodes}) {
  const story={title,start,nodes:nodes.map(old=>{
    const node={id:old.id,scene:old.title,speaker:old.speaker_name||'旁白',text:old.content};
    if (old.conditions?.length || old.required_item_id || old.options?.some(o=>o.required_item_id || o.conditions?.length))
      throw Error(old.id+' 含前置条件，请先决定如何保留该限制');
    if(old.node_mode==='branching' && old.options?.length){
      node.options=old.options.map(opt=>({id:opt.id,intent:opt.text,examples:[opt.text],next:opt.next_node_id}));
    }else if(old.node_mode==='linear' && old.linear_next_node_id){
      node.next=old.linear_next_node_id;
    }else if(old.is_chapter_end && !old.options?.length && !old.linear_next_node_id){
      node.ending=true;
    }else throw Error(old.id+' 缺少可转换的路线或明确的结尾');
    return node;
  })};
  compileStory(story);
  return story;
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  try {
    if(!process.argv[2]) throw Error('用法：node tools/import-story.mjs export.json');
    const story=convert(JSON.parse(await readFile(process.argv[2],'utf8')));
    console.log(JSON.stringify(story,null,2));
  }catch(err){ console.error(err.message);process.exitCode=1; }
}
