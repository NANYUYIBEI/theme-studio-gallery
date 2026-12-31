const MAX_RASTER_BYTES = 4 * 1024 * 1024;
const MAX_SVG_BYTES = 512 * 1024;

const EXT_BY_MIME = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/svg+xml': '.svg',
};

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS },
  });
}

function uid(prefix = 'th') {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}

function cleanHex(v, fallback) {
  if (typeof v !== 'string') return fallback;
  const s = v.trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toUpperCase() : fallback;
}

function parseDataUrl(dataUrl) {
  const m = /^data:([^;,]+);base64,(.+)$/s.exec(String(dataUrl || ''));
  if (!m) throw new Error('无效的图片格式，请上传 PNG / JPG / WebP / SVG');
  const mime = m[1].toLowerCase();
  const ext = EXT_BY_MIME[mime];
  if (!ext) throw new Error('仅支持 PNG / JPG / WebP / SVG 格式');
  const base64 = m[2].replace(/\s+/g, '');
  const approxBytes = Math.floor((base64.length * 3) / 4);
  const limit = mime === 'image/svg+xml' ? MAX_SVG_BYTES : MAX_RASTER_BYTES;
  if (approxBytes > limit) {
    throw new Error(`图片超出限制（${mime === 'image/svg+xml' ? 'SVG ≤ 512KB' : '位图 ≤ 4MB'}）`);
  }
  return { mime, ext, base64 };
}

function isAdmin(request, env) {
  const secret = String(env.ADMIN_TOKEN || '').trim();
  if (!secret) return false;
  const auth = request.headers.get('Authorization') || '';
  return auth === `Bearer ${secret}`;
}

function disclaimerText(env) {
  const email = env.CONTACT_EMAIL || 'wenjie4530@gmail.com';
  return `免责声明：本站 / 本插件社区图库所有壁纸与主题均由用户自行上传分享，仅供个人桌面美化与学习交流，版权归原作者所有。如发现任何侵权或违规内容，请点击「举报/申请下架」或发邮件至 ${email}，我们将在核实后第一时间下架并删除存储文件。`;
}

function ghHeaders(env) {
  const token = String(env.GITHUB_TOKEN || '').trim();
  if (!token) throw new Error('尚未配置 GITHUB_TOKEN，请先完成 GitHub 图床仓库授权');
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'theme-studio-cloud-worker',
    'Content-Type': 'application/json',
  };
}

async function githubPutFile(env, filePath, base64Content, commitMsg) {
  const owner = env.GITHUB_OWNER || 'NANYUYIBEI';
  const repo = env.GITHUB_REPO || 'theme-studio-gallery';
  const branch = env.GITHUB_BRANCH || 'main';
  const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${filePath}`;
  const resp = await fetch(apiUrl, {
    method: 'PUT',
    headers: ghHeaders(env),
    body: JSON.stringify({
      message: commitMsg,
      content: base64Content,
      branch,
    }),
  });
  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`GitHub 上传失败（HTTP ${resp.status}）：${errText.slice(0, 180)}`);
  }
  const data = await resp.json();
  return data.content?.sha || '';
}

async function githubDeleteFile(env, filePath, commitMsg) {
  const owner = env.GITHUB_OWNER || 'NANYUYIBEI';
  const repo = env.GITHUB_REPO || 'theme-studio-gallery';
  const branch = env.GITHUB_BRANCH || 'main';
  const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${filePath}?ref=${encodeURIComponent(branch)}`;
  const headers = ghHeaders(env);
  const getResp = await fetch(apiUrl, { headers });
  if (!getResp.ok) return; // already deleted
  const meta = await getResp.json();
  if (!meta?.sha) return;
  await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${filePath}`, {
    method: 'DELETE',
    headers,
    body: JSON.stringify({
      message: commitMsg,
      sha: meta.sha,
      branch,
    }),
  });
}

async function fetchGithubImage(env, filePath) {
  const owner = env.GITHUB_OWNER || 'NANYUYIBEI';
  const repo = env.GITHUB_REPO || 'theme-studio-gallery';
  const branch = env.GITHUB_BRANCH || 'main';
  const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${filePath}`;
  const resp = await fetch(rawUrl, { headers: { 'User-Agent': 'theme-studio-cloud-worker' } });
  if (resp.ok) return resp;
  const cdnUrl = `https://cdn.jsdelivr.net/gh/${owner}/${repo}@${branch}/${filePath}`;
  const cdnResp = await fetch(cdnUrl, { headers: { 'User-Agent': 'theme-studio-cloud-worker' } });
  if (cdnResp.ok) return cdnResp;
  if (env.GITHUB_TOKEN) {
    const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${filePath}?ref=${encodeURIComponent(branch)}`;
    return fetch(apiUrl, {
      headers: {
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        Accept: 'application/vnd.github.raw+json',
        'User-Agent': 'theme-studio-cloud-worker',
      },
    });
  }
  return cdnResp;
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    // 1. Public Gallery API
    if (path === '/api/gallery' && request.method === 'GET') {
      const category = (url.searchParams.get('category') || '').trim();
      const q = (url.searchParams.get('q') || '').trim();
      const sort = (url.searchParams.get('sort') || 'newest').trim();
      const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 60)));

      let sql = `SELECT id, label, author, category, mode, primary_color, background_color, light_r2_key, downloads, likes, created_at
                 FROM themes WHERE status = 'approved'`;
      const binds = [];
      if (category && category !== '全部') {
        sql += ` AND category = ?`;
        binds.push(category);
      }
      if (q) {
        sql += ` AND (label LIKE ? OR author LIKE ? OR category LIKE ?)`;
        const like = `%${q}%`;
        binds.push(like, like, like);
      }
      if (sort === 'likes') sql += ` ORDER BY likes DESC, downloads DESC, created_at DESC LIMIT ?`;
      else if (sort === 'popular') sql += ` ORDER BY downloads DESC, likes DESC, created_at DESC LIMIT ?`;
      else sql += ` ORDER BY created_at DESC LIMIT ?`;
      binds.push(limit);

      const { results } = await env.DB.prepare(sql).bind(...binds).all();
      const items = (results || []).map((r) => ({
        id: r.id,
        label: r.label,
        author: r.author,
        category: r.category,
        mode: r.light_r2_key ? 'both' : r.mode,
        primary: r.primary_color,
        background: r.background_color,
        downloads: r.downloads || 0,
        likes: r.likes || 0,
        createdAt: r.created_at,
        imageUrl: `${url.origin}/api/img/${encodeURIComponent(r.id)}`,
        ...(r.light_r2_key ? { lightImageUrl: `${url.origin}/api/img/${encodeURIComponent(r.id)}?variant=light` } : {}),
      }));
      return json({
        ok: true,
        items,
        storage: `github:${env.GITHUB_OWNER || 'NANYUYIBEI'}/${env.GITHUB_REPO || 'theme-studio-gallery'}`,
        githubReady: Boolean(env.GITHUB_TOKEN),
        contactEmail: env.CONTACT_EMAIL || 'wenjie4530@gmail.com',
        disclaimer: disclaimerText(env),
        requireModeration: String(env.REQUIRE_MODERATION || 'true') === 'true',
      });
    }

    // 2. Proxy & edge-cache image from GitHub repo (supports ?variant=light for paired themes)
    if (path.startsWith('/api/img/') && (request.method === 'GET' || request.method === 'HEAD')) {
      const id = decodeURIComponent(path.slice('/api/img/'.length));
      const variant = url.searchParams.get('variant') === 'light' ? 'light' : 'main';
      const row = await env.DB.prepare(`SELECT r2_key, content_type, light_r2_key, light_content_type, status FROM themes WHERE id = ?`).bind(id).first();
      if (!row || row.status === 'taken_down' || row.status === 'rejected') {
        return new Response('Not found', { status: 404, headers: CORS_HEADERS });
      }
      const key = variant === 'light' && row.light_r2_key ? row.light_r2_key : row.r2_key;
      const ct = variant === 'light' && row.light_content_type ? row.light_content_type : row.content_type;
      const upstream = await fetchGithubImage(env, key);
      if (!upstream.ok) return new Response('Not found', { status: 404, headers: CORS_HEADERS });
      return new Response(upstream.body, {
        headers: {
          'Content-Type': ct || 'image/jpeg',
          'Cache-Control': 'public, max-age=86400',
          ...CORS_HEADERS,
        },
      });
    }

    // 3. Upload user theme (supports optional lightDataUrl for paired Dark + Light upload!)
    if (path === '/api/upload' && request.method === 'POST') {
      try {
        const body = await request.json();
        if (!body.agreedTerms) {
          return json({ ok: false, error: '请先勾选同意免责声明与版权合规协议' }, 400);
        }
        const label = String(body.label || '').trim().slice(0, 40);
        if (!label) return json({ ok: false, error: '请填写主题名称' }, 400);

        const author = String(body.author || 'Anonymous').trim().slice(0, 32) || 'Anonymous';
        const category = String(body.category || '二次元').trim().slice(0, 20) || '二次元';
        const primary = cleanHex(body.primary, '#A98BFF');

        const mainImg = parseDataUrl(body.dataUrl);
        const id = uid('th');
        const ghPath = `themes/${id}${mainImg.ext}`;
        await githubPutFile(env, ghPath, mainImg.base64, `feat(theme): add ${label} (${id})`);

        let lightGhPath = '';
        let lightMime = '';
        let mode = body.mode === 'light' ? 'light' : 'dark';
        if (body.lightDataUrl) {
          const lightImg = parseDataUrl(body.lightDataUrl);
          lightGhPath = `themes/${id}-light${lightImg.ext}`;
          lightMime = lightImg.mime;
          await githubPutFile(env, lightGhPath, lightImg.base64, `feat(theme): add light variant for ${label} (${id})`);
          mode = 'both';
        }
        const background = cleanHex(body.background, mode === 'light' ? '#F7F5F9' : '#141318');

        const status = String(env.REQUIRE_MODERATION || 'true') === 'true' ? 'pending' : 'approved';
        await env.DB.prepare(
          `INSERT INTO themes (id, label, author, category, mode, primary_color, background_color, r2_key, content_type, light_r2_key, light_content_type, status, agreed_terms, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
        )
          .bind(id, label, author, category, mode, primary, background, ghPath, mainImg.mime, lightGhPath, lightMime, status, Date.now())
          .run();

        return json({
          ok: true,
          id,
          status,
          paired: Boolean(lightGhPath),
          message: status === 'pending' ? '上传成功，审核通过后将展示在社区图库！' : '上传成功，已发布到社区图库！',
        });
      } catch (err) {
        return json({ ok: false, error: String(err?.message || err) }, 400);
      }
    }

    // 4. Download & Like counters
    if (path.startsWith('/api/download/') && request.method === 'POST') {
      const id = decodeURIComponent(path.slice('/api/download/'.length));
      await env.DB.prepare(`UPDATE themes SET downloads = downloads + 1 WHERE id = ?`).bind(id).run();
      return json({ ok: true });
    }

    if (path.startsWith('/api/like/') && request.method === 'POST') {
      const id = decodeURIComponent(path.slice('/api/like/'.length));
      let delta = 1;
      try {
        const b = await request.json();
        if (b?.delta === -1) delta = -1;
      } catch {}
      await env.DB.prepare(`UPDATE themes SET likes = MAX(0, likes + ?) WHERE id = ?`).bind(delta, id).run();
      const row = await env.DB.prepare(`SELECT likes FROM themes WHERE id = ?`).bind(id).first();
      return json({ ok: true, id, likes: row?.likes ?? 0 });
    }

    // 5. DMCA / Copyright takedown report
    if (path === '/api/report' && request.method === 'POST') {
      try {
        const body = await request.json();
        const themeId = String(body.themeId || '').trim();
        const reason = String(body.reason || '版权侵权').trim().slice(0, 80);
        const contact = String(body.contact || '').trim().slice(0, 100);
        const detail = String(body.detail || '').trim().slice(0, 500);
        if (!themeId) return json({ ok: false, error: '缺少主题 ID' }, 400);

        const id = uid('rp');
        await env.DB.prepare(
          `INSERT INTO reports (id, theme_id, reason, contact, detail, status, created_at)
           VALUES (?, ?, ?, ?, ?, 'open', ?)`
        )
          .bind(id, themeId, reason, contact, detail, Date.now())
          .run();
        return json({
          ok: true,
          id,
          message: `已收到下架/举报申请（编号 ${id}），我们将尽快核实处理；也可直接联系 ${env.CONTACT_EMAIL || 'wenjie4530@gmail.com'}`,
        });
      } catch (err) {
        return json({ ok: false, error: String(err?.message || err) }, 400);
      }
    }

    // 6. Admin: list pending uploads & open reports
    if (path === '/api/admin/queue' && request.method === 'GET') {
      if (!isAdmin(request, env)) return json({ ok: false, error: 'Unauthorized' }, 401);
      const pending = await env.DB.prepare(
        `SELECT id, label, author, category, mode, primary_color, created_at FROM themes WHERE status = 'pending' ORDER BY created_at DESC LIMIT 50`
      ).all();
      const reports = await env.DB.prepare(
        `SELECT r.id, r.theme_id, r.reason, r.contact, r.detail, r.created_at, t.label AS theme_label
         FROM reports r LEFT JOIN themes t ON t.id = r.theme_id
         WHERE r.status = 'open' ORDER BY r.created_at DESC LIMIT 50`
      ).all();
      return json({
        ok: true,
        pending: (pending.results || []).map((x) => ({ ...x, imageUrl: `${url.origin}/api/img/${encodeURIComponent(x.id)}` })),
        reports: reports.results || [],
      });
    }

    // 7. Admin: approve / reject / takedown (also deletes file from GitHub repo!)
    if (path === '/api/admin/moderate' && request.method === 'POST') {
      if (!isAdmin(request, env)) return json({ ok: false, error: 'Unauthorized' }, 401);
      const body = await request.json();
      const id = String(body.id || '').trim();
      const action = body.action;
      if (!id || !['approve', 'reject', 'takedown'].includes(action)) {
        return json({ ok: false, error: '无效操作' }, 400);
      }
      const nextStatus = action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'taken_down';
      const row = await env.DB.prepare(`SELECT r2_key, light_r2_key FROM themes WHERE id = ?`).bind(id).first();
      if (row && (action === 'reject' || action === 'takedown')) {
        if (row.r2_key) {
          try { await githubDeleteFile(env, row.r2_key, `chore(moderation): remove ${id} (${action})`); } catch {}
        }
        if (row.light_r2_key) {
          try { await githubDeleteFile(env, row.light_r2_key, `chore(moderation): remove ${id} light (${action})`); } catch {}
        }
      }
      await env.DB.prepare(`UPDATE themes SET status = ? WHERE id = ?`).bind(nextStatus, id).run();
      if (action === 'takedown') {
        await env.DB.prepare(`UPDATE reports SET status = 'resolved' WHERE theme_id = ?`).bind(id).run();
      }
      return json({ ok: true, id, status: nextStatus });
    }

    // 8. Admin UI or fallback to static Pages assets (index.html, app.js, styles.css)
    if (path === '/admin') {
      return new Response(renderWebHtml(env, true), {
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not Found', { status: 404 });
  },
};

function renderWebHtml(env, isAdminPage) {
  const email = env.CONTACT_EMAIL || 'wenjie4530@gmail.com';
  const disclaimer = disclaimerText(env);
  if (isAdminPage) {
    return `<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"/><title>Theme Studio Admin</title>
<style>body{font-family:-apple-system,sans-serif;background:#111016;color:#f2eff6;padding:24px;max-width:960px;margin:0 auto;}
input,button{padding:8px 12px;border-radius:8px;border:1px solid #333;background:#1d1b26;color:#fff;}
button{cursor:pointer;margin-right:6px;} .ok{background:#3a8f6a;} .bad{background:#b8404c;}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:14px;margin-top:16px;}
.card{background:#1b1924;border:1px solid #2e2a3d;border-radius:12px;overflow:hidden;padding:10px;}
.card img{width:100%;height:130px;object-fit:cover;border-radius:8px;}</style></head><body>
<h2>Theme Studio 审核与侵权下架后台</h2>
<div style="margin:12px 0;"><input id="tok" type="password" placeholder="输入 ADMIN_TOKEN" style="width:280px;"/> <button onclick="loadQ()">加载待审与举报</button></div>
<h3>待审核投稿</h3><div id="pending" class="grid"></div>
<h3 style="margin-top:24px;">版权举报队列</h3><div id="reports" class="grid"></div>
<script>
async function loadQ(){
  const t=document.getElementById('tok').value.trim();
  const r=await fetch('/api/admin/queue',{headers:{Authorization:'Bearer '+t}});
  const d=await r.json(); if(!d.ok){alert(d.error||'鉴权失败');return;}
  document.getElementById('pending').innerHTML=d.pending.map(p=>\`<div class="card"><img src="\${p.imageUrl}"/><div><b>\${p.label}</b> · \${p.author} (\${p.category})</div><div style="margin-top:8px;"><button class="ok" onclick="mod('\${p.id}','approve')">通过</button><button class="bad" onclick="mod('\${p.id}','reject')">拒绝并删图</button></div></div>\`).join('')||'暂无待审';
  document.getElementById('reports').innerHTML=d.reports.map(r=>\`<div class="card"><div><b>\${r.theme_label||r.theme_id}</b></div><div>原因：\${r.reason}</div><div>联系：\${r.contact||'-'}</div><div style="font-size:12px;color:#aaa;">\${r.detail||''}</div><div style="margin-top:8px;"><button class="bad" onclick="mod('\${r.theme_id}','takedown')">立即下架并删图</button></div></div>\`).join('')||'暂无举报';
}
async function mod(id,action){
  const t=document.getElementById('tok').value.trim();
  const r=await fetch('/api/admin/moderate',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+t},body:JSON.stringify({id,action})});
  const d=await r.json(); if(d.ok) loadQ(); else alert(d.error);
}
</script></body></html>`;
  }
  return `<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Theme Studio Community Gallery</title>
<style>
body{font-family:-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;background:#111016;color:#f2eff6;margin:0;padding:28px 20px 60px;}
.wrap{max-width:1100px;margin:0 auto;}
.top{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:20px;}
h1{font-size:22px;margin:0;} .sub{color:#9d96a8;font-size:13px;margin-top:4px;}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:14px;}
.card{background:#1b1924;border:1px solid rgba(255,255,255,.1);border-radius:12px;overflow:hidden;}
.card img{width:100%;height:145px;object-fit:cover;display:block;}
.meta{padding:10px 12px;display:flex;justify-content:space-between;align-items:center;}
.author{font-size:11.5px;color:#9d96a8;}
.footer{margin-top:36px;padding-top:16px;border-top:1px solid rgba(255,255,255,.1);font-size:12px;color:#9d96a8;line-height:1.7;}
a{color:#a98bff;}
</style></head><body><div class="wrap">
<div class="top"><div><h1>Theme Studio 社区主题图库</h1><div class="sub">图床由 GitHub (NANYUYIBEI/theme-studio-gallery) 提供 · 可在 Antigravity 的 Theme Studio 插件中一键应用</div></div></div>
<div id="grid" class="grid">加载中…</div>
<div class="footer">${disclaimer}<br/>版权下架联系：<a href="mailto:${email}">${email}</a></div>
</div><script>
fetch('/api/gallery').then(r=>r.json()).then(d=>{
  document.getElementById('grid').innerHTML=(d.items||[]).map(i=>\`<div class="card"><img src="\${i.imageUrl}"/><div class="meta"><div><div><b>\${i.label}</b></div><div class="author">\${i.author} · \${i.category} · \${i.downloads} 次应用</div></div></div></div>\`).join('')||'暂无已审核主题，欢迎在 Theme Studio 插件中投稿！';
});
</script></body></html>`;
}
