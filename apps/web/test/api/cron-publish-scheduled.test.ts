import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../lib/supabase/service', () => ({
  getSupabaseServiceClient: vi.fn(),
}));

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}));

vi.mock('@/lib/social/create-from-content', () => ({
  createSocialPostFromContent: vi.fn().mockResolvedValue({ postId: 'sp-1', shortLinkId: null }),
}));

const ensureTrackedLinkMock = vi.fn().mockResolvedValue({ linkId: 'link-1', code: 'abc1234', isNew: true })
vi.mock('@/lib/links/auto-link', () => ({
  ensureTrackedLink: (...args: unknown[]) => ensureTrackedLinkMock(...args),
  deactivateSourceLinks: vi.fn().mockResolvedValue(0),
}))

import { POST } from '../../src/app/api/cron/publish-scheduled/route';
import { getSupabaseServiceClient } from '../../lib/supabase/service';
import { setLogger, resetLogger } from '../../lib/logger';

// Cadeia de consulta: os filtros encadeiam e o await devolve o resultado.
function query(result: () => Promise<{ data: unknown; error: unknown }>) {
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'update', 'eq', 'lte', 'in']) q[m] = vi.fn(() => q);
  q.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => result().then(ok, ko);
  return q;
}

function fakeClient(posts: unknown[] = [], camps: unknown[] = [], throwOn?: string) {
  const cronInsert = vi.fn().mockResolvedValue({ data: null, error: null });
  const chain = {
    from: vi.fn((t: string) => {
      if (throwOn === t) throw new Error('db boom');
      if (t === 'cron_runs') {
        return { insert: cronInsert };
      }
      return query(async () => ({
        data: t === 'blog_posts' ? posts : t === 'campaigns' ? camps : [], error: null,
      }));
    }),
    _cronInsert: cronInsert,
  };
  return chain;
}

beforeEach(() => {
  process.env.CRON_SECRET = 'topsecret';
  vi.clearAllMocks();
  ensureTrackedLinkMock.mockResolvedValue({ linkId: 'link-1', code: 'abc1234', isNew: true });
  setLogger({ warn: () => {}, error: () => {} });
});
afterEach(() => { vi.restoreAllMocks(); resetLogger(); });

describe('POST /api/cron/publish-scheduled', () => {
  it('401 without bearer', async () => {
    vi.mocked(getSupabaseServiceClient).mockReturnValue(fakeClient() as never);
    const req = new Request('http://x/api/cron/publish-scheduled', { method: 'POST' });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('401 with wrong bearer', async () => {
    vi.mocked(getSupabaseServiceClient).mockReturnValue(fakeClient() as never);
    const req = new Request('http://x/api/cron/publish-scheduled', {
      method: 'POST', headers: { authorization: 'Bearer wrong' },
    });
    expect((await POST(req)).status).toBe(401);
  });

  it('200 with correct bearer, logs cron_runs ok', async () => {
    const c = fakeClient([{ id: 'p1', site_id: 'site-1', blog_translations: [{ locale: 'pt-BR', slug: 'post-1' }] }, { id: 'p2', site_id: 'site-1', blog_translations: [{ locale: 'en', slug: 'post-2' }] }], [{ id: 'c1' }]);
    vi.mocked(getSupabaseServiceClient).mockReturnValue(c as never);
    const req = new Request('http://x/api/cron/publish-scheduled', {
      method: 'POST', headers: { authorization: 'Bearer topsecret' },
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.processed).toBe(3);
    expect(c._cronInsert).toHaveBeenCalledWith(expect.objectContaining({
      job: 'publish-scheduled', status: 'ok', items_processed: 3,
    }));
  });

  it('500 + cron_runs error row on DB failure', async () => {
    const c = fakeClient([], [], 'blog_posts');
    vi.mocked(getSupabaseServiceClient).mockReturnValue(c as never);
    const req = new Request('http://x/api/cron/publish-scheduled', {
      method: 'POST', headers: { authorization: 'Bearer topsecret' },
    });
    const res = await POST(req);
    expect(res.status).toBe(500);
    expect(c._cronInsert).toHaveBeenCalledWith(expect.objectContaining({
      job: 'publish-scheduled', status: 'error',
    }));
  });

  it('creates tracked links for each published post', async () => {
    const posts = [
      { id: 'p1', site_id: 'site-1', social_config: null, blog_translations: [{ locale: 'pt-BR', slug: 'meu-post' }] },
      { id: 'p2', site_id: 'site-1', social_config: null, blog_translations: [{ locale: 'en', slug: 'my-post' }] },
    ]
    const c = fakeClient(posts, [])
    vi.mocked(getSupabaseServiceClient).mockReturnValue(c as never)
    const req = new Request('http://x/api/cron/publish-scheduled', {
      method: 'POST', headers: { authorization: 'Bearer topsecret' },
    })
    await POST(req)
    await new Promise((r) => setTimeout(r, 50))

    expect(ensureTrackedLinkMock).toHaveBeenCalledTimes(2)
    expect(ensureTrackedLinkMock).toHaveBeenCalledWith(
      expect.anything(),
      'site-1', 'p1', 'blog',
      expect.stringContaining('/pt-BR/blog/meu-post'),
      'meu-post',
    )
    expect(ensureTrackedLinkMock).toHaveBeenCalledWith(
      expect.anything(),
      'site-1', 'p2', 'blog',
      expect.stringContaining('/en/blog/my-post'),
      'my-post',
    )
  })

  it('skips tracked link when post has no translations', async () => {
    const posts = [{ id: 'p1', site_id: 'site-1', social_config: null, blog_translations: [] }]
    const c = fakeClient(posts, [])
    vi.mocked(getSupabaseServiceClient).mockReturnValue(c as never)
    const req = new Request('http://x/api/cron/publish-scheduled', {
      method: 'POST', headers: { authorization: 'Bearer topsecret' },
    })
    await POST(req)
    await new Promise((r) => setTimeout(r, 50))
    expect(ensureTrackedLinkMock).not.toHaveBeenCalled()
  })
});

describe('POST /api/cron/publish-scheduled — social trigger', () => {
  it('triggers social post creation only for posts with social_config.enabled', async () => {
    const { createSocialPostFromContent } = await import('@/lib/social/create-from-content');
    const postsWithSocial = [
      {
        id: 'p1',
        site_id: 'site-1',
        social_config: {
          enabled: true,
          platforms: ['facebook'],
          captions: {},
          hashtags: [],
          image_source: 'cover_image',
          ig_template: 'card',
          formats: {},
        },
      },
      { id: 'p2', site_id: 'site-1', social_config: null },
      { id: 'p3', site_id: 'site-1', social_config: { enabled: false, platforms: [], captions: {}, hashtags: [], image_source: 'cover_image', ig_template: 'card', formats: {} } },
    ];
    const c = fakeClient(postsWithSocial, []);
    vi.mocked(getSupabaseServiceClient).mockReturnValue(c as never);

    const req = new Request('http://x/api/cron/publish-scheduled', {
      method: 'POST', headers: { authorization: 'Bearer topsecret' },
    });
    const res = await POST(req);
    expect(res.status).toBe(200);

    // Let fire-and-forget dynamic import + .then() resolve
    await new Promise((r) => setTimeout(r, 50));

    // Only p1 has social_config.enabled = true
    expect(createSocialPostFromContent).toHaveBeenCalledTimes(1);
    expect(createSocialPostFromContent).toHaveBeenCalledWith(
      expect.objectContaining({
        siteId: 'site-1',
        contentType: 'blog',
        contentId: 'p1',
        origin: 'auto',
        userId: 'system',
      }),
    );
  });
});

describe('POST /api/cron/publish-scheduled — concurrency', () => {
  it('two concurrent invocations process each scheduled row exactly once', async () => {
    const state = {
      posts: [{ id: 'p1' }, { id: 'p2' }] as Array<{ id: string }>,
      camps: [] as Array<{ id: string }>,
    };
    const cronInserts: Array<Record<string, unknown>> = [];

    function makeClient() {
      return {
        from: vi.fn((t: string) => {
          if (t === 'cron_runs') {
            return { insert: vi.fn(async (row: Record<string, unknown>) => {
              cronInserts.push(row); return { data: null, error: null };
            }) };
          }
          if (t === 'blog_translations') return query(async () => ({ data: [], error: null }));
          const bucket = t === 'blog_posts' ? 'posts' : 'camps';
          let claim = false;
          const q = query(async () => ({
            data: claim ? state[bucket].splice(0) : [...state[bucket]], error: null,
          }));
          q.update = vi.fn(() => { claim = true; return q; });
          return q;
        }),
      };
    }

    const clientA = makeClient();
    const clientB = makeClient();
    vi.mocked(getSupabaseServiceClient)
      .mockReturnValueOnce(clientA as never)
      .mockReturnValueOnce(clientB as never);

    const mkReq = () => new Request('http://x/api/cron/publish-scheduled', {
      method: 'POST', headers: { authorization: 'Bearer topsecret' },
    });

    const [rA, rB] = await Promise.all([POST(mkReq()), POST(mkReq())]);
    expect(rA.status).toBe(200);
    expect(rB.status).toBe(200);

    const bodyA = await rA.json();
    const bodyB = await rB.json();
    expect(bodyA.processed + bodyB.processed).toBe(2);
    expect(state.posts.length).toBe(0);
    expect(state.camps.length).toBe(0);

    expect(cronInserts.length).toBe(2);
    expect(cronInserts.every((r) => r.job === 'publish-scheduled' && r.status === 'ok')).toBe(true);
  });
});


describe('POST /api/cron/publish-scheduled — idioma incompleto', () => {
  type Row = { id: string; status: string; site_id: string; social_config: null };
  const pt = (post_id: string) => ({ post_id, locale: 'pt-BR', title: 'Olá', content_html: '<p>a</p>', content_mdx: null });

  function db(failTranslations = false) {
    const posts: Row[] = ['ok', 'bad'].map((id) => ({ id, status: 'scheduled', site_id: 's1', social_config: null }));
    const txs = [pt('ok'), pt('bad'), { ...pt('bad'), locale: 'en', title: '' }];
    const camps = [{ id: 'c1', status: 'scheduled' }];
    const cron: Array<Record<string, unknown>> = [];
    const client = {
      from: (t: string) => {
        if (t === 'cron_runs') return { insert: async (r: Record<string, unknown>) => { cron.push(r); return { error: null }; } };
        const rows = (t === 'blog_posts' ? posts : t === 'campaigns' ? camps : txs) as Array<Record<string, unknown>>;
        let ids: unknown[] | null = null;
        let patch: Record<string, unknown> | null = null;
        const q = query(async () => {
          if (t === 'blog_translations' && failTranslations) return { data: null, error: { message: 'read boom' } };
          const hit = rows.filter((r) => !ids || ids.includes(r.id ?? r.post_id));
          if (patch) hit.forEach((r) => Object.assign(r, patch));
          return { data: hit.map((r) => ({ ...r })), error: null };
        });
        q.in = (_c: string, v: unknown[]) => { ids = v; return q; };
        q.update = (v: Record<string, unknown>) => { patch = v; return q; };
        return q;
      },
    };
    vi.mocked(getSupabaseServiceClient).mockReturnValue(client as never);
    return { posts, camps, cron };
  }

  const run = () => POST(new Request('http://x/api/cron/publish-scheduled', {
    method: 'POST', headers: { authorization: 'Bearer topsecret' },
  }));

  it('o incompleto continua agendado, o completo publica, e o motivo é registrado', async () => {
    const d = db();
    await run();
    expect(d.posts.map((p) => p.status)).toEqual(['published', 'scheduled']);
    expect(d.camps[0]!.status).toBe('published');
    expect(d.cron[0]).toMatchObject({ status: 'error', error: expect.stringContaining('bad: Não dá para publicar') });
  });

  it('leitura dos idiomas falhou: nenhum blog publica, campanha segue', async () => {
    const d = db(true);
    await run();
    expect(d.posts.map((p) => p.status)).toEqual(['scheduled', 'scheduled']);
    expect(d.camps[0]!.status).toBe('published');
    expect(d.cron[0]).toMatchObject({ status: 'error', error: expect.stringContaining('read boom') });
  });
});
