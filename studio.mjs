// Standalone, read-only local authoring server. Changes leave the browser as an exported story file.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
const source = process.env.STORY_FILE || new URL('./stories/night-platform.json',import.meta.url);
const files = new Map([['/','studio/index.html'],['/studio.js','studio/studio.js'],['/studio.css','studio/studio.css'],['/engine.mjs','engine.mjs']]);
const types = {png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',html:'text/html; charset=utf-8',js:'text/javascript',mjs:'text/javascript',css:'text/css'};
const port = Number(process.env.STUDIO_PORT || 4174);
http.createServer(async(req,res)=>{
  const path=req.url.split('?')[0], file=files.get(path) || (/^\/art\/[\w-]+\.(png|jpe?g|webp)$/i.test(path) && 'public'+path);
  if(req.method!=='GET' || (!file && path!=='/story.json')) {res.writeHead(404).end();return;}
  try{
    const body=await readFile(file ? new URL('./'+file,import.meta.url) : source);
    res.writeHead(200,{'Content-Type':file?types[file.split('.').pop().toLowerCase()]:'application/json','Cache-Control':'no-store'}).end(body);
  }catch{res.writeHead(500).end('Cannot load studio resource');}
}).listen(port,'127.0.0.1',()=>console.log('SayRoute Studio · http://127.0.0.1:'+port));
