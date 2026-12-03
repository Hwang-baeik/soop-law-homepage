import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, generateKeyPairSync, verify } from 'node:crypto';
import fs from 'node:fs/promises';
import ts from 'typescript';

const compile = async path => ts.transpileModule(await fs.readFile(new URL(path, import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const moduleUrl = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const botUrl = moduleUrl(await compile('../lib/naverworks-bot.ts'));
const { createBot, RULES, WELCOME, validSignature, parseCalendarCommand } = await import(botUrl);
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const instant = Date.parse('2026-11-05T02:00:00Z');
const env = {
  NAVERWORKS_BOT_ID: '123', NAVERWORKS_BOT_SECRET: 'test-bot-secret',
  NAVERWORKS_CLIENT_ID: 'test-client', NAVERWORKS_CLIENT_SECRET: 'test-client-secret',
  NAVERWORKS_SERVICE_ACCOUNT: 'test@serviceaccount',
  NAVERWORKS_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }).replaceAll('\n', '\\n'),
  UPSTASH_REDIS_REST_URL: 'https://redis.test', UPSTASH_REDIS_REST_TOKEN: 'test-redis-secret',
  NAVERWORKS_RETRY_SECRET: 'test-retry-secret',
  NAVERWORKS_CHANNEL_SYNC_SECRET: 'test-channel-sync-secret',
};
function fixture(overrides = {}) {
  const records = new Map(), pending = new Map(), delivered = [], tokens = [], expirations = new Map(), outbound = [];
  const channels = new Set(), calendarEvents = new Map(), calendarPosts = [];
  const state = { mode: 'ok', tokenFails: false, storageFails: false, calendarMode: 'ok', now: instant };
  const http = async (url, options) => {
    assert.equal(options.cache, 'no-store');
    if (url === env.UPSTASH_REDIS_REST_URL) {
      if (state.storageFails) return new Response(null, { status: 503 });
      const [command, ...args] = JSON.parse(options.body);
      let result;
      if (command === 'SADD') {
        assert.equal(args[0], 'naverworks:123:channels');
        for (const channel of args.slice(1)) channels.add(channel);
      } else if (command === 'SMEMBERS') result = [...channels];
      else if (command === 'GET') result = records.get(args[0]) ?? null;
      else if (command === 'SET') records.set(args[0], args[1]);
      else if (command === 'SCAN') result = ['0', [...records.keys()].filter(key => key.startsWith(args[2].slice(0, -1)))];
      else if (command === 'MGET') result = args.map(key => records.get(key) ?? null);
      else if (command === 'ZRANGE') result = [...pending].sort((a,b) => a[1]-b[1]).slice(args[1], args[2]+1).map(([key])=>key);
      else if (command === 'EVAL') {
        if (args[0].startsWith('-- status-interaction-v1')) {
          const [, count, stateKey, jobKey, queue, expected, next, job, time] = args;
          assert.equal(count,3); assert.equal(queue,'naverworks:123:pending');
          if (records.has(jobKey)) result=0;
          else if ((records.get(stateKey)||'') !== expected) result=-1;
          else {
            if(next){records.set(stateKey,next);expirations.set(stateKey,900);}else records.delete(stateKey);
            records.set(jobKey,job);expirations.set(jobKey,86400);pending.set(jobKey,time);result=1;
          }
          return Response.json({result});
        }
        const [script, count, key, queue, ...values] = args;
        assert.equal(count, 2); assert.equal(queue, 'naverworks:123:pending');
        if (script.startsWith("if not redis.call('GET'")) {
          result = records.has(key) ? 0 : 1;
          if (result) { records.set(key, values[0]); expirations.set(key, values[1]); pending.set(key, values[2]); }
        } else if (script.startsWith('local raw=')) {
          const raw = records.get(key), job = raw && JSON.parse(raw);
          result = job?.status === 'pending' ? raw : null;
          if (result) records.set(key, JSON.stringify({ ...job, status: 'sending' }));
          pending.delete(key);
        } else {
          assert.ok(script.startsWith("redis.call('SET'"));
          records.set(key, values[0]); expirations.set(key, values[1]);
          if (values[2] === 'pending') pending.set(key, values[3]);
          result = 1;
        }
      } else throw Error('Unexpected Redis command');
      return Response.json({ result });
    }
    if (url === 'https://auth.worksmobile.com/oauth2/v2.0/token') {
      tokens.push(options.body);
      const [header, payload, signature] = options.body.get('assertion').split('.');
      assert.equal(JSON.parse(Buffer.from(header, 'base64url')).alg, 'RS256');
      const claims = JSON.parse(Buffer.from(payload, 'base64url'));
      assert.equal(claims.iss, env.NAVERWORKS_CLIENT_ID);
      assert.equal(claims.sub, env.NAVERWORKS_SERVICE_ACCOUNT);
      assert.equal(claims.iat, state.now / 1000); assert.equal(claims.exp, state.now / 1000 + 300);
      assert.ok(verify('RSA-SHA256', Buffer.from(`${header}.${payload}`), publicKey, Buffer.from(signature, 'base64url')));
      assert.ok(['bot.message', 'calendar'].includes(options.body.get('scope')));
      assert.equal(options.body.get('grant_type'), 'urn:ietf:params:oauth:grant-type:jwt-bearer');
      return state.tokenFails ? new Response(null, { status: 403 }) : Response.json({ access_token: 'mock-access', expires_in: '3600' });
    }
    if (url.startsWith('https://www.worksapis.com/v1.0/users/calendar-owner/calendars/office-calendar/events')) {
      assert.equal(options.headers.Authorization, 'Bearer mock-access');
      if (state.calendarMode === 'forbidden') return new Response(null, {status:403});
      if (url.includes('?')) {
        const query=new URL(url).searchParams;
        assert.ok(query.get('fromDateTime').endsWith('Z'));
        assert.ok(query.get('untilDateTime').endsWith('Z'));
        return Response.json({events:[...calendarEvents.values()].map(entry=>({eventComponents:[entry]}))});
      }
      if (options.method === 'GET') {
        const entry = calendarEvents.get(url.split('/').at(-1));
        return entry ? Response.json({eventComponents:[entry]}) : new Response(null,{status:404});
      }
      const body = JSON.parse(options.body);
      assert.equal(body.sendNotification, false);
      const [entry] = body.eventComponents;
      calendarPosts.push(entry);
      if (calendarEvents.has(entry.eventId)) return new Response(null,{status:409});
      if (state.calendarMode === 'reject') return new Response(null,{status:400});
      calendarEvents.set(entry.eventId,entry);
      if (state.calendarMode === 'timeout') throw Error('Response lost after event creation');
      return Response.json({eventComponents:[entry]}, {status:201});
    }
    assert.match(url, /^https:\/\/www\.worksapis\.com\/v1\.0\/bots\/123\/channels\/room-[ab]\/messages$/);
    assert.equal(options.headers.Authorization, 'Bearer mock-access');
    const body=JSON.parse(options.body); outbound.push({url,...body});
    delivered.push(body.content.text);
    if (state.mode === 'timeout') throw Error('Simulated ambiguous timeout');
    return new Response(null, { status: state.mode === 'reject' ? 429 : state.mode === 'server-error' ? 500 : 201 });
  };
  const bot = createBot({ ...env, ...overrides }, http, () => state.now);
  return { bot, http, state, records, pending, delivered, tokens, expirations, calendarEvents, calendarPosts, outbound };
}
function event(text, extra = {}) {
  return { type: 'message', issuedTime: new Date(instant).toISOString(), source: { channelId: 'room-a', userId: 'employee' }, content: { type: 'text', text }, ...extra };
}
function request(value, extraHeaders = {}) {
  const body = typeof value === 'string' ? value : JSON.stringify(value);
  return new Request('https://sooplaw.com/api/naverworks/callback', { method: 'POST', headers: {
    'Content-Type': 'application/json', 'X-WORKS-BotId': '123',
    'X-WORKS-Signature': createHmac('sha256', env.NAVERWORKS_BOT_SECRET).update(body).digest('base64'), ...extraHeaders,
  }, body });
}
test('callback signature checks exact UTF-8 bytes', () => {
  const raw = Buffer.from('#접수완료');
  const signature = createHmac('sha256', env.NAVERWORKS_BOT_SECRET).update(raw).digest('base64');
  assert.equal(validSignature(raw, signature, env.NAVERWORKS_BOT_SECRET), true);
  assert.equal(validSignature(Buffer.from('#등기완료'), signature, env.NAVERWORKS_BOT_SECRET), false);
});
for (const [keyword, reply] of RULES) test(`responds to ${keyword} inside a sentence`, async () => {
  const f = fixture(); await f.bot.accept(request(event(`홍길동 건 ${keyword} 확인 부탁드립니다.`))); await f.bot.drain();
  assert.deepEqual(f.delivered, [reply]);
  assert.ok([...f.expirations.values()].every(ttl => ttl === 86400));
});
test('each keyword appears only once in a reply batch; all distinct keywords are handled', async () => {
  const f = fixture(); await f.bot.accept(request(event('#접수완료 #접수완료 #등기완료 (#완료서류발송) #비용확인 #안내완료 #서류작성완료 #채널ID #채널id'))); await f.bot.drain();
  assert.deepEqual(f.delivered, [
    '정보 취합 후 서류작성 해야합니다.',
    '날인 및 접수준비를 해야합니다.',
    '비용이 확인되었습니다.',
    '완료, 보정 등 대기 중입니다.',
    '등기완료서류 준비를 해야합니다.',
    '업무 정리를 해야합니다.',
    '채널 ID\nroom-a',
  ]);
});
test('returns the signed event channel once to that same room', async () => {
  const f = fixture();
  const command = event('이 방의 #채널ID 확인 부탁합니다.');
  await f.bot.accept(request(command));
  await f.bot.accept(request(command));
  await f.bot.drain();
  assert.deepEqual(f.delivered, ['채널 ID\nroom-a']);
  assert.equal(await f.bot.accept(request(event('#채널ID', { source: { userId: 'employee' } }))), false);
  assert.equal(await f.bot.accept(request(event('#채널ID설정'))), false);
});
test('each reply starts with the date immediately before its hashtag, when present', async () => {
  const f = fixture();
  await f.bot.accept(request(event('2026-11-04 #접수완료\n2026-11-06 #등기완료 #등기완료\n2026-11-07 확인 후 #완료서류발송')));
  await f.bot.drain();
  assert.deepEqual(f.delivered, [
    '2026-11-04 #접수완료 · 완료, 보정 등 대기 중입니다.',
    '2026-11-06 #등기완료 · 등기완료서류 준비를 해야합니다.',
    '업무 정리를 해야합니다.',
  ]);
});
test('the previous shipping hashtag does not trigger the renamed hashtag', async () => {
  const f = fixture();
  assert.equal(await f.bot.accept(request(event('#완료서류발송완료'))), false);
  assert.equal(f.records.size, 0);
});
test('duplicate callback cannot send twice, even through a fresh instance', async () => {
  const f = fixture(), data = event('#등기완료');
  await f.bot.accept(request(data)); await f.bot.drain();
  const restarted = createBot(env, f.http, () => instant);
  await restarted.accept(request(data)); await restarted.drain();
  assert.equal(f.delivered.length, 1);
});
test('new messages with the same keyword each receive a response', async () => {
  const f = fixture();
  await f.bot.accept(request(event('#접수완료'))); await f.bot.drain();
  await f.bot.accept(request(event('#접수완료', { issuedTime: new Date(instant+1000).toISOString() }))); await f.bot.drain();
  assert.equal(f.delivered.length, 2); assert.equal(f.tokens.length, 1);
});
test('welcome persists through restart and re-invitation, without task registration promises', async () => {
  const f = fixture();
  await f.bot.accept(request(event(undefined, { type: 'join', content: undefined }))); await f.bot.drain();
  const restarted = createBot(env, f.http, () => instant);
  await restarted.accept(request(event(undefined, { type: 'join', content: undefined, issuedTime: new Date(instant+1000).toISOString() }))); await restarted.drain();
  assert.deepEqual(f.delivered, [`${WELCOME}\n\n채널 ID\nroom-a`]); assert.ok([...f.expirations.values()].every(ttl=>ttl===0));
  assert.ok(WELCOME.includes('봇 사용법은 아래 공지사항 게시판에서 확인해주세요.'));
  assert.ok(WELCOME.includes('https://board.worksmobile.com/main/post/4070000000216164570?ogToken=24101.baf7404f91ee4f669883404ee2905415'));
  assert.ok(!WELCOME.includes('자동 등록'));
});
test('channel registry preserves prior replies and records new invitations', async () => {
  const f = fixture();
  f.records.set('naverworks:123:event:old', JSON.stringify({ channelId: 'old-room' }));
  assert.deepEqual(await f.bot.channelIds(), ['old-room']);
  f.records.delete('naverworks:123:event:old');
  await f.bot.accept(request(event(undefined, { type: 'join', content: undefined })));
  assert.deepEqual(await f.bot.channelIds(), ['old-room', 'room-a']);
  const req = new Request('https://sooplaw.com/api/naverworks/channels', {
    headers: { Authorization: 'Bearer test-channel-sync-secret' },
  });
  assert.equal(f.bot.authorizedChannelSync(req), true);
  assert.equal(f.bot.authorizedRetry(req), false);
});
for (const [name, data] of [
  ['ordinary text', event('안녕하세요')], ['image', event('#접수완료', { content: { type: 'image' } })],
  ['1:1 conversation', event('#접수완료', { source: { userId: 'employee' } })],
  ['bot sender', event('#접수완료', { source: { channelId: 'room-a', userId: '123' } })],
  ['another member joining', event(undefined, { type: 'joined' })], ['leave', event(undefined, { type: 'leave' })],
]) test(`ignores ${name}`, async () => {
  const f = fixture(); assert.equal(await f.bot.accept(request(data)), false); assert.equal(f.records.size, 0);
});
for (const [name, data, headers, code] of [
  ['bad signature', event('#접수완료'), { 'X-WORKS-Signature': 'invalid' }, 'invalid_signature'],
  ['wrong bot', event('#접수완료'), { 'X-WORKS-BotId': '999' }, 'invalid_bot'],
  ['old event', event('#접수완료', { issuedTime: new Date(instant-601000).toISOString() }), {}, 'expired_event'],
  ['invalid date', event('#접수완료', { issuedTime: 'invalid' }), {}, 'expired_event'],
  ['malformed JSON', '{', {}, 'invalid_json'], ['null event', 'null', {}, 'invalid_event'],
  ['oversize body', 'a'.repeat(65537), {}, 'body_too_large'],
]) test(`rejects ${name} before recording or sending`, async () => {
  const f = fixture(); await assert.rejects(f.bot.accept(request(data, headers)), e=>e.code===code);
  assert.equal(f.records.size, 0); assert.equal(f.tokens.length, 0);
});
test('missing configuration and unavailable storage cannot acknowledge jobs as stored', async () => {
  const f = fixture({ NAVERWORKS_CLIENT_SECRET: undefined });
  await assert.rejects(f.bot.accept(request(event('#접수완료'))), e=>e.status===503);
  const g = fixture(); g.state.storageFails = true;
  await assert.rejects(g.bot.accept(request(event('#접수완료'))), e=>e.code==='storage_unavailable');
});
test('Vercel Marketplace KV environment names reuse the connected Redis store', async () => {
  const f = fixture({ UPSTASH_REDIS_REST_URL: undefined, UPSTASH_REDIS_REST_TOKEN: undefined,
    KV_REST_API_URL: env.UPSTASH_REDIS_REST_URL, KV_REST_API_TOKEN: env.UPSTASH_REDIS_REST_TOKEN });
  await f.bot.accept(request(event('#등기완료'))); await f.bot.drain();
  assert.deepEqual(f.delivered, ['등기완료서류 준비를 해야합니다.']);
});
test('an authentication failure leaves durable jobs available after recovery', async () => {
  const f = fixture(); await f.bot.accept(request(event('#등기완료'))); f.state.tokenFails = true;
  await assert.rejects(f.bot.drain()); assert.equal(f.pending.size, 1);
  f.state.tokenFails = false; await f.bot.drain(); assert.equal(f.delivered.length, 1);
});
test('known API rejection is retryable but an ambiguous timeout is not blindly resent', async () => {
  const f = fixture(); await f.bot.accept(request(event('#등기완료'))); f.state.mode = 'reject'; await f.bot.drain();
  assert.equal(f.pending.size, 1); f.state.mode = 'ok'; await f.bot.drain();
  assert.equal(JSON.parse([...f.records.values()][0]).status, 'sent');
  const g = fixture(); await g.bot.accept(request(event('#등기완료'))); g.state.mode = 'timeout'; await g.bot.drain();
  g.state.mode = 'ok'; await g.bot.drain(); assert.equal(g.delivered.length, 1);
  assert.equal(JSON.parse([...g.records.values()][0]).status, 'uncertain');
});
test('concurrent handlers claim a single delivery and store no original text', async () => {
  const f = fixture(); await f.bot.accept(request(event('비공개 고객정보 #등기완료')));
  const other = createBot(env, f.http, () => instant);
  await Promise.all([f.bot.drain(), other.drain()]); assert.equal(f.delivered.length, 1);
  assert.ok(![...f.records.values()].join('').includes('비공개 고객정보'));
});
test('server-side send errors also require verification before another attempt', async () => {
  const f = fixture(); await f.bot.accept(request(event('#등기완료'))); f.state.mode = 'server-error';
  await f.bot.drain(); f.state.mode = 'ok'; await f.bot.drain();
  assert.equal(f.delivered.length, 1); assert.equal(JSON.parse([...f.records.values()][0]).status, 'uncertain');
});
test('operator recovery requires the configured secret', () => {
  const f = fixture();
  assert.equal(f.bot.authorizedRetry(new Request('https://sooplaw.com')), false);
  assert.equal(f.bot.authorizedRetry(new Request('https://sooplaw.com', { headers: { Authorization: 'Bearer test-retry-secret' } })), true);
  assert.equal(fixture({ NAVERWORKS_RETRY_SECRET: undefined }).bot.authorizedRetry(new Request('https://sooplaw.com')), false);
});
const calendarConfig = { NAVERWORKS_CALENDAR_USER_ID: 'calendar-owner', NAVERWORKS_CALENDAR_ID: 'office-calendar' };
test('calendar command preserves the entire title and registers Korean local time once', async () => {
  const f = fixture(calendarConfig), data = event('#일정\n2026-12-04 13시 : 애드럼 날인');
  await f.bot.accept(request(data)); await f.bot.accept(request(data));
  await Promise.all([f.bot.drain(), createBot({...env,...calendarConfig},f.http,()=>instant).drain()]);
  assert.equal(f.calendarPosts.length,1);
  assert.equal(f.calendarPosts[0].summary,'2026-12-04 13시 : 애드럼 날인');
  assert.deepEqual(f.calendarPosts[0].start,{dateTime:'2026-12-04T13:00:00',timeZone:'Asia/Seoul'});
  assert.equal(f.calendarPosts[0].end,undefined);
  assert.deepEqual(f.delivered,['2026-12-04 13시 : 애드럼 날인\n[사무소 일정] 캘린더에 등록했습니다.']);
});

for (const [date,nextDate] of [['2026-12-04','2026-12-05'],['2026-12-31','2027-01-01'],['2028-02-29','2028-03-01']]) test(`date without time creates one all-day event: ${date}`,async()=>{
  const f=fixture(calendarConfig), title=`${date} : 애드럼 날인`, data=event(`#일정\n${title}`);
  f.state.calendarMode='timeout';
  await f.bot.accept(request(data)); await f.bot.accept(request(data)); await f.bot.drain();
  assert.equal(f.calendarPosts.length,1);
  assert.equal(f.calendarPosts[0].summary,title);
  assert.deepEqual(f.calendarPosts[0].start,{date});
  assert.deepEqual(f.calendarPosts[0].end,{date:nextDate});
  assert.deepEqual(f.delivered,[`${title}\n[사무소 일정] 캘린더에 등록했습니다.`]);
});

test('explicit midnight is still a timed event',()=>{
  const entry=parseCalendarCommand('#일정\n2026-12-04 00:00 : 자정 업무');
  assert.deepEqual(entry.start,{dateTime:'2026-12-04T00:00:00',timeZone:'Asia/Seoul'});
  assert.equal(entry.end,undefined);
});

for (const time of ['13시 30분', '13:30']) test(`calendar accepts minutes: ${time}`, () => {
  const title = `2026-12-04 ${time} : 애드럼 날인`;
  const entry = parseCalendarCommand(`#일정\r\n${title}`);
  assert.equal(entry.summary,title);
  assert.equal(entry.start.dateTime,'2026-12-04T13:30:00');
});

for(const line of ['2026-02-30 : 업무','2026-12-04 : ','2026-02-30 13시 : 업무','2026-12-04 24시 : 업무','2026-12-04 13:60 : 업무','2026-12-04 13시 : ','2026-12-04 13시 : 업무\n다른 일정','2026-12-04 13시 : '+ '가'.repeat(200)]) {
  test(`invalid calendar input does not create an event: ${line.slice(0,30)}`,async()=>{
    const f=fixture(calendarConfig);
    await f.bot.accept(request(event('#일정\n'+line))); await f.bot.drain();
    assert.equal(f.calendarPosts.length,0);
    assert.ok(f.delivered[0].includes('아래 형식'));
  });
}

test('calendar title containing a workflow hashtag does not trigger a separate workflow reply',async()=>{
  const f=fixture(calendarConfig);
  await f.bot.accept(request(event('#일정\n2026-12-04 13시 : #등기완료 확인'))); await f.bot.drain();
  assert.equal(f.calendarPosts.length,1); assert.equal(f.delivered.length,1);
});

test('calendar creation survives a lost response and a rejected confirmation message without duplication',async()=>{
  const f=fixture(calendarConfig);
  f.state.calendarMode='timeout'; f.state.mode='reject';
  await f.bot.accept(request(event('#일정\n2026-12-04 13시 : 애드럼 날인'))); await f.bot.drain();
  assert.equal(f.calendarPosts.length,1); assert.equal(f.pending.size,1);
  assert.ok(f.delivered[0].includes('등록했습니다.'));
  f.state.mode='ok';
  await createBot({...env,...calendarConfig},f.http,()=>instant).drain();
  assert.equal(f.calendarPosts.length,1); assert.equal(f.pending.size,0);
  assert.ok(f.delivered[1].includes('등록했습니다.'));
});

test('an already-created deterministic event is reconciled after interrupted local processing',async()=>{
  const f=fixture(calendarConfig);
  await f.bot.accept(request(event('#일정\n2026-12-04 13시 : 애드럼 날인')));
  const job=JSON.parse([...f.records.values()][0]);
  f.calendarEvents.set(job.calendar.eventId,job.calendar);
  await f.bot.drain();
  assert.equal(f.calendarPosts.length,0); assert.ok(f.delivered[0].includes('등록했습니다.'));
});

for(const mode of ['forbidden','reject','unconfigured']) test(`calendar failure never reports success: ${mode}`,async()=>{
  const f=fixture(mode==='unconfigured'?{}:calendarConfig); f.state.calendarMode=mode;
  await f.bot.accept(request(event('#일정\n2026-12-04 13시 : 애드럼 날인'))); await f.bot.drain();
  assert.equal(f.calendarEvents.size,0);
  assert.ok(f.delivered[0].includes('등록을 확인하지 못했습니다.'));
  assert.ok(!f.delivered[0].includes('등록했습니다.'));
});

const statusEvent=(index,extra={})=>event(undefined,{type:'postback',content:undefined,data:`soop:status:v1:${index}`,...extra});
const choiceEvent=(data,extra={})=>event(undefined,{type:'postback',content:undefined,data,...extra});
const selection=f=>JSON.parse([...f.records].find(([key])=>key.includes(':selection:'))[1]);

for(const [index,[keyword,reply]] of RULES.entries()) test(`status menu asks for a date before responding to ${keyword}`,async()=>{
  const f=fixture(); await f.bot.accept(request(statusEvent(index))); await f.bot.drain();
  assert.equal(f.delivered.length,1); assert.ok(f.delivered[0].includes(`${keyword} 날짜를 선택`));
  const actions=f.outbound[0].content.quickReply.items.map(item=>item.action);
  assert.deepEqual(actions.map(action=>action.label),['오늘','어제','직접 입력','취소']);
  assert.ok(actions.every(action=>action.type==='postback' && action.text && !action.displayText));
  await f.bot.accept(request(event('2026-12-03',{issuedTime:new Date(instant+1000).toISOString()}))); await f.bot.drain();
  assert.equal(f.delivered.at(-1),`2026-12-03 ${keyword} · ${reply}`);
  assert.equal(selection(f).active,false); assert.equal(f.calendarPosts.length,0);
});

test('today and yesterday date buttons use the Korean date and remain idempotent',async()=>{
  for(const [action,date] of [['today','2026-11-05'],['yesterday','2026-11-04']]){
    const f=fixture(); const open=statusEvent(0);
    await f.bot.accept(request(open)); await f.bot.drain();
    const data=f.outbound[0].content.quickReply.items.find(item=>item.action.data.endsWith(':'+action)).action.data;
    const choice=choiceEvent(data,{issuedTime:new Date(instant+1000).toISOString()});
    await f.bot.accept(request(choice)); await f.bot.drain();
    const restarted=createBot(env,f.http,()=>instant);
    await restarted.accept(request(choice)); await restarted.accept(request(open)); await restarted.drain();
    assert.deepEqual(f.delivered.at(-1),`${date} #안내완료 · 정보 취합 후 서류작성 해야합니다.`);
    assert.equal(f.delivered.length,2); assert.equal(selection(f).active,false);
  }
});

test('staff members and rooms have independent date selections, and another member cannot use a date button',async()=>{
  const f=fixture();
  await f.bot.accept(request(statusEvent(0))); await f.bot.drain();
  const foreignButton=f.outbound[0].content.quickReply.items[0].action.data;
  const otherUser={channelId:'room-a',userId:'other-employee'};
  await f.bot.accept(request(choiceEvent(foreignButton,{source:otherUser}))); await f.bot.drain();
  assert.ok(f.delivered.at(-1).includes('다른 분'));
  await f.bot.accept(request(statusEvent(4,{source:otherUser})));
  await f.bot.accept(request(statusEvent(3,{source:{channelId:'room-b',userId:'employee'}})));
  await f.bot.drain();
  const issuedTime=new Date(instant+2000).toISOString();
  await f.bot.accept(request(event('2026-12-03',{issuedTime})));
  await f.bot.accept(request(event('2026-12-04',{source:otherUser,issuedTime})));
  await f.bot.accept(request(event('2026-12-05',{source:{channelId:'room-b',userId:'employee'},issuedTime})));
  await f.bot.drain();
  assert.deepEqual(f.delivered.slice(-3),['2026-12-03 #안내완료 · 정보 취합 후 서류작성 해야합니다.','2026-12-04 #등기완료 · 등기완료서류 준비를 해야합니다.','2026-12-05 #접수완료 · 완료, 보정 등 대기 중입니다.']);
  assert.ok(f.outbound.at(-1).url.includes('/room-b/'));
});

test('invalid dates can be corrected; unrelated messages and ordinary workflow commands still work',async()=>{
  const f=fixture(); await f.bot.accept(request(statusEvent(1))); await f.bot.drain();
  assert.equal(await f.bot.accept(request(event('대화 중 일반 메시지'))),false);
  await f.bot.accept(request(event('2026-02-30'))); await f.bot.drain();
  assert.ok(f.delivered.at(-1).includes('올바른 날짜')); assert.equal(selection(f).active,true);
  await f.bot.accept(request(event('2026-12-01 #비용확인'))); await f.bot.drain();
  assert.equal(f.delivered.at(-1),'2026-12-01 #비용확인 · 비용이 확인되었습니다.');
  await f.bot.accept(request(event('2026-12-03'))); await f.bot.drain();
  assert.equal(f.delivered.at(-1),'2026-12-03 #서류작성완료 · 날인 및 접수준비를 해야합니다.');
});

test('cancelled, expired and replaced date buttons cannot complete a different selection',async()=>{
  const f=fixture(); await f.bot.accept(request(statusEvent(0))); await f.bot.drain();
  const oldButton=f.outbound[0].content.quickReply.items[0].action.data;
  await f.bot.accept(request(statusEvent(4,{issuedTime:new Date(instant+1000).toISOString()}))); await f.bot.drain();
  await f.bot.accept(request(choiceEvent(oldButton,{issuedTime:new Date(instant+2000).toISOString()}))); await f.bot.drain();
  assert.ok(f.delivered.at(-1).includes('만료')); assert.equal(selection(f).index,4); assert.equal(selection(f).active,true);
  await f.bot.accept(request(event('취소',{issuedTime:new Date(instant+3000).toISOString()}))); await f.bot.drain();
  assert.equal(selection(f).active,false);
  const count=f.delivered.length; assert.equal(await f.bot.accept(request(event('2026-12-03'))),false); assert.equal(f.delivered.length,count);
  const g=fixture(); await g.bot.accept(request(statusEvent(0))); await g.bot.drain();
  const expired=g.outbound[0].content.quickReply.items[0].action.data;
  g.state.now=instant+16*60000;
  const restarted=createBot(env,g.http,()=>g.state.now);
  await restarted.accept(request(choiceEvent(expired,{issuedTime:new Date(instant+16*60000).toISOString()}))); await restarted.drain();
  assert.ok(g.delivered.at(-1).includes('만료'));
});

test('concurrent menu callbacks use atomic state changes and stale selections cannot overwrite newer ones',async()=>{
  const f=fixture(), other=createBot(env,f.http,()=>instant);
  await Promise.all([f.bot.accept(request(statusEvent(0))),other.accept(request(statusEvent(4,{issuedTime:new Date(instant+1000).toISOString()})))]);
  assert.equal(selection(f).index,4);
  assert.equal(await f.bot.accept(request(statusEvent(2))),false);
  assert.equal(selection(f).index,4);
});

test('the direct date entry button prompts without finishing; malformed and unsigned actions do not change state',async()=>{
  const f=fixture();
  assert.equal(await f.bot.accept(request(choiceEvent('soop:status:v1:99'))),false);
  await assert.rejects(f.bot.accept(request(statusEvent(0),{'X-WORKS-Signature':'invalid'})));
  assert.equal(f.records.size,0);
  await f.bot.accept(request(statusEvent(0))); await f.bot.drain();
  const input=f.outbound[0].content.quickReply.items[2].action.data;
  await f.bot.accept(request(choiceEvent(input))); await f.bot.drain();
  assert.ok(f.delivered.at(-1).includes('YYYY-MM-DD')); assert.equal(selection(f).active,true);
});

test('calendar digest reads the configured calendar and sends only once per Seoul date across instances',async()=>{
  const settings={...calendarConfig,NAVERWORKS_DIGEST_CHANNEL_ID:'room-a',CRON_SECRET:'cron-secret'};
  const f=fixture(settings);
  f.calendarEvents.set('office-1',{eventId:'office-1',summary:'사무소 업무',start:{date:'2026-12-03'}});
  const events=await f.bot.readCalendar('2026-12-02T15:00:00Z','2026-12-10T15:00:00Z');
  assert.equal(events[0].summary,'사무소 업무');
  assert.equal(f.bot.authorizedDigest(new Request('https://sooplaw.com')),false);
  assert.equal(f.bot.authorizedDigest(new Request('https://sooplaw.com',{headers:{Authorization:'Bearer cron-secret'}})),true);
  assert.equal(await f.bot.sendDigest('2026-12-03',['사무소 일정 요약']),true);
  const restarted=createBot({...env,...settings},f.http,()=>instant);
  assert.equal(await restarted.sendDigest('2026-12-03',['변경된 일정 요약']),true);
  assert.deepEqual(f.delivered,['사무소 일정 요약']);
  assert.equal(await restarted.sendDigest('2026-12-04',['다음 날 일정']),true);
  assert.deepEqual(f.delivered,['사무소 일정 요약','다음 날 일정']);
});

test('calendar query failures do not turn into an empty successful report',async()=>{
  const f=fixture(calendarConfig); f.state.calendarMode='forbidden';
  await assert.rejects(f.bot.readCalendar('2026-12-02T15:00:00Z','2026-12-10T15:00:00Z'));
  assert.equal(f.delivered.length,0);
});

test('digest rejection can be retried but an uncertain send never claims success or sends twice',async()=>{
  const f=fixture({...calendarConfig,NAVERWORKS_DIGEST_CHANNEL_ID:'room-a'});
  f.state.mode='reject'; assert.equal(await f.bot.sendDigest('2026-12-03',['요약']),false);
  f.state.mode='ok'; assert.equal(await f.bot.sendDigest('2026-12-03',['요약']),true);
  f.state.mode='timeout'; assert.equal(await f.bot.sendDigest('2026-12-04',['내일']),false);
  f.state.mode='ok'; assert.equal(await f.bot.sendDigest('2026-12-04',['내일']),false);
  assert.deepEqual(f.delivered,['요약','요약','내일']);
});

test('callback route acknowledges only after persistence, then schedules background delivery', async () => {
  const old = { ...process.env }, realFetch = globalThis.fetch, callbacks = [];
  const f = fixture(); Object.assign(process.env, env); globalThis.fetch = f.http;
  globalThis.__naverworksAfter = callback => callbacks.push(callback);
  try {
    const code = (await compile('../app/api/naverworks/callback/route.ts'))
      .replace('import { after } from "next/server";', 'const after = globalThis.__naverworksAfter;')
      .replace('"../../../../lib/naverworks-bot"', JSON.stringify(botUrl))
      // Route uses the production clock; inject our signed fixture's time for this isolated module.
      .replace('const bot = createBot();', `const bot = createBot(process.env, fetch, () => ${instant});`);
    const route = await import(moduleUrl(code));
    assert.equal((await route.POST(request(event('#접수완료')))).status, 200);
    assert.equal(f.records.size, 1); assert.equal(f.delivered.length, 0);
    assert.equal(callbacks.length, 1); await callbacks.shift()(); assert.equal(f.delivered.length, 1);
    assert.equal((await route.POST(request(event('#접수완료'), { 'X-WORKS-Signature': 'bad' }))).status, 401);
    assert.equal(callbacks.length, 0);
  } finally {
    globalThis.fetch = realFetch; delete globalThis.__naverworksAfter;
    for (const key of Object.keys(env)) { if (old[key] === undefined) delete process.env[key]; else process.env[key] = old[key]; }
  }
});
