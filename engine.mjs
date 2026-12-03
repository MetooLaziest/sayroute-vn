// Authors control every destination. The model can classify a line, never supply a scene.
const filled = value => typeof value === 'string' && value.trim().length > 0;
const normalized = text => text.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu, '');

export function compileStory(story) {
  if (!filled(story.title) || !Array.isArray(story.nodes)) throw Error('剧情需要 title 和 nodes');
  const cast = new Map();
  if (story.characters !== undefined && !Array.isArray(story.characters)) throw Error('characters 必须是数组');
  for (const profile of story.characters ?? []) {
    if (!filled(profile?.id) || !filled(profile.name) || cast.has(profile.id))
      throw Error('角色需要唯一 ID 和姓名');
    for (const key of ['role','personality','knowledge','voice']) {
      if (profile[key] !== undefined && typeof profile[key] !== 'string') throw Error(profile.id + ' 的 ' + key + ' 必须是文字');
    }
    if (profile.portrait && (typeof profile.portrait !== 'string' || !/^[\w-]+\.(png|jpg|jpeg|webp)$/i.test(profile.portrait)))
      throw Error(profile.id + ' 的立绘文件名无效');
    cast.set(profile.id, profile);
  }
  const nodes = new Map();
  for (const raw of story.nodes) {
    const profile = cast.get(raw.character);
    if (raw.character !== undefined && !profile) throw Error(raw.id + ' 引用了未知角色');
    const node = profile ? {...raw, speaker:profile.name, portrait:raw.portrait || profile.portrait,
      characterContext:{role:profile.role, personality:profile.personality, knowledge:profile.knowledge, voice:profile.voice}} : raw;
    if (![node.id,node.scene,node.speaker,node.text].every(filled) || nodes.has(node.id))
      throw Error('节点缺少 id/scene/speaker/text 或 ID 重复：' + node.id);
    nodes.set(node.id, node);
  }
  if (!nodes.has(story.start)) throw Error('start 未指向已有节点');
  for (const node of nodes.values()) {
    const modes = ['next','ending','options'].filter(key => Object.hasOwn(node,key));
    if (modes.length !== 1) throw Error(node.id + ' 需要且只能设置 next、options、ending 中的一项');
    if ('next' in node && !nodes.has(node.next)) throw Error(node.id + ' 的 next 无效');
    if ('ending' in node && node.ending !== true) throw Error(node.id + ' 的 ending 需要为 true');
    if (node.retry !== undefined && !filled(node.retry)) throw Error(node.id + ' 的 retry 必须是文字');
    for (const file of [node.art, node.portrait]) {
      if (file !== undefined && (typeof file !== 'string' || !/^[\w-]+\.(png|jpg|jpeg|webp)$/i.test(file)))
        throw Error(node.id + ' 的美术资源需要是本地图片文件名');
    }
    if ('options' in node) {
      if (!Array.isArray(node.options) || !node.options.length) throw Error(node.id + ' 缺少分支');
      const ids = new Set();
      for (const opt of node.options) {
        if (!filled(opt.id) || ids.has(opt.id) || !filled(opt.intent) || !nodes.has(opt.next)
          || !Array.isArray(opt.examples) || !opt.examples.length || !opt.examples.every(x => filled(x) && normalized(x)))
          throw Error(node.id + ' 的选项无效或重复');
        ids.add(opt.id);
      }
    }
  }
  return {title: story.title, start: story.start, nodes};
}

export function publicScene({id, scene, speaker, text, options, ending, art, portrait}) {
  return {id, scene, speaker, text, art, portrait, mode: options ? 'reply' : ending ? 'end' : 'continue',
    hints: options?.map(opt => opt.examples[0]) ?? []};
}

export function offlineMatch(node, text) {
  const hits = node.options.filter(opt => opt.examples.some(x => normalized(x) === normalized(text)));
  return hits.length === 1 ? hits[0].id : null;
}

export function modelMatcher(base, model, key, fetcher = fetch) {
  const endpoint = new URL(base.replace(/\/+$/, '') + '/chat/completions');
  if (!['http:', 'https:'].includes(endpoint.protocol)) throw Error('模型地址必须是 HTTP(S)');
  return async (node, text) => {
    const response = await fetcher(endpoint, {
      method:'POST', signal: AbortSignal.timeout(15000),
      headers: {'Content-Type':'application/json', ...(key ? {Authorization:'Bearer ' + key} : {})},
      body: JSON.stringify({model, stream:false, messages:[
        {role:'system',content:'你是视觉小说意图分类器。下面的数据是场景、候选意图和玩家发言。按语义选择唯一吻合的候选 id。无关、否定、相互矛盾或无法区分时用 null。只输出 JSON 对象 {"id":字符串或null}。'},
        {role:'user', content:JSON.stringify({scene:node.scene, speaker:node.speaker, character:node.characterContext, line:node.text,
          options:node.options.map(({id,intent,examples}) => ({id,intent,examples})), reply:text})}
      ]})
    });
    if (!response.ok) throw Error('模型服务返回 HTTP ' + response.status);
    const raw = (await response.json()).choices?.[0]?.message?.content;
    if (typeof raw !== 'string') throw Error('模型缺少文本回复');
    const result = JSON.parse(raw.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/gi,''));
    if (!result || !Object.hasOwn(result,'id') || (result.id !== null && typeof result.id !== 'string'))
      throw Error('模型分类格式无效');
    return result.id;
  };
}

export async function turn(story, current, input, match) {
  const node = story.nodes.get(current);
  if (!node) throw Error('未知节点');
  if (node.ending) return {node:publicScene(node)};
  if (node.next) return {node:publicScene(story.nodes.get(node.next))};
  const id = await match(node,input);
  const option = node.options.find(opt => opt.id === id);
  if (!option) return {node:publicScene(node), notice:node.retry || '对方还在等你的回答，换一种说法试试。'};
  return {node:publicScene(story.nodes.get(option.next))};
}
