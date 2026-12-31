const galleryGrid = document.getElementById('galleryGrid');
const searchInput = document.getElementById('searchInput');
const modeFilter = document.getElementById('modeFilter');
const sortFilter = document.getElementById('sortFilter');
const disclaimerText = document.getElementById('disclaimerText');

const detailModal = document.getElementById('detailModal');
const dTitle = document.getElementById('dTitle');
const dMeta = document.getElementById('dMeta');
const mockShell = document.getElementById('mockShell');
const mockBg = document.getElementById('mockBg');
const mockFx = document.getElementById('mockFx');
const pvEffect = document.getElementById('pvEffect');
const pvOpacity = document.getElementById('pvOpacity');
const pvOpacityVal = document.getElementById('pvOpacityVal');
const pvHomeBtn = document.getElementById('pvHomeBtn');
const pvChatBtn = document.getElementById('pvChatBtn');
const copyJsonBtn = document.getElementById('copyJsonBtn');
const downloadImgBtn = document.getElementById('downloadImgBtn');
const reportBtn = document.getElementById('reportBtn');

const uploadModal = document.getElementById('uploadModal');
const openUploadBtn = document.getElementById('openUploadBtn');
const upDrop = document.getElementById('upDrop');
const upFile = document.getElementById('upFile');
const upPreview = document.getElementById('upPreview');
const upDropText = document.getElementById('upDropText');
const upLabel = document.getElementById('upLabel');
const upAuthor = document.getElementById('upAuthor');
const upCat = document.getElementById('upCat');
const upMode = document.getElementById('upMode');
const upPrimary = document.getElementById('upPrimary');
const upPrimaryHex = document.getElementById('upPrimaryHex');
const upAgree = document.getElementById('upAgree');
const upMsg = document.getElementById('upMsg');
const upSubmitBtn = document.getElementById('upSubmitBtn');

let allItems = [];
let activeCat = '全部';
let currentItem = null;
let uploadDataUrl = '';
let uploadFileName = '';

function renderGrid() {
  const q = searchInput.value.trim().toLowerCase();
  const mode = modeFilter.value;
  const sort = sortFilter.value;

  let list = allItems.filter((item) => {
    if (activeCat !== '全部' && item.category !== activeCat) return false;
    if (mode !== 'all' && item.mode !== mode) return false;
    if (q && !item.label.toLowerCase().includes(q) && !(item.author || '').toLowerCase().includes(q)) return false;
    return true;
  });

  if (sort === 'popular') {
    list = [...list].sort((a, b) => (b.downloads || 0) - (a.downloads || 0));
  } else {
    list = [...list].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  if (!list.length) {
    galleryGrid.innerHTML = '<div class="loading">暂无匹配的主题，欢迎点击右上角「＋ 投稿主题」分享你的作品！</div>';
    return;
  }

  galleryGrid.innerHTML = '';
  for (const item of list) {
    const card = document.createElement('article');
    card.className = 'card';
    card.innerHTML = `
      <div class="card-thumb">
        <img src="${item.imageUrl}" alt="${item.label}" loading="lazy" />
        <span class="card-tag">${item.category} · ${item.mode === 'light' ? '浅色' : '深色'}</span>
      </div>
      <div class="card-body">
        <div>
          <div class="card-title">${item.label}</div>
          <div class="card-sub">${item.author || 'Anonymous'} · ${item.downloads || 0} 次应用</div>
        </div>
        <span class="swatch" style="background:${item.primary || '#A98BFF'}" title="主色 ${item.primary}"></span>
      </div>
    `;
    card.addEventListener('click', () => openDetail(item));
    galleryGrid.appendChild(card);
  }
}

function guessEffect(item) {
  const txt = `${item.label || ''} ${item.category || ''}`;
  if (/雨|竹|霓虹|赛博|巷/.test(txt)) return 'rain';
  if (/雪|富士/.test(txt)) return 'snow';
  if (/星|合成波|绫波丽/.test(txt)) return 'stars';
  if (/霞|海|猫|柯基|暮光/.test(txt)) return 'glow';
  return 'sakura';
}

function setPreviewEffect(eff) {
  pvEffect.value = eff;
  if (!eff || eff === 'none') {
    mockFx.style.display = 'none';
  } else {
    mockFx.src = `/effects/${eff}.svg`;
    mockFx.style.opacity = '0.7';
    mockFx.style.display = 'block';
  }
}

pvEffect.addEventListener('change', () => setPreviewEffect(pvEffect.value));

function openDetail(item) {
  currentItem = item;
  dTitle.textContent = item.label;
  dMeta.textContent = `作者：${item.author || 'Anonymous'} · 分类：${item.category} · ${item.mode === 'light' ? '浅色' : '深色'} · ${item.downloads || 0} 次应用`;
  mockShell.classList.toggle('light', item.mode === 'light');
  mockShell.style.background = item.background || (item.mode === 'light' ? '#F7F5F9' : '#14131A');
  mockBg.src = item.imageUrl;
  setPreviewEffect(guessEffect(item));
  setPreviewOpacity(0.45);
  pvHomeBtn.classList.add('active');
  pvChatBtn.classList.remove('active');
  downloadImgBtn.href = item.imageUrl;
  downloadImgBtn.download = `${item.id}.jpg`;
  detailModal.hidden = false;
}

function setPreviewOpacity(val) {
  const n = Number(val);
  pvOpacity.value = n;
  pvOpacityVal.textContent = n.toFixed(2);
  mockBg.style.opacity = n;
}

pvOpacity.addEventListener('input', () => setPreviewOpacity(pvOpacity.value));
pvHomeBtn.addEventListener('click', () => {
  pvHomeBtn.classList.add('active');
  pvChatBtn.classList.remove('active');
  setPreviewOpacity(0.45);
});
pvChatBtn.addEventListener('click', () => {
  pvChatBtn.classList.add('active');
  pvHomeBtn.classList.remove('active');
  setPreviewOpacity(0.14);
});

copyJsonBtn.addEventListener('click', async () => {
  if (!currentItem) return;
  const isLight = currentItem.mode === 'light';
  const themeJson = {
    id: currentItem.id,
    label: currentItem.label,
    mode: currentItem.mode,
    seeds: {
      background: currentItem.background || (isLight ? '#F7F5F9' : '#141318'),
      foreground: isLight ? '#24202B' : '#EFEBF5',
      primary: currentItem.primary || '#A98BFF',
      primaryForeground: isLight ? '#FFFFFF' : '#16141C',
    },
  };
  try {
    await navigator.clipboard.writeText(JSON.stringify(themeJson, null, 2));
    copyJsonBtn.textContent = '✓ 已复制主题 JSON';
    setTimeout(() => { copyJsonBtn.textContent = '📋 复制 Antigravity 主题 JSON'; }, 1800);
    fetch(`/api/download/${encodeURIComponent(currentItem.id)}`, { method: 'POST' }).catch(() => {});
  } catch {
    alert('复制失败，请手动在插件中一键应用');
  }
});

reportBtn.addEventListener('click', async () => {
  if (!currentItem) return;
  const reason = prompt(`举报/申请下架「${currentItem.label}」的原因（如：版权侵权 / 违规内容）：`, '版权侵权');
  if (!reason) return;
  const contact = prompt('您的联系邮箱（选填）：', '') || '';
  const res = await fetch('/api/report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ themeId: currentItem.id, reason, contact }),
  });
  const data = await res.json();
  alert(data.message || data.error || '已提交');
});

// Filters
document.querySelectorAll('#catPills .pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#catPills .pill').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    activeCat = btn.dataset.cat;
    renderGrid();
  });
});
searchInput.addEventListener('input', renderGrid);
modeFilter.addEventListener('change', renderGrid);
sortFilter.addEventListener('change', renderGrid);

// Modal closing
document.querySelectorAll('[data-close]').forEach((el) => {
  el.addEventListener('click', () => {
    document.getElementById(el.dataset.close).hidden = true;
  });
});

// Upload modal
openUploadBtn.addEventListener('click', () => {
  upMsg.textContent = '';
  uploadModal.hidden = false;
});
upPrimary.addEventListener('input', () => { upPrimaryHex.textContent = upPrimary.value.toUpperCase(); });
upDrop.addEventListener('click', () => upFile.click());
upDrop.addEventListener('dragover', (e) => { e.preventDefault(); });
upDrop.addEventListener('drop', (e) => { e.preventDefault(); handleUploadFile(e.dataTransfer.files[0]); });
upFile.addEventListener('change', (e) => handleUploadFile(e.target.files[0]));

function handleUploadFile(file) {
  if (!file) return;
  uploadFileName = file.name;
  const r = new FileReader();
  r.onload = () => {
    uploadDataUrl = r.result;
    upPreview.src = uploadDataUrl;
    upPreview.hidden = false;
    upDropText.textContent = file.name;
    if (!upLabel.value.trim()) upLabel.value = file.name.replace(/\.[^.]+$/, '');
    sampleDominantColor(uploadDataUrl);
  };
  r.readAsDataURL(file);
}

function sampleDominantColor(dataUrl) {
  const img = new Image();
  img.onload = () => {
    try {
      const c = document.createElement('canvas'); c.width = 48; c.height = 48;
      const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, 48, 48);
      const p = ctx.getImageData(0, 0, 48, 48).data;
      let rS = 0, gS = 0, bS = 0, wS = 0;
      for (let i = 0; i < p.length; i += 4) {
        const r = p[i], g = p[i + 1], b = p[i + 2];
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        const sat = mx === 0 ? 0 : (mx - mn) / mx;
        const lum = (r + g + b) / 3;
        const w = sat * sat * (lum > 35 && lum < 225 ? 1 : 0.15) + 0.01;
        rS += r * w; gS += g * w; bS += b * w; wS += w;
      }
      if (wS > 0) {
        const hex = '#' + [rS / wS, gS / wS, bS / wS].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
        upPrimary.value = hex; upPrimaryHex.textContent = hex;
      }
    } catch {}
  };
  img.src = dataUrl;
}

upSubmitBtn.addEventListener('click', async () => {
  if (!uploadDataUrl) { upMsg.textContent = '请先选择一张壁纸图片'; return; }
  if (!upLabel.value.trim()) { upMsg.textContent = '请填写主题名称'; return; }
  if (!upAgree.checked) { upMsg.textContent = '请先勾选同意免责声明与版权合规协议'; return; }
  upSubmitBtn.disabled = true;
  upMsg.textContent = '正在上传到云端图床…';
  try {
    const res = await fetch('/api/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        label: upLabel.value.trim(),
        author: upAuthor.value.trim() || 'Anonymous',
        category: upCat.value,
        mode: upMode.value,
        primary: upPrimary.value,
        agreedTerms: true,
        fileName: uploadFileName,
        dataUrl: uploadDataUrl,
      }),
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || '上传失败');
    upMsg.textContent = data.message || '上传成功！';
    uploadDataUrl = ''; upFile.value = ''; upPreview.hidden = true;
    upDropText.textContent = '点击或拖入 16:9 壁纸图片（PNG / JPG / WebP ≤ 4MB）';
    upLabel.value = ''; upAgree.checked = false;
    loadGallery();
  } catch (e) {
    upMsg.textContent = e.message || '上传失败';
  } finally {
    upSubmitBtn.disabled = false;
  }
});

async function loadGallery() {
  try {
    const res = await fetch('/api/gallery');
    const data = await res.json();
    if (!data.ok) throw new Error(data.error);
    allItems = data.items || [];
    if (data.disclaimer) disclaimerText.textContent = data.disclaimer;
    renderGrid();
  } catch {
    galleryGrid.innerHTML = '<div class="loading">加载图库失败，请稍后刷新重试。</div>';
  }
}

loadGallery();
