import type { VercelRequest, VercelResponse } from '@vercel/node';
import { NextResponse } from 'next/server';

export type LegacyVercelHandler = (
  req: VercelRequest,
  res: VercelResponse,
) => Promise<void> | void;

export interface BridgeOptions {
  rawBodyOnly?: boolean;
}

/**
 * Menjalankan handler `@vercel/node` asli dari dalam Route Handler Next.js App Router
 * tanpa mengubah logika bisnis atau validasi keamanan signature mentah.
 */
export async function bridgeVercelHandler(
  request: Request,
  handler: LegacyVercelHandler,
  options: BridgeOptions = {},
): Promise<Response> {
  const url = new URL(request.url);
  const query: Record<string, string | string[]> = {};
  for (const key of url.searchParams.keys()) {
    const all = url.searchParams.getAll(key);
    query[key] = all.length > 1 ? all : (all[0] ?? '');
  }

  const headers: Record<string, string> = {};
  request.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });

  let rawBuffer = Buffer.alloc(0);
  let parsedBody: unknown = undefined;

  if (request.method !== 'GET' && request.method !== 'HEAD' && request.method !== 'OPTIONS') {
    const ab = await request.arrayBuffer();
    rawBuffer = Buffer.from(ab);
    if (options.rawBodyOnly) {
      parsedBody = rawBuffer;
    } else if (rawBuffer.length > 0) {
      const text = rawBuffer.toString('utf8');
      const contentType = headers['content-type'] || '';
      if (contentType.includes('application/json')) {
        try {
          parsedBody = JSON.parse(text);
        } catch {
          parsedBody = text;
        }
      } else {
        try {
          parsedBody = JSON.parse(text);
        } catch {
          parsedBody = text;
        }
      }
    }
  }

  const state: {
    statusCode: number;
    bodyPayload: string | Buffer | Uint8Array | null;
    ended: boolean;
  } = {
    statusCode: 200,
    bodyPayload: null,
    ended: false,
  };
  const responseHeaders = new Headers();

  const mockReq = {
    method: request.method,
    url: url.pathname + url.search,
    headers,
    query,
    body: parsedBody,
    rawBody: rawBuffer,
    cookies: {},
    [Symbol.asyncIterator]: async function* () {
      if (rawBuffer.length > 0) yield rawBuffer;
    },
  } as unknown as VercelRequest;

  const mockRes = {
    statusCode: 200,
    setHeader(name: string, value: string | number | readonly string[]) {
      const normalized = name.toLowerCase();
      if (Array.isArray(value)) {
        responseHeaders.delete(normalized);
        for (const item of value) responseHeaders.append(normalized, String(item));
      } else {
        responseHeaders.set(normalized, String(value));
      }
      return mockRes;
    },
    getHeader(name: string) {
      return responseHeaders.get(name.toLowerCase()) ?? undefined;
    },
    status(code: number) {
      state.statusCode = code;
      mockRes.statusCode = code;
      return mockRes;
    },
    json(data: unknown) {
      if (!responseHeaders.has('content-type')) {
        responseHeaders.set('content-type', 'application/json; charset=utf-8');
      }
      state.bodyPayload = JSON.stringify(data);
      state.ended = true;
      return mockRes;
    },
    send(data: unknown) {
      if (Buffer.isBuffer(data) || data instanceof Uint8Array) {
        state.bodyPayload = data;
      } else if (typeof data === 'object' && data !== null) {
        if (!responseHeaders.has('content-type')) {
          responseHeaders.set('content-type', 'application/json; charset=utf-8');
        }
        state.bodyPayload = JSON.stringify(data);
      } else {
        state.bodyPayload = data === undefined || data === null ? '' : String(data);
      }
      state.ended = true;
      return mockRes;
    },
    end(chunk?: unknown) {
      if (!state.ended && chunk !== undefined) {
        state.bodyPayload = Buffer.isBuffer(chunk) ? chunk : String(chunk);
      }
      state.ended = true;
      return mockRes;
    },
  } as unknown as VercelResponse;

  await handler(mockReq, mockRes);

  if (state.bodyPayload === null) {
    return new NextResponse(null, { status: state.statusCode, headers: responseHeaders });
  }

  let outBody: string | Uint8Array<ArrayBuffer>;
  if (typeof state.bodyPayload === 'string') {
    outBody = state.bodyPayload;
  } else {
    const copy = new Uint8Array(new ArrayBuffer(state.bodyPayload.byteLength));
    copy.set(state.bodyPayload);
    outBody = copy;
  }

  return new NextResponse(outBody, {
    status: state.statusCode,
    headers: responseHeaders,
  });
}
