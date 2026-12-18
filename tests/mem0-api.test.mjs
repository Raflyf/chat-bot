/**
 * TEST OTOMATIS — klien Mem0 VPS (direct + fallback exec bridge InstaBox)
 * dan handler serverless `/api/mem0`.
 *
 * Isolasi penuh: dotenv diarahkan ke path tak ada dan seluruh env Mem0/Supabase
 * dikosongkan sebelum import modul agar tidak menyentuh layanan produksi.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
process.env.DOTENV_CONFIG_PATH = '__nonexistent_env_for_test__';
for (const key of [
  'SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_URL',
  'SUPABASE_SERVICE_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_SECRET_KEY',
  'MEM0_VPS_URL',
  'MEM0_SERVER_API_KEY',
  'MEM0_API_KEY',
  'MEM0_INSTABOX_API_KEY',
  'MEM0_INSTABOX_MACHINE_NAME',
  'MEM0_INSTABOX_MACHINE_ID',
  'INSTABOX_API_KEY',
  'INSTABOX_MACHINE_ID',
]) {
  process.env[key] = '';
}

const { createMem0Client, Mem0ApiError } = await import('../src/mem0_vps.js');
const { createMem0Handler } = await import('../src/api-handlers/mem0.js');

function jsonResponse(body, status = 200) {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function createMockRes() {
  const headers = {};
  const out = {
    statusCode: 200,
    headers,
    body: null,
    ended: false,
    setHeader(k, v) {
      headers[String(k).toLowerCase()] = String(v);
    },
    status(code) {
      out.statusCode = code;
      return out;
    },
    json(data) {
      out.body = data;
      out.ended = true;
      return out;
    },
    end() {
      out.ended = true;
      return out;
    },
  };
  return out;
}

function createReq({ method = 'GET', query = {}, body, token = 'good-token' } = {}) {
  return {
    method,
    query,
    body,
    headers: token ? { 'x-admin-token': token } : {},
  };
}

function createClientStub(overrides = {}) {
  const calls = [];
  const record = (name) => async (...args) => {
    calls.push([name, ...args]);
    return { data: {}, via: 'direct', status: 200 };
  };
  return {
    calls,
    client: {
      getHealth: record('getHealth'),
      getStats: record('getStats'),
      getHistory: record('getHistory'),
      listMemories: record('listMemories'),
      searchMemories: record('searchMemories'),
      getMemory: record('getMemory'),
      addMemory: record('addMemory'),
      updateMemory: record('updateMemory'),
      deleteMemory: record('deleteMemory'),
      ...overrides,
    },
  };
}

function createHandlerWith(client) {
  return createMem0Handler({
    verifyToken: async (token) => token === 'good-token',
    extractToken: (req) => req.headers['x-admin-token'] || null,
    getIp: () => '203.0.113.9',
    rateLimit: () => ({ boleh: true, sisa: 99, resetDalamDetik: 60 }),
    client,
  });
}

test('Mem0 client: operasi direct memakai path, scope, dan payload yang benar', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), method: init.method, headers: init.headers, body: init.body });
    if (String(url).endsWith('/v1/stats/')) {
      return jsonResponse({
        total: 3,
        sampled: 3,
        users: [{ id: 'u1', count: 2 }],
        agents: [],
        runs: [],
        backend: 'oss-vps',
        version: '1.3.0',
        keys: 8,
        models: ['gemini-3.5-flash-lite'],
        collection: 'mem0_memories',
        embedder: 'sentence-transformers/all-MiniLM-L6-v2',
        embedding_dims: 384,
      });
    }
    if (String(url).includes('/v1/memories/?')) {
      return jsonResponse({ results: [{ id: 'm1', memory: 'kopi' }], total: 7 });
    }
    if (String(url).endsWith('/v3/memories/search/')) {
      return jsonResponse({ results: [{ id: 'm1', memory: 'kopi', score: 0.9 }] });
    }
    if (String(url).endsWith('/v3/memories/add/')) {
      return jsonResponse({ event_id: 'e1', status: 'queued' });
    }
    if (String(url).endsWith('/v1/memories/m1/')) {
      return jsonResponse({ id: 'm1', memory: 'teh' });
    }
    return jsonResponse({ message: 'ok' });
  };

  const client = createMem0Client({
    baseUrl: 'https://mem0.example.test/',
    apiKey: 'm0-test-key',
    instaboxApiKey: '',
    instaboxApiBase: '',
    instaboxMachineName: '',
    instaboxMachineId: '',
    fetchImpl,
  });

  const stats = await client.getStats();
  assert.equal(stats.via, 'direct');
  assert.equal(stats.data.total, 3);
  assert.equal(stats.data.keys, 8);
  assert.equal(stats.data.embedding_dims, 384);
  assert.deepEqual(stats.data.models, ['gemini-3.5-flash-lite']);
  assert.equal(calls[0].url, 'https://mem0.example.test/v1/stats/');
  assert.equal(calls[0].headers.Authorization, 'Token m0-test-key');

  const list = await client.listMemories({ userId: 'u1', agentId: 'a1', runId: 'r1', limit: 25 });
  assert.equal(list.data.total, 7);
  assert.equal(list.data.results.length, 1);
  const listUrl = new URL(calls[1].url);
  assert.equal(listUrl.pathname, '/v1/memories/');
  assert.equal(listUrl.searchParams.get('user_id'), 'u1');
  assert.equal(listUrl.searchParams.get('agent_id'), 'a1');
  assert.equal(listUrl.searchParams.get('run_id'), 'r1');
  assert.equal(listUrl.searchParams.get('limit'), '25');

  const search = await client.searchMemories({ query: 'kopi', userId: 'u1', limit: 5 });
  assert.equal(search.data.results[0].score, 0.9);
  assert.deepEqual(JSON.parse(calls[2].body), {
    query: 'kopi',
    top_k: 5,
    user_id: 'u1',
  });
  assert.equal(calls[2].method, 'POST');

  await client.addMemory({
    text: 'ingat kopi',
    userId: 'u1',
    metadata: { source: 'test' },
  });
  const addBody = JSON.parse(calls[3].body);
  assert.deepEqual(addBody.messages, [{ role: 'user', content: 'ingat kopi' }]);
  assert.equal(addBody.user_id, 'u1');
  assert.equal(addBody.infer, true);
  assert.deepEqual(addBody.metadata, { source: 'test' });

  await client.updateMemory('m1', 'teh');
  assert.equal(calls[4].method, 'PUT');
  assert.equal(calls[4].url, 'https://mem0.example.test/v1/memories/m1/');
  assert.deepEqual(JSON.parse(calls[4].body), { text: 'teh' });

  await client.deleteMemory('m1');
  assert.equal(calls[5].method, 'DELETE');
  assert.equal(calls[5].url, 'https://mem0.example.test/v1/memories/m1/');

  await assert.rejects(() => client.getMemory('../bad'), (err) => {
    assert.ok(err instanceof Mem0ApiError);
    assert.equal(err.status, 400);
    return true;
  });
});

test('Mem0 client: fallback ke bridge InstaBox saat URL publik 404 lalu pulih setelah cooldown', async () => {
  let clock = 1_000_000;
  const directCalls = [];
  const bridgeCalls = [];
  let directMode = 'unpublished';

  const fetchImpl = async (url, init) => {
    const href = String(url);
    if (href.startsWith('https://mem0.example.test')) {
      directCalls.push({ url: href, init });
      if (directMode === 'unpublished') {
        return new Response('This URL is not published', { status: 404 });
      }
      return jsonResponse({ results: [{ id: 'd1', memory: 'direct' }], total: 1 });
    }
    if (href === 'https://api.instabox.test/v1/machines/bonsai-ai-server/exec') {
      const body = JSON.parse(init.body);
      bridgeCalls.push({ url: href, init, body });
      if (body.argv[3] === '/v1/memories/?limit=500') {
        return jsonResponse({
          stdout: JSON.stringify({
            status: 200,
            body: { results: [{ id: 'b1', memory: 'bridge' }], total: 4 },
          }),
        });
      }
      return jsonResponse({ stdout: JSON.stringify({ status: 200, body: { ok: true } }) });
    }
    throw new Error(`Unexpected fetch: ${href}`);
  };

  const client = createMem0Client({
    baseUrl: 'https://mem0.example.test',
    apiKey: 'm0-test-key',
    instaboxApiKey: 'ibk-test',
    instaboxApiBase: 'https://api.instabox.test',
    instaboxMachineName: 'bonsai-ai-server',
    instaboxMachineId: '',
    bridgePython: '/data/mem0/venv/bin/python',
    bridgePath: '/data/mem0/bridge.py',
    directCooldownMs: 60_000,
    fetchImpl,
    now: () => clock,
  });

  const first = await client.listMemories();
  assert.equal(first.via, 'bridge');
  assert.equal(first.data.total, 4);
  assert.equal(first.data.results[0].id, 'b1');
  assert.equal(directCalls.length, 1);
  assert.equal(bridgeCalls.length, 1);
  assert.equal(bridgeCalls[0].init.headers['X-API-Key'], 'ibk-test');
  assert.deepEqual(bridgeCalls[0].body.argv, [
    '/data/mem0/venv/bin/python',
    '/data/mem0/bridge.py',
    'GET',
    '/v1/memories/?limit=500',
  ]);
  assert.equal(bridgeCalls[0].body.timeoutSeconds, 40);

  const second = await client.listMemories({ userId: 'u1' });
  assert.equal(second.via, 'bridge');
  assert.equal(directCalls.length, 1, 'direct harus di-skip selama cooldown 60 detik');
  assert.equal(bridgeCalls.length, 2);
  assert.equal(bridgeCalls[1].body.argv[3], '/v1/memories/?user_id=u1&limit=500');

  clock += 61_000;
  directMode = 'ok';
  const third = await client.listMemories();
  assert.equal(third.via, 'direct');
  assert.equal(third.data.results[0].id, 'd1');
  assert.equal(directCalls.length, 2);
  assert.equal(bridgeCalls.length, 2);
});

test('Mem0 handler: auth fail-closed, validasi input, dan rate limit', async () => {
  const { client, calls } = createClientStub();
  const handler = createHandlerWith(client);

  const noAuthRes = createMockRes();
  await handler(createReq({ token: '' }), noAuthRes);
  assert.equal(noAuthRes.statusCode, 401);
  assert.equal(noAuthRes.body.ok, false);
  assert.equal(noAuthRes.body.authRequired, true);
  assert.equal(noAuthRes.headers['cache-control'], 'no-store, no-cache, must-revalidate, proxy-revalidate');
  assert.equal(calls.length, 0);

  const badMethodRes = createMockRes();
  await handler(createReq({ method: 'PUT' }), badMethodRes);
  assert.equal(badMethodRes.statusCode, 405);

  const badActionRes = createMockRes();
  await handler(createReq({ query: { action: 'hapus-semua' } }), badActionRes);
  assert.equal(badActionRes.statusCode, 400);

  const noScopeRes = createMockRes();
  await handler(createReq({ method: 'POST', body: { action: 'add', text: 'ingat ini' } }), noScopeRes);
  assert.equal(noScopeRes.statusCode, 400);
  assert.match(noScopeRes.body.error, /Minimal satu scope/);
  assert.equal(calls.length, 0);

  const badBodyRes = createMockRes();
  await handler(createReq({ method: 'POST', body: 'bukan objek' }), badBodyRes);
  assert.equal(badBodyRes.statusCode, 400);

  const badMetaRes = createMockRes();
  await handler(
    createReq({ method: 'POST', body: { action: 'add', text: 'x', user_id: 'u1', metadata: [] } }),
    badMetaRes,
  );
  assert.equal(badMetaRes.statusCode, 400);

  const tooManyRes = createMockRes();
  await handler(
    createReq({
      method: 'POST',
      body: { action: 'delete_many', ids: Array.from({ length: 51 }, (_, i) => `id-${i}`) },
    }),
    tooManyRes,
  );
  assert.equal(tooManyRes.statusCode, 400);

  const limitedHandler = createMem0Handler({
    verifyToken: async () => true,
    extractToken: () => 'good-token',
    getIp: () => '203.0.113.9',
    rateLimit: () => ({ boleh: false, sisa: 0, resetDalamDetik: 42 }),
    client,
  });
  const limitedRes = createMockRes();
  await limitedHandler(createReq({ query: { action: 'overview' } }), limitedRes);
  assert.equal(limitedRes.statusCode, 429);
  assert.equal(limitedRes.headers['retry-after'], '42');
  assert.match(limitedRes.body.error, /42 detik/);
});

test('Mem0 handler: GET overview/list/search mengembalikan payload UI yang dinormalisasi', async () => {
  const { client, calls } = createClientStub({
    async getStats() {
      calls.push(['getStats']);
      return {
        via: 'direct',
        status: 200,
        data: {
          total: 5,
          sampled: 5,
          users: [{ id: 'u1', count: 3 }],
          agents: [{ id: 'a1', count: 2 }],
          runs: [],
          latest_at: '2026-12-18T10:00:00Z',
          backend: 'oss-vps',
          version: '1.3.0',
          keys: 8,
          models: ['gemini-3.5-flash-lite', 'gemini-2.5-flash'],
          collection: 'mem0_memories',
          embedder: 'sentence-transformers/all-MiniLM-L6-v2',
          embedding_dims: 384,
        },
      };
    },
    async getHealth() {
      calls.push(['getHealth']);
      return { via: 'direct', status: 200, data: { status: 'ok', version: '1.3.0', backend: 'oss-vps' } };
    },
    async getHistory(limit) {
      calls.push(['getHistory', limit]);
      return {
        via: 'direct',
        status: 200,
        data: { count: 1, results: [{ id: 'h1', memory_id: 'm1', event: 'ADD' }] },
      };
    },
    async listMemories(input) {
      calls.push(['listMemories', input]);
      return {
        via: 'direct',
        status: 200,
        data: { count: 1, total: 9, results: [{ id: 'm1', memory: 'kopi' }] },
      };
    },
    async searchMemories(input) {
      calls.push(['searchMemories', input]);
      return {
        via: 'bridge',
        status: 200,
        data: { results: [{ id: 'm2', memory: 'teh', score: 0.8 }] },
      };
    },
  });
  const handler = createHandlerWith(client);

  const overviewRes = createMockRes();
  await handler(createReq({ query: { action: 'overview' } }), overviewRes);
  assert.equal(overviewRes.statusCode, 200);
  assert.equal(overviewRes.body.ok, true);
  assert.equal(overviewRes.body.via, 'direct');
  assert.equal(overviewRes.body.server.version, '1.3.0');
  assert.equal(overviewRes.body.server.keys, 8);
  assert.equal(overviewRes.body.server.embeddingDims, 384);
  assert.deepEqual(overviewRes.body.server.models, ['gemini-3.5-flash-lite', 'gemini-2.5-flash']);
  assert.equal(overviewRes.body.stats.total, 5);
  assert.equal(overviewRes.body.stats.users[0].id, 'u1');
  assert.equal(overviewRes.body.history[0].event, 'ADD');
  assert.ok(calls.some(([name, arg]) => name === 'getHistory' && arg === 24));

  const listRes = createMockRes();
  await handler(
    createReq({ query: { action: 'list', limit: '500', user_id: 'u1' } }),
    listRes,
  );
  assert.equal(listRes.statusCode, 200);
  assert.equal(listRes.body.mode, 'list');
  assert.equal(listRes.body.total, 9);
  assert.equal(listRes.body.memories[0].id, 'm1');
  assert.deepEqual(calls.find(([name]) => name === 'listMemories')[1], {
    userId: 'u1',
    agentId: undefined,
    runId: undefined,
    limit: 500,
  });

  const searchRes = createMockRes();
  await handler(
    createReq({ query: { action: 'list', q: 'teh', agent_id: 'a1', limit: '25' } }),
    searchRes,
  );
  assert.equal(searchRes.statusCode, 200);
  assert.equal(searchRes.body.mode, 'search');
  assert.equal(searchRes.body.via, 'bridge');
  assert.equal(searchRes.body.memories[0].score, 0.8);
  assert.deepEqual(calls.find(([name]) => name === 'searchMemories')[1], {
    query: 'teh',
    userId: undefined,
    agentId: 'a1',
    runId: undefined,
    limit: 25,
  });
});

test('Mem0 handler: POST add/update/delete/delete_many & pemetaan error upstream', async () => {
  const { client, calls } = createClientStub({
    async addMemory(input) {
      calls.push(['addMemory', input]);
      return { via: 'direct', status: 200, data: { status: 'queued' } };
    },
    async updateMemory(id, text) {
      calls.push(['updateMemory', id, text]);
      return { via: 'direct', status: 200, data: { id, memory: text } };
    },
    async deleteMemory(id) {
      calls.push(['deleteMemory', id]);
      if (id === 'bad-id') {
        throw new Mem0ApiError('Memori tidak ditemukan.', {
          status: 404,
          code: 'upstream',
          transport: 'direct',
        });
      }
      return { via: 'bridge', status: 200, data: { message: 'deleted' } };
    },
  });
  const handler = createHandlerWith(client);

  const addRes = createMockRes();
  await handler(
    createReq({
      method: 'POST',
      body: {
        action: 'add',
        text: '  ingat ini  ',
        user_id: 'u1',
        metadata: { source: 'dashboard' },
      },
    }),
    addRes,
  );
  assert.equal(addRes.statusCode, 200);
  assert.equal(addRes.body.ok, true);
  assert.deepEqual(calls.find(([name]) => name === 'addMemory')[1], {
    text: 'ingat ini',
    userId: 'u1',
    agentId: undefined,
    runId: undefined,
    metadata: { source: 'dashboard' },
    infer: false,
  });

  const updateRes = createMockRes();
  await handler(
    createReq({ method: 'POST', body: { action: 'update', id: 'm1', text: 'baru' } }),
    updateRes,
  );
  assert.equal(updateRes.statusCode, 200);
  assert.deepEqual(calls.find(([name]) => name === 'updateMemory'), [
    'updateMemory',
    'm1',
    'baru',
  ]);

  const deleteRes = createMockRes();
  await handler(createReq({ method: 'POST', body: { action: 'delete', id: 'm1' } }), deleteRes);
  assert.equal(deleteRes.statusCode, 200);
  assert.equal(deleteRes.body.ok, true);
  assert.equal(deleteRes.body.via, 'bridge');

  const bulkRes = createMockRes();
  await handler(
    createReq({
      method: 'POST',
      body: { action: 'delete_many', ids: ['m1', 'm1', 'bad-id'] },
    }),
    bulkRes,
  );
  assert.equal(bulkRes.statusCode, 200);
  assert.equal(bulkRes.body.ok, false);
  assert.equal(bulkRes.body.deletedCount, 1);
  assert.equal(bulkRes.body.failed.length, 1);
  assert.equal(bulkRes.body.failed[0].id, 'bad-id');
  assert.equal(
    calls.filter(([name]) => name === 'deleteMemory').length,
    3,
    'duplikat id harus dideduplikasi sebelum dihapus',
  );

  const unauthorizedClient = createClientStub({
    async listMemories() {
      throw new Mem0ApiError('Unauthorized', {
        status: 401,
        code: 'upstream',
        transport: 'direct',
      });
    },
  });
  const upstreamHandler = createHandlerWith(unauthorizedClient.client);
  const mappedRes = createMockRes();
  await upstreamHandler(createReq({ query: { action: 'list' } }), mappedRes);
  assert.equal(mappedRes.statusCode, 502, '401 upstream tidak boleh memutus sesi admin');
  assert.equal(mappedRes.body.ok, false);
});
