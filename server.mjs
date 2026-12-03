import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {compileStory, modelMatcher, offlineMatch, publicScene, turn} from './engine.mjs';

const env = process.env;
const story = compileStory(JSON.parse(await readFile(env.STORY_FILE || new URL('./stories/night-platform.json',import.meta.url),'utf8')));
if (Boolean(env.LLM_BASE_URL) !== Boolean(env.LLM_MODEL) || (env.LLM_API_KEY && !env.LLM_MODEL))
  throw Error('请同时填写 LLM_BASE_URL 和 LLM_MODEL');
const match = env.LLM_MODEL ? modelMatcher(env.LLM_BASE_URL,env.LLM_MODEL,env.LLM_API_KEY) : offlineMatch;
const files = new Map([['/','index.html'],['/game.js','game.js'],['/style.css','style.css']]);
const mime = {html:'text/html; charset=utf-8',js:'text/javascript',css:'text/css',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp'};
const host = env.HOST || '127.0.0.1';
const port = Number(env.PORT || 4173);
http.createServer(async (req,res) => {
  function json(code, value) {
    res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    res.end(JSON.stringify(value));
  }
  try {
    const path = req.url.split('?')[0];
    if (req.method === 'GET' && path === '/api/start')
      return json(200,{title:story.title,matcher:env.LLM_MODEL?'LLM 语义':'离线示例',node:publicScene(story.nodes.get(story.start))});
    if (req.method === 'POST' && path === '/api/turn') {
      if (!req.headers['content-type']?.startsWith('application/json')) return json(415,{error:'需要 JSON'});
      if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) return json(403,{error:'来源不符'});
      const chunks = []; let bytes=0;
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > 8192) return json(413,{error:'输入过长'});
        chunks.push(chunk);
      }
      let body;
      try { body=JSON.parse(Buffer.concat(chunks).toString()); } catch { return json(400,{error:'JSON 无效'}); }
      const node=story.nodes.get(body?.current);
      if (!node || (node.options && (typeof body.reply !== 'string' || !body.reply.trim() || body.reply.length > 800)))
        return json(400,{error:'需要有效节点及 1–800 字的回答'});
      try { return json(200,await turn(story,node.id,body.reply,match)); }
      catch { return json(502,{error:'模型未能返回有效分类。请检查服务端模型配置或重试。'}); }
    }
    const file = files.get(path) || (/^\/art\/[\w-]+\.(png|jpe?g|webp)$/i.test(path) && path.slice(1));
    if (req.method !== 'GET' || !file) return json(404,{error:'未找到资源'});
    const buffer = await readFile(new URL('./public/'+file,import.meta.url));
    res.writeHead(200,{'Content-Type':mime[file.split('.').pop().toLowerCase()]});
    res.end(buffer);
  } catch (err) { json(err.code==='ENOENT'?404:500,{error:'无法处理请求'}); }
}).listen(port,host,()=>console.log('SayRoute VN · http://'+host+':'+port));
