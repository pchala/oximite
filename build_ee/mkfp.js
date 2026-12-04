const LIB = '4733ce801e684980972806423543309c';
const NEW = '2167358dd6e24913', OLD = '63aefb78f63ac565';
const tpl = String(await eda.lib_Footprint.getDocumentSource(OLD, LIB));
const mil = v => Math.round(v * 39.3701 * 1000) / 1000;
const padPos = { '1': [10, 10], '5': [10, -10], '7': [-10, -5], '8': [-10, 5] };
const rectPath = (a, b) => [-a, -b, 'L', a, -b, 'L', a, b, 'L', -a, b, 'L', -a, -b].map(v => typeof v === 'number' ? mil(v) : v);
const out = [];
let polyIdx = 0;
for (const line of tpl.split('\n')) {
  const sep = line.indexOf('||');
  if (sep < 0) { out.push(line); continue; }
  const head = line.slice(0, sep + 2);
  let body = line.slice(sep + 2);
  const trail = body.endsWith('|') ? '|' : '';
  if (trail) body = body.slice(0, -1);
  if (head.includes('"type":"PAD"')) {
    const o = JSON.parse(body);
    if (!padPos[o.num]) continue;
    o.centerX = mil(padPos[o.num][0]); o.centerY = mil(padPos[o.num][1]);
    o.hole.width = mil(1.1); o.hole.height = mil(1.1);
    o.defaultPad.width = mil(2.4); o.defaultPad.height = mil(2.4);
    o.defaultPad.padType = o.num === '1' ? 'RECT' : 'ELLIPSE';
    out.push(head + JSON.stringify(o) + trail);
  } else if (head.includes('"type":"POLY"')) {
    const o = JSON.parse(body);
    if (polyIdx === 0) o.path = rectPath(13.9, 16.4);
    else continue;
    polyIdx++;
    out.push(head + JSON.stringify(o) + trail);
  } else if (head.includes('"type":"ATTR"') && body.includes('"key":"Footprint"')) {
    out.push(head + body.replace('XFMR-TH_IF-24-20', 'XFMR-TH_Hahn_BV_EI_305') + trail);
  } else if (head.includes('"type":"META"')) {
    out.push(head + body.replace('XFMR-TH_IF-24-20', 'XFMR-TH_Hahn_BV_EI_305') + trail);
  } else out.push(line);
}
let src = out.join('\n').split(OLD).join(NEW);
const ok = await eda.lib_Footprint.updateDocumentSource(NEW, LIB, src);
const back = String(await eda.lib_Footprint.getDocumentSource(NEW, LIB));
return { ok, srcLen: src.length, backLen: back.length, pads: (back.match(/"type":"PAD"/g) || []).length, polys: (back.match(/"type":"POLY"/g) || []).length };
