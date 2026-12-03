import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import ts from 'typescript';
const compile=async path=>ts.transpileModule(await fs.readFile(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const moduleUrl=source=>`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const digestUrl=moduleUrl(await compile('../lib/naverworks-digest.ts'));
const {digestWindow,formatCalendarDigest}=await import(digestUrl);
const window=digestWindow(Date.parse('2026-12-03T00:00:00Z'));
const event=(id,title,start,end)=>({eventId:id,summary:title,start,end});
test('Seoul window includes today and the next seven full dates across UTC midnight',()=>{
  assert.deepEqual(window,{today:'2026-12-03',lastDate:'2026-12-10',from:'2026-12-02T15:00:00.000Z',until:'2026-12-10T15:00:00.000Z'});
  assert.equal(digestWindow(Date.parse('2026-12-31T15:00:00Z')).today,'2027-01-01');
});
test('report separates today and upcoming, sorts times, and respects exclusive all-day end dates',()=>{
  const entries=[
    event('later','오후 업무',{dateTime:'2026-12-03T13:00:00',timeZone:'Asia/Seoul'}),
    event('all','종일 업무',{date:'2026-12-03'},{date:'2026-12-04'}),
    event('morning','오전 업무',{dateTime:'2026-12-03T01:00:00',timeZone:'UTC'}),
    event('last','마지막 날',{date:'2026-12-10'},{date:'2026-12-11'}),
    event('outside','범위 밖',{date:'2026-12-11'},{date:'2026-12-12'}),
    event('past','과거',{date:'2026-12-02'},{date:'2026-12-03'}),
  ];
  const text=formatCalendarDigest([...entries,entries[0]],window).join('\n');
  assert.ok(text.includes('■ 오늘\n2026-12-03\n• 종일 | 종일 업무\n• 10:00 | 오전 업무\n• 13:00 | 오후 업무'));
  assert.ok(text.includes('■ 향후 1주일 (2026-12-04 ~ 2026-12-10)'));
  assert.ok(text.includes('2026-12-10\n• 종일 | 마지막 날'));
  assert.equal(text.match(/오후 업무/g).length,1);
  assert.ok(!text.includes('범위 밖')&&!text.includes('과거'));
});
test('overlapping multi-day events appear on each applicable day and no extra day',()=>{
  const text=formatCalendarDigest([event('multi','계속 업무',{date:'2026-12-02'},{date:'2026-12-05'})],window).join('\n');
  assert.equal(text.match(/계속 업무/g).length,2);
  assert.ok(text.includes('2026-12-04\n• 종일 | 계속 업무'));
  assert.ok(!text.includes('2026-12-05\n'));
});
test('empty calendar explicitly reports no appointments in both sections',()=>{
  assert.equal(formatCalendarDigest([],window).join('\n').match(/등록된 일정이 없습니다./g).length,2);
});
test('long reports split without losing events or exceeding the message limit',()=>{
  const entries=Array.from({length:40},(_,i)=>event(String(i),`일정-${String(i).padStart(2,'0')} ${'가'.repeat(190)}`,{date:'2026-12-03'},{date:'2026-12-04'}));
  const messages=formatCalendarDigest(entries,window);
  assert.ok(messages.length>1 && messages.every(text=>text.length<=1800));
  for(let i=0;i<40;i++)assert.equal(messages.join('\n').split(`일정-${String(i).padStart(2,'0')} `).length,2);
});
test('digest endpoint rejects callers without its configured secret before querying or sending',async()=>{
  const stub=moduleUrl('export const createBot=()=>({authorizedDigest:()=>false,readCalendar:()=>{throw Error("must not query");}});');
  const code=(await compile('../app/api/naverworks/digest/route.ts')).replace('"../../../../lib/naverworks-bot"',JSON.stringify(stub)).replace('"../../../../lib/naverworks-digest"',JSON.stringify(digestUrl));
  const route=await import(moduleUrl(code));
  assert.equal((await route.GET(new Request('https://sooplaw.com/api/naverworks/digest'))).status,401);
});
test('preview queries and formats events without publishing; normal invocation reports delivery outcome',async()=>{
  globalThis.__digestSends=0;
  const stub=moduleUrl('export const createBot=()=>({authorizedDigest:()=>true,readCalendar:async()=>[],sendDigest:async()=>{globalThis.__digestSends++;return false;}});');
  const code=(await compile('../app/api/naverworks/digest/route.ts')).replace('"../../../../lib/naverworks-bot"',JSON.stringify(stub)).replace('"../../../../lib/naverworks-digest"',JSON.stringify(digestUrl));
  const route=await import(moduleUrl(code));
  const preview=await route.GET(new Request('https://sooplaw.com/api/naverworks/digest?preview=1'));
  assert.equal(preview.status,200); assert.equal(globalThis.__digestSends,0);
  assert.ok((await preview.json()).messages[0].includes('사무소 일정'));
  assert.equal((await route.GET(new Request('https://sooplaw.com/api/naverworks/digest'))).status,503);
  assert.equal(globalThis.__digestSends,1); delete globalThis.__digestSends;
});
