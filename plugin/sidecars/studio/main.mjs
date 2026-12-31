import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SidecarApp, Response } from 'sidecar_sdk';

const __dirname = dirname(fileURLToPath(import.meta.url));
const STUDIO_DIR = resolve(__dirname, '..', '..');
const THEMES_DIR = join(STUDIO_DIR, 'themes');
const LIBRARY_DIR = join(STUDIO_DIR, 'library');
const ASSETS_DIR = join(STUDIO_DIR, 'assets');
const PRESETS_DIR = join(ASSETS_DIR, 'presets');
const CHAT_CROPS_DIR = join(ASSETS_DIR, '.chat-crops');
const FX_JXA_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fx-filter.jxa');
const STATE_FILE = join(LIBRARY_DIR, 'state.json');

mkdirSync(THEMES_DIR, { recursive: true });
mkdirSync(LIBRARY_DIR, { recursive: true });
mkdirSync(ASSETS_DIR, { recursive: true });
mkdirSync(CHAT_CROPS_DIR, { recursive: true });

let panelOpen = false;
let panelTimer = null;
const undoStack = []; // in-memory history of last 12 switches

const SAFE_NAME_RE = /^[A-Za-z0-9._-]+$/;
const MAX_RASTER_BYTES = 4 * 1024 * 1024;
const MAX_SVG_BYTES = 512 * 1024;
const UPDATE_REPO = 'NANYUYIBEI/theme-studio-gallery';
const UPDATE_BRANCH = 'main';
const VALID_EFFECTS = new Set(['auto', 'none', 'sakura', 'rain', 'glow', 'stars', 'snow']);
const EFFECTS_DIR = join(ASSETS_DIR, 'effects');
mkdirSync(EFFECTS_DIR, { recursive: true });

const MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

const EXT_BY_MIME = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/svg+xml': '.svg',
};

const SYNTAX_PRESETS = {
  catppuccin: {
    dark: {
      comment: '#6C7086', punctuation: '#9399B2', property: '#89B4FA', deleted: '#F38BA8',
      inserted: '#A6E3A1', tag: '#89B4FA', constant: '#FAB387', number: '#FAB387',
      string: '#A6E3A1', attrName: '#F9E2AF', builtin: '#F38BA8', operator: '#89DCEB',
      variable: '#CDD6F4', attrValue: '#A6E3A1', keyword: '#CBA6F7', function: '#89B4FA',
      className: '#F9E2AF', regex: '#F5C2E7',
    },
    light: {
      comment: '#8C8FA1', punctuation: '#6C6F85', property: '#1E66F5', deleted: '#D20F39',
      inserted: '#40A02B', tag: '#1E66F5', constant: '#FE640B', number: '#FE640B',
      string: '#40A02B', attrName: '#DF8E1D', builtin: '#D20F39', operator: '#04A5E5',
      variable: '#4C4F69', attrValue: '#40A02B', keyword: '#8839EF', function: '#1E66F5',
      className: '#DF8E1D', regex: '#EA76CB',
    },
  },
  tokyonight: {
    dark: {
      comment: '#565F89', punctuation: '#89DDFF', property: '#73DACA', deleted: '#F7768E',
      inserted: '#9ECE6A', tag: '#F7768E', constant: '#FF9E64', number: '#FF9E64',
      string: '#9ECE6A', attrName: '#7AA2F7', builtin: '#2AC3DE', operator: '#89DDFF',
      variable: '#C0CAF5', attrValue: '#9ECE6A', keyword: '#BB9AF7', function: '#7AA2F7',
      className: '#2AC3DE', regex: '#B4F9F8',
    },
    light: {
      comment: '#848CB5', punctuation: '#006A83', property: '#118C74', deleted: '#F52A65',
      inserted: '#587539', tag: '#F52A65', constant: '#B15C00', number: '#B15C00',
      string: '#587539', attrName: '#2E7DE9', builtin: '#007197', operator: '#006A83',
      variable: '#3760BF', attrValue: '#587539', keyword: '#9854F1', function: '#2E7DE9',
      className: '#007197', regex: '#118C74',
    },
  },
  dracula: {
    dark: {
      comment: '#6272A4', punctuation: '#F8F8F2', property: '#50FA7B', deleted: '#FF5555',
      inserted: '#50FA7B', tag: '#FF79C6', constant: '#BD93F9', number: '#BD93F9',
      string: '#F1FA8C', attrName: '#50FA7B', builtin: '#8BE9FD', operator: '#FF79C6',
      variable: '#F8F8F2', attrValue: '#F1FA8C', keyword: '#FF79C6', function: '#50FA7B',
      className: '#8BE9FD', regex: '#FFB86C',
    },
    light: {
      comment: '#6C6680', punctuation: '#282A36', property: '#147A3E', deleted: '#C7254E',
      inserted: '#147A3E', tag: '#B8257A', constant: '#6F42C1', number: '#6F42C1',
      string: '#8C6D00', attrName: '#147A3E', builtin: '#0B7285', operator: '#B8257A',
      variable: '#282A36', attrValue: '#8C6D00', keyword: '#B8257A', function: '#147A3E',
      className: '#0B7285', regex: '#B35900',
    },
  },
  onedark: {
    dark: {
      comment: '#5C6370', punctuation: '#ABB2BF', property: '#E06C75', deleted: '#E06C75',
      inserted: '#98C379', tag: '#E06C75', constant: '#D19A66', number: '#D19A66',
      string: '#98C379', attrName: '#D19A66', builtin: '#56B6C2', operator: '#56B6C2',
      variable: '#E06C75', attrValue: '#98C379', keyword: '#C678DD', function: '#61AFEF',
      className: '#E5C07B', regex: '#56B6C2',
    },
    light: {
      comment: '#A0A1A7', punctuation: '#383A42', property: '#E45649', deleted: '#E45649',
      inserted: '#50A14F', tag: '#E45649', constant: '#986801', number: '#986801',
      string: '#50A14F', attrName: '#986801', builtin: '#0184BC', operator: '#0184BC',
      variable: '#E45649', attrValue: '#50A14F', keyword: '#A626A4', function: '#4078F2',
      className: '#C18401', regex: '#0184BC',
    },
  },
  everforest: {
    dark: {
      comment: '#859289', punctuation: '#9DA9A0', property: '#7FBBB3', deleted: '#E67E80',
      inserted: '#A7C080', tag: '#E69875', constant: '#D699B6', number: '#D699B6',
      string: '#A7C080', attrName: '#DBBC7F', builtin: '#83C092', operator: '#E69875',
      variable: '#D3C6AA', attrValue: '#A7C080', keyword: '#E67E80', function: '#A7C080',
      className: '#DBBC7F', regex: '#83C092',
    },
    light: {
      comment: '#829181', punctuation: '#5C6A72', property: '#3A94C5', deleted: '#F85552',
      inserted: '#8DA101', tag: '#F57D26', constant: '#DF69BA', number: '#DF69BA',
      string: '#8DA101', attrName: '#DFA000', builtin: '#35A77C', operator: '#F57D26',
      variable: '#5C6A72', attrValue: '#8DA101', keyword: '#F85552', function: '#8DA101',
      className: '#DFA000', regex: '#35A77C',
    },
  },
};

function stripJsonc(text) {
  let out = '';
  let i = 0;
  let inStr = false;
  let esc = false;
  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];
    if (inStr) {
      out += ch;
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      i += 1;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < text.length && text[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out.replace(/,\s*([}\]])/g, '$1');
}

function readJsonc(filePath) {
  return JSON.parse(stripJsonc(readFileSync(filePath, 'utf-8')));
}

function parseBody(data) {
  if (!data) return {};
  if (typeof data === 'string') {
    try {
      return JSON.parse(data);
    } catch {
      return {};
    }
  }
  return data;
}

function clamp(num, min, max, fallback) {
  const n = Number(num);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.min(max, Math.max(min, n)) * 100) / 100;
}

function slugify(name, fallback = 'custom') {
  const s = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
  return s || `${fallback}-${Date.now().toString(36).slice(-5)}`;
}

function normalizeHex6(hex, fallback) {
  if (typeof hex !== 'string') return fallback;
  const h = hex.trim();
  if (/^#[0-9a-fA-F]{6,8}$/.test(h)) return h.slice(0, 7).toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(h)) {
    return `#${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}`.toUpperCase();
  }
  return fallback;
}

function hexToRgb(hex) {
  const h = normalizeHex6(hex, '#888888').slice(1);
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function rgbToHex(r, g, b) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).toUpperCase().padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

function mixHex(a, b, t) {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return rgbToHex(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
}

function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.722 * b;
}

function getAlpha(hex, fallback) {
  if (typeof hex !== 'string') return fallback;
  const h = hex.trim();
  if (/^#[0-9a-fA-F]{8}$/.test(h)) {
    return Math.round((parseInt(h.slice(7, 9), 16) / 255) * 100) / 100;
  }
  if (/^#[0-9a-fA-F]{6}$/.test(h)) return 1;
  return fallback;
}

function setAlpha(hex, alpha, fallbackBase) {
  const base = normalizeHex6(hex, fallbackBase);
  const byte = Math.round(clamp(alpha, 0.2, 1, 0.78) * 255)
    .toString(16)
    .toUpperCase()
    .padStart(2, '0');
  return `${base}${byte}`;
}

function isInside(baseDir, candidatePath) {
  const realBase = realpathSync(baseDir);
  const realTarget = realpathSync(candidatePath);
  return realTarget === realBase || realTarget.startsWith(realBase + sep);
}

function readState() {
  const defaults = {
    activeDark: 'preset:mikasa-camellia',
    activeLight: 'preset:mikasa-camellia',
    chatFocusOffset: 50,
    chatFocusX: -1,
    chatVignette: false,
    chatBlur: 0,
    chatBrightness: 1,
    chatSaturation: 1,
    itemSettings: {},
    favorites: [],
    order: [],
    hiddenPresets: [],
    customLabels: {},
    syntaxPreset: 'default',
    focusMode: false,
    focusSaved: null,
    autoRotate: 'off',
    rotateSource: 'all',
    lastRotateAt: Date.now(),
    cloudUrl: 'https://theme-studio-cloud.pages.dev',
    particleEffect: 'auto',
    particleOpacity: 0.65,
  };
  try {
    if (existsSync(STATE_FILE)) {
      return { ...defaults, ...JSON.parse(readFileSync(STATE_FILE, 'utf-8')) };
    }
  } catch {}
  return defaults;
}

function writeState(next) {
  writeFileSync(STATE_FILE, `${JSON.stringify(next, null, 2)}\n`, 'utf-8');
}

function slotPath(mode) {
  return join(THEMES_DIR, mode === 'light' ? 'studio-light.json' : 'studio-dark.json');
}

function readSlot(mode) {
  const p = slotPath(mode);
  if (existsSync(p)) return readJsonc(p);
  const pal = buildPalette(mode, '#A98BFF', null);
  return { id: `studio-${mode}`, label: 'Theme Studio', mode, seeds: pal.seeds, syntax: pal.syntax };
}

function resolveActiveEffect(state) {
  const pref = state.particleEffect || 'auto';
  if (pref === 'none') return null;
  if (pref !== 'auto' && VALID_EFFECTS.has(pref)) return pref;
  // Auto-match based on active preset
  const active = String(state.activeDark || '');
  if (active.startsWith('preset:')) {
    const pid = active.slice('preset:'.length);
    const p = loadPresets().find((x) => x.id === pid);
    if (p?.effect && VALID_EFFECTS.has(p.effect)) return p.effect;
  }
  return 'sakura';
}

function ensureOverlaySvg(eff, mode, vignette) {
  if (!vignette) {
    return eff && existsSync(join(EFFECTS_DIR, `${eff}.svg`)) ? `assets/effects/${eff}.svg` : null;
  }
  const isLight = mode === 'light';
  const scrimRgb = isLight ? '248,246,252' : '12,11,16';
  const scrimMarkup = `<defs><radialGradient id="tsVig" cx="50%" cy="48%" r="65%"><stop offset="0%" stop-color="rgb(${scrimRgb})" stop-opacity="0.12"/><stop offset="68%" stop-color="rgb(${scrimRgb})" stop-opacity="0.42"/><stop offset="100%" stop-color="rgb(${scrimRgb})" stop-opacity="0.78"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#tsVig)"/>`;

  const outName = `fx-${eff || 'none'}-vig-${mode}.svg`;
  const outAbs = join(CHAT_CROPS_DIR, outName);
  const outRel = `assets/.chat-crops/${outName}`;

  if (eff && existsSync(join(EFFECTS_DIR, `${eff}.svg`))) {
    const raw = readFileSync(join(EFFECTS_DIR, `${eff}.svg`), 'utf-8');
    const composed = raw.replace(/<\/svg>\s*$/i, `${scrimMarkup}</svg>`);
    if (!existsSync(outAbs) || readFileSync(outAbs, 'utf-8') !== composed) {
      writeFileSync(outAbs, composed, 'utf-8');
    }
    return outRel;
  }

  const pureSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 900" preserveAspectRatio="none">${scrimMarkup}</svg>`;
  if (!existsSync(outAbs) || readFileSync(outAbs, 'utf-8') !== pureSvg) {
    writeFileSync(outAbs, pureSvg, 'utf-8');
  }
  return outRel;
}

function writeSlot(mode, themeObj) {
  const state = readState();
  const syntaxOverride =
    state.syntaxPreset && state.syntaxPreset !== 'default' && SYNTAX_PRESETS[state.syntaxPreset]
      ? SYNTAX_PRESETS[state.syntaxPreset][mode]
      : null;

  const nextWallpapers = themeObj.wallpapers ? { ...themeObj.wallpapers } : {};
  const eff = state.focusMode ? null : resolveActiveEffect(state);
  const vignette = Boolean(state.chatVignette);
  const overlaySrc = ensureOverlaySvg(eff, mode, vignette);
  if (overlaySrc) {
    nextWallpapers.chatColumn = {
      src: overlaySrc,
      rendering: 'auto',
      opacity: eff ? clamp(state.particleOpacity, 0.05, 1, 0.65) : 0.85,
    };
  } else {
    delete nextWallpapers.chatColumn;
  }

  const out = {
    ...themeObj,
    id: `studio-${mode}`,
    label: 'Theme Studio',
    mode,
    ...(syntaxOverride ? { syntax: syntaxOverride } : {}),
    ...(Object.keys(nextWallpapers).length > 0 ? { wallpapers: nextWallpapers } : {}),
  };
  writeFileSync(slotPath(mode), `${JSON.stringify(out, null, 2)}\n`, 'utf-8');
}

function pushUndoSnapshot() {
  undoStack.push({
    dark: readSlot('dark'),
    light: readSlot('light'),
    state: readState(),
  });
  if (undoStack.length > 12) undoStack.shift();
}

function buildPalette(mode, accentHex, customBgHex, opts = {}) {
  const primaryBase = normalizeHex6(accentHex, mode === 'light' ? '#7E57C2' : '#A98BFF');
  const isLight = mode === 'light';

  const background =
    typeof customBgHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(customBgHex.trim())
      ? customBgHex.trim().toUpperCase()
      : isLight
        ? mixHex('#F7F5F9', primaryBase, 0.04)
        : mixHex('#141319', primaryBase, 0.05);

  const primary = isLight
    ? luminance(primaryBase) > 0.36
      ? mixHex(primaryBase, '#1A1620', 0.35)
      : primaryBase
    : luminance(primaryBase) < 0.28
      ? mixHex(primaryBase, '#F5F2FA', 0.38)
      : primaryBase;

  const primaryForeground = luminance(primary) > 0.42 ? '#16141C' : '#FFFFFF';
  const foreground = isLight ? mixHex('#24202B', primaryBase, 0.08) : mixHex('#EFEBF5', primaryBase, 0.06);
  const codeForeground = isLight ? mixHex(primary, '#8B1E3F', 0.35) : mixHex(primary, '#F5C487', 0.42);
  const link = isLight ? mixHex(primary, '#2A2F7A', 0.2) : mixHex(primary, '#FFFFFF', 0.22);

  const sidebarAlpha = clamp(opts.sidebar, 0.2, 1, 0.72);
  const cardAlpha = clamp(opts.card, 0.2, 1, 0.8);
  const sidebarBase = isLight ? mixHex('#FFFFFF', background, 0.35) : mixHex('#0E0D12', background, 0.55);
  const cardBase = isLight ? '#FFFFFF' : mixHex(background, '#2E2A38', 0.35);

  return {
    seeds: {
      background,
      foreground,
      primary,
      primaryForeground,
      codeForeground,
      sidebar: setAlpha(sidebarBase, sidebarAlpha, sidebarBase),
      card: setAlpha(cardBase, cardAlpha, cardBase),
      homeGlow: setAlpha(primary, 0.14, primary),
      border: setAlpha(isLight ? foreground : '#FFFFFF', isLight ? 0.1 : 0.11, '#888888'),
      cardBorder: setAlpha(primary, isLight ? 0.16 : 0.2, primary),
      link,
      success: isLight ? '#2E7A61' : '#78C8A0',
      warning: isLight ? '#9E6220' : '#E8BA6B',
      error: isLight ? '#B33642' : '#EC7D82',
      sidebarStrong: setAlpha(sidebarBase, 0.91, sidebarBase),
      cardStrong: setAlpha(cardBase, 0.95, cardBase),
      borderStrong: setAlpha(isLight ? foreground : '#FFFFFF', 0.22, '#888888'),
      cardBorderStrong: setAlpha(primary, 0.32, primary),
    },
    syntax: {
      comment: isLight ? '#7A7282' : '#8E869A',
      punctuation: isLight ? '#5E5668' : '#A9A1B5',
      property: link,
      deleted: isLight ? '#B33642' : '#EC7D82',
      inserted: isLight ? '#2E7A61' : '#78C8A0',
      tag: primary,
      constant: isLight ? '#7B4E8A' : '#CBA6F7',
      number: isLight ? '#9E5A24' : '#E8BA6B',
      string: isLight ? '#2E7A61' : '#8ED1B7',
      attrName: primary,
      builtin: link,
      operator: isLight ? '#5E5668' : '#A9A1B5',
      variable: foreground,
      attrValue: isLight ? '#2E7A61' : '#8ED1B7',
      keyword: codeForeground,
      function: isLight ? '#465BA3' : '#96B8F7',
      className: isLight ? '#764A94' : '#C9A8F5',
      regex: isLight ? '#9E5A24' : '#E8BA6B',
    },
  };
}

function defaultFocalXForActive(state) {
  const active = String(state?.activeDark || '');
  if (/mikasa|rei|asuka/i.test(active)) return 76;
  return 50;
}

function pruneCropCache(maxFiles = 30) {
  try {
    const activeFiles = new Set();
    for (const m of ['dark', 'light']) {
      const slot = readSlot(m);
      for (const k of ['home', 'chat', 'chatColumn']) {
        const s = slot?.wallpapers?.[k]?.src || '';
        if (s.startsWith('assets/.chat-crops/')) activeFiles.add(basename(s));
      }
    }
    const entries = readdirSync(CHAT_CROPS_DIR)
      .filter((f) => !f.startsWith('fx-') && !activeFiles.has(f))
      .map((f) => {
        const p = join(CHAT_CROPS_DIR, f);
        try { return { f, p, mtime: statSync(p).mtimeMs }; } catch { return null; }
      })
      .filter(Boolean)
      .sort((a, b) => b.mtime - a.mtime);
    for (const old of entries.slice(maxFiles)) {
      try { unlinkSync(old.p); } catch {}
    }
  } catch {}
}

function getCacheStats() {
  try {
    const files = readdirSync(CHAT_CROPS_DIR).filter((f) => !f.startsWith('fx-'));
    let bytes = 0;
    for (const f of files) {
      try { bytes += statSync(join(CHAT_CROPS_DIR, f)).size; } catch {}
    }
    return { count: files.length, bytes };
  } catch {
    return { count: 0, bytes: 0 };
  }
}

function ensureChatCrop(assetRel, offsetPct, fxOpts = null) {
  const pct = Math.max(0, Math.min(100, Math.round(Number(offsetPct) || 0)));
  const blur = Math.max(0, Math.min(24, Math.round(Number(fxOpts?.blur) || 0)));
  const brightness = Math.max(0.5, Math.min(1.3, Math.round((Number(fxOpts?.brightness ?? 1)) * 100) / 100));
  const saturation = Math.max(0, Math.min(1.5, Math.round((Number(fxOpts?.saturation ?? 1)) * 100) / 100));
  const hasFx = blur > 0 || Math.abs(brightness - 1) > 0.01 || Math.abs(saturation - 1) > 0.01;
  if (pct <= 0 && !hasFx) return assetRel;
  if (!assetRel || typeof assetRel !== 'string' || !assetRel.startsWith('assets/')) return assetRel;
  const ext = extname(assetRel).toLowerCase();
  if (ext === '.svg') return assetRel;
  if (ext === '.webp' && hasFx) return assetRel;
  const srcAbs = resolve(STUDIO_DIR, assetRel);
  if (!existsSync(srcAbs) || !isInside(ASSETS_DIR, srcAbs)) return assetRel;

  const fxTag = `b${blur}-br${Math.round(brightness * 100)}-sa${Math.round(saturation * 100)}`;
  const key = createHash('sha1').update(`${assetRel}:${statSync(srcAbs).mtimeMs}:${pct}:${fxTag}`).digest('hex').slice(0, 12);
  const outExt = hasFx && ext !== '.png' ? '.jpg' : ext;
  const outName = `${key}-${pct}-${fxTag}${outExt}`;
  const outAbs = join(CHAT_CROPS_DIR, outName);
  const outRel = `assets/.chat-crops/${outName}`;
  if (existsSync(outAbs)) return outRel;

  try {
    let workAbs = srcAbs;
    if (pct > 0) {
      const info = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', srcAbs], { encoding: 'utf-8' });
      const w = Number(/pixelWidth:\s*(\d+)/.exec(info)?.[1] || 0);
      const h = Number(/pixelHeight:\s*(\d+)/.exec(info)?.[1] || 0);
      if (w && h && w > h * 1.1) {
        const minCropW = h;
        const cropW = Math.round(w - ((w - minCropW) * pct) / 100);
        const offsetX = Math.max(0, w - cropW);
        copyFileSync(srcAbs, outAbs);
        execFileSync('sips', ['--cropToHeightWidth', String(h), String(cropW), '--cropOffset', '0', String(offsetX), outAbs], {
          stdio: 'ignore',
        });
        workAbs = outAbs;
      }
    }
    if (hasFx && process.platform === 'darwin' && existsSync(FX_JXA_PATH)) {
      execFileSync('osascript', ['-l', 'JavaScript', FX_JXA_PATH, workAbs, outAbs, String(blur), String(brightness), String(saturation)], {
        stdio: 'ignore',
      });
    } else if (workAbs === srcAbs) {
      return assetRel;
    }
    pruneCropCache(30);
    return existsSync(outAbs) ? outRel : assetRel;
  } catch {
    return assetRel;
  }
}

function resolveChatSrc(baseSrc, focalCfg) {
  if (!baseSrc) return '';
  if (focalCfg && typeof focalCfg === 'object') {
    return ensureChatCrop(baseSrc, focalCfg.pct || 0, focalCfg.fxOpts || null);
  }
  return ensureChatCrop(baseSrc, Number(focalCfg) || 0, null);
}

function effectiveFocalConfig(state) {
  const fxOpts = {
    blur: Number(state.chatBlur) || 0,
    brightness: Number(state.chatBrightness ?? 1),
    saturation: Number(state.chatSaturation ?? 1),
  };
  const pct = Math.max(0, Math.min(100, Math.round(Number(state.chatFocusOffset) || 0)));
  return { pct, fxOpts };
}

function effectiveOffset(state) {
  return effectiveFocalConfig(state);
}

function saveActiveItemSettings(state) {
  const tok = state.activeDark;
  if (!tok) return;
  const cur = readSlot('dark');
  if (!state.itemSettings || typeof state.itemSettings !== 'object') state.itemSettings = {};
  state.itemSettings[tok] = {
    home: cur.wallpapers?.home?.opacity ?? 0.45,
    chat: cur.wallpapers?.chat?.opacity ?? 0.12,
    sidebar: getAlpha(cur.seeds?.sidebar, 0.72),
    card: getAlpha(cur.seeds?.card, 0.8),
    particleEffect: state.particleEffect || 'auto',
    particleOpacity: state.particleOpacity ?? 0.65,
    chatFocusOffset: Number(state.chatFocusOffset) || 0,
    chatVignette: Boolean(state.chatVignette),
    chatBlur: Number(state.chatBlur) || 0,
    chatBrightness: Number(state.chatBrightness ?? 1),
    chatSaturation: Number(state.chatSaturation ?? 1),
    primary: cur.seeds?.primary || null,
  };
}

function applySavedItemSettings(token, state) {
  const saved = state.itemSettings?.[token];
  if (!saved) {
    state.chatFocusOffset = 50;
    state.chatVignette = false;
    state.chatBlur = 0;
    state.chatBrightness = 1;
    state.chatSaturation = 1;
    writeState(state);
    return;
  }
  state.particleEffect = saved.particleEffect || 'auto';
  state.particleOpacity = clamp(saved.particleOpacity, 0.05, 1, 0.65);
  state.chatFocusOffset = Number(saved.chatFocusOffset) || 0;
  state.chatVignette = Boolean(saved.chatVignette);
  state.chatBlur = Number(saved.chatBlur) || 0;
  state.chatBrightness = Number(saved.chatBrightness ?? 1);
  state.chatSaturation = Number(saved.chatSaturation ?? 1);
  writeState(state);
  const focalCfg = effectiveFocalConfig(state);
  for (const m of ['dark', 'light']) {
    const slot = readSlot(m);
    if (slot.wallpapers?.home?.src && saved.home !== undefined) {
      slot.wallpapers.home.opacity = clamp(saved.home, 0.01, 1, slot.wallpapers.home.opacity);
    }
    if (slot.wallpapers?.chat?.src && saved.chat !== undefined) {
      slot.wallpapers.chat.opacity = clamp(saved.chat, 0.01, 1, slot.wallpapers.chat.opacity);
      const base = slot._chatBaseSrc || slot.wallpapers?.home?.src;
      if (base) slot.wallpapers.chat.src = resolveChatSrc(base, focalCfg);
    }
    if (slot.seeds) {
      if (saved.sidebar !== undefined) slot.seeds.sidebar = setAlpha(slot.seeds.sidebar, saved.sidebar, m === 'light' ? '#FFFFFF' : '#1A1822');
      if (saved.card !== undefined) slot.seeds.card = setAlpha(slot.seeds.card, saved.card, m === 'light' ? '#FFFFFF' : '#24212E');
    }
    writeSlot(m, slot);
  }
}

function syncSlotsChatCrop() {
  const state = readState();
  const eff = effectiveOffset(state);
  for (const m of ['dark', 'light']) {
    const slot = readSlot(m);
    const chatBase = slot._chatBaseSrc || slot.wallpapers?.home?.src;
    if (chatBase && slot.wallpapers?.chat) {
      const nextSrc = resolveChatSrc(chatBase, eff);
      if (slot.wallpapers.chat.src !== nextSrc) {
        slot.wallpapers.chat.src = nextSrc;
        writeSlot(m, slot);
      }
    }
  }
}

function setPanelOpen(open) {
  clearTimeout(panelTimer);
  panelOpen = Boolean(open);
}

function loadPresets() {
  const manifest = join(PRESETS_DIR, 'presets.json');
  if (!existsSync(manifest)) return [];
  try {
    return JSON.parse(readFileSync(manifest, 'utf-8'));
  } catch {
    return [];
  }
}

function loadLibrary() {
  const items = [];
  const files = readdirSync(LIBRARY_DIR).filter((f) => f.endsWith('.json') && f !== 'state.json').sort();
  for (const f of files) {
    try {
      const raw = readJsonc(join(LIBRARY_DIR, f));
      const id = f.replace(/\.json$/, '');
      const mode = String(raw.mode || 'dark').toLowerCase() === 'light' ? 'light' : 'dark';
      items.push({
        source: 'library',
        id,
        label: raw.label || id,
        category: String(raw.category || '我的').trim() || '我的',
        mode,
        primary: normalizeHex6(raw.seeds?.primary, '#A98BFF'),
        background: normalizeHex6(raw.seeds?.background, mode === 'light' ? '#F7F5F9' : '#16151B'),
        img: raw.wallpapers?.home?.src || raw.wallpapers?.chat?.src || '',
        raw,
      });
    } catch {}
  }
  return items;
}

function getCatalogResponse() {
  const state = readState();
  const darkSlot = readSlot('dark');
  const lightSlot = readSlot('light');
  const hiddenSet = new Set(Array.isArray(state.hiddenPresets) ? state.hiddenPresets : []);
  const customLabels = state.customLabels && typeof state.customLabels === 'object' ? state.customLabels : {};
  const orderList = Array.isArray(state.order) ? state.order : [];

  const libraryItems = loadLibrary().map(({ raw, ...rest }) => ({
    ...rest,
    token: rest.id,
    label: customLabels[rest.id] || rest.label,
  }));
  const presetItems = loadPresets()
    .filter((p) => !hiddenSet.has(p.id))
    .map((p) => {
      const token = `preset:${p.id}`;
      return {
        source: 'preset',
        id: p.id,
        token,
        label: customLabels[token] || p.label,
        category: p.category,
        mode: p.mode,
        primary: p.primary,
        background: p.background,
        img: `assets/presets/${p.file}`,
        hasLightVariant: Boolean(p.lightFile),
      };
    });

  const combined = [...libraryItems, ...presetItems];
  const orderIndex = new Map(orderList.map((tok, i) => [tok, i]));
  combined.sort((a, b) => {
    const ia = orderIndex.has(a.token) ? orderIndex.get(a.token) : 999999;
    const ib = orderIndex.has(b.token) ? orderIndex.get(b.token) : 999999;
    return ia - ib;
  });

  const baseCats = ['二次元', '风景', '宠物', '赛博朋克', '我的'];
  const extraCats = [...new Set(combined.map((x) => x.category).filter((c) => c && !baseCats.includes(c)))];

  const summarizeSlot = (slot) => ({
    mode: slot.mode,
    background: normalizeHex6(slot.seeds?.background, slot.mode === 'light' ? '#F7F5F9' : '#16151B'),
    primary: normalizeHex6(slot.seeds?.primary, '#A98BFF'),
    hasHome: Boolean(slot.wallpapers?.home?.src),
    hasChat: Boolean(slot.wallpapers?.chat?.src),
    homeImg: slot.wallpapers?.home?.src || '',
    chatImg: slot.wallpapers?.chat?.src || '',
    effectImg: slot.wallpapers?.chatColumn?.src || '',
    effectOpacity: slot.wallpapers?.chatColumn?.opacity ?? 0.65,
    home: slot.wallpapers?.home?.opacity ?? 0.45,
    chat: slot.wallpapers?.chat?.opacity ?? 0.12,
    sidebar: getAlpha(slot.seeds?.sidebar, 0.72),
    card: getAlpha(slot.seeds?.card, 0.8),
  });

  return {
    ok: true,
    state,
    cacheStats: getCacheStats(),
    canUndo: undoStack.length > 0,
    hiddenPresetCount: hiddenSet.size,
    categories: [...baseCats, ...extraCats],
    slots: {
      dark: summarizeSlot(darkSlot),
      light: summarizeSlot(lightSlot),
    },
    items: combined,
  };
}

function saveDataUrlAsset(baseName, dataUrl, fileName) {
  const m = /^data:([^;,]+);base64,(.+)$/s.exec(String(dataUrl || ''));
  if (!m) throw new Error('图片格式无效，请上传 PNG / JPG / WebP / SVG');
  const mime = m[1].toLowerCase();
  const buf = Buffer.from(m[2], 'base64');

  let ext = EXT_BY_MIME[mime] || extname(String(fileName || '')).toLowerCase();
  if (ext === '.jpeg') ext = '.jpg';
  if (!MIME_BY_EXT[ext]) throw new Error('仅支持 PNG / JPG / WebP / SVG 图片');

  const limit = ext === '.svg' ? MAX_SVG_BYTES : MAX_RASTER_BYTES;
  if (buf.length > limit) {
    throw new Error(`图片超出限制（${ext === '.svg' ? 'SVG ≤ 512 KiB' : '位图 ≤ 4 MiB'}）`);
  }

  const assetName = `${slugify(baseName)}-${Date.now().toString(36).slice(-5)}${ext}`;
  writeFileSync(join(ASSETS_DIR, assetName), buf);
  return `assets/${assetName}`;
}

function cleanupUnusedAsset(assetRelPath) {
  if (!assetRelPath || typeof assetRelPath !== 'string' || !assetRelPath.startsWith('assets/')) return;
  if (assetRelPath.startsWith('assets/presets/') || assetRelPath.startsWith('assets/.chat-crops/')) return;
  const files = [
    ...readdirSync(LIBRARY_DIR).filter((f) => f.endsWith('.json') && f !== 'state.json').map((f) => join(LIBRARY_DIR, f)),
    slotPath('dark'),
    slotPath('light'),
  ];
  for (const p of files) {
    if (!existsSync(p)) continue;
    try {
      const raw = readJsonc(p);
      if (raw.wallpapers?.home?.src === assetRelPath || raw.wallpapers?.chat?.src === assetRelPath) return;
    } catch {}
  }
  const fullPath = resolve(STUDIO_DIR, assetRelPath);
  if (existsSync(fullPath) && isInside(ASSETS_DIR, fullPath)) {
    unlinkSync(fullPath);
  }
}

function uniqueLibraryId(base) {
  let id = slugify(base);
  if (!existsSync(join(LIBRARY_DIR, `${id}.json`))) return id;
  let i = 2;
  while (existsSync(join(LIBRARY_DIR, `${id}-${i}.json`))) i += 1;
  return `${id}-${i}`;
}

function buildThemeFromPreset(preset, slotMode, currentSlot, offsetPct, preferImgVariant = 'auto') {
  const homeOp = currentSlot?.wallpapers?.home?.opacity ?? 0.45;
  const chatOp = currentSlot?.wallpapers?.chat?.opacity ?? 0.12;
  const sidebarA = getAlpha(currentSlot?.seeds?.sidebar, 0.72);
  const cardA = getAlpha(currentSlot?.seeds?.card, 0.8);
  const isLightSlot = slotMode === 'light';
  const primaryHex = isLightSlot && preset.lightPrimary ? preset.lightPrimary : preset.primary;
  const customBg = isLightSlot
    ? (preset.lightBackground || (preset.mode === 'light' ? preset.background : null))
    : (preset.mode === 'dark' || preset.mode === 'both' ? preset.background : null);
  const pal = buildPalette(slotMode, primaryHex, customBg, { sidebar: sidebarA, card: cardA });

  let fileName = preset.file;
  if (preferImgVariant === 'light' && preset.lightFile) fileName = preset.lightFile;
  else if (preferImgVariant === 'dark') fileName = preset.file;
  else if (isLightSlot && preset.lightFile) fileName = preset.lightFile;

  const homeSrc = `assets/presets/${fileName}`;
  const chatSrc = resolveChatSrc(homeSrc, offsetPct);
  return {
    seeds: pal.seeds,
    syntax: pal.syntax,
    wallpapers: {
      home: { src: homeSrc, rendering: 'auto', opacity: homeOp },
      chat: { src: chatSrc, rendering: 'auto', opacity: chatOp },
    },
  };
}

function resolveItemAsset(source, id, slotMode, preferImgVariant = 'auto') {
  if (source === 'preset') {
    const preset = loadPresets().find((p) => p.id === id);
    if (!preset) return null;
    let fileName = preset.file;
    if (preferImgVariant === 'light' && preset.lightFile) fileName = preset.lightFile;
    else if (preferImgVariant === 'dark') fileName = preset.file;
    else if (slotMode === 'light' && preset.lightFile) fileName = preset.lightFile;
    return `assets/presets/${fileName}`;
  }
  const p = join(LIBRARY_DIR, `${id}.json`);
  if (!existsSync(p)) return null;
  const raw = readJsonc(p);
  return raw.wallpapers?.home?.src || raw.wallpapers?.chat?.src || null;
}

function activateItem(source, id, preferImgVariant = 'auto', surface = 'all', recordUndo = true) {
  if (recordUndo) pushUndoSnapshot();
  const state = readState();
  const offsetPct = effectiveOffset(state);
  const curDark = readSlot('dark');
  const curLight = readSlot('light');

  // Split-surface assignment: only change Home OR only change Chat wallpaper
  if (surface === 'home' || surface === 'chat') {
    for (const m of ['dark', 'light']) {
      const slot = m === 'dark' ? curDark : curLight;
      const assetRel = resolveItemAsset(source, id, m, preferImgVariant);
      if (!assetRel) throw new Error('该主题没有壁纸图片');
      if (!slot.wallpapers) slot.wallpapers = {};
      if (surface === 'home') {
        const prevOp = slot.wallpapers.home?.opacity ?? 0.45;
        slot.wallpapers.home = { src: assetRel, rendering: 'auto', opacity: prevOp };
      } else {
        const prevOp = slot.wallpapers.chat?.opacity ?? 0.12;
        slot.wallpapers.chat = { src: resolveChatSrc(assetRel, offsetPct), rendering: 'auto', opacity: prevOp };
        slot._chatBaseSrc = assetRel;
      }
      writeSlot(m, slot);
    }
    return;
  }

  if (source === 'preset') {
    const preset = loadPresets().find((p) => p.id === id);
    if (!preset) throw new Error('未找到该内置壁纸');
    state.activeDark = `preset:${preset.id}`;
    state.activeLight = `preset:${preset.id}`;
    state.lastRotateAt = Date.now();
    if (!state.itemSettings?.[state.activeDark]) {
      state.chatFocusX = -1;
    }
    writeState(state);
    const nextFocal = effectiveFocalConfig(state);
    writeSlot('dark', buildThemeFromPreset(preset, 'dark', curDark, nextFocal, preferImgVariant));
    writeSlot('light', buildThemeFromPreset(preset, 'light', curLight, nextFocal, preferImgVariant));
    applySavedItemSettings(state.activeDark, state);
    return;
  }

  if (!SAFE_NAME_RE.test(id || '')) throw new Error('无效的主题 ID');
  const p = join(LIBRARY_DIR, `${id}.json`);
  if (!existsSync(p)) throw new Error('找不到该主题');
  const raw = readJsonc(p);
  const srcMode = String(raw.mode || 'dark').toLowerCase() === 'light' ? 'light' : 'dark';

  const makeVariant = (targetSlotMode, refSlot) => {
    const baseSrc =
      targetSlotMode === 'light' && raw.lightWallpaper
        ? raw.lightWallpaper
        : (raw.wallpapers?.home?.src || raw.wallpapers?.chat?.src || '');
    const wallpapers = baseSrc
      ? {
          home: { src: baseSrc, rendering: 'auto', opacity: refSlot.wallpapers?.home?.opacity ?? 0.45 },
          chat: { src: resolveChatSrc(baseSrc, offsetPct), rendering: 'auto', opacity: refSlot.wallpapers?.chat?.opacity ?? 0.12 },
        }
      : undefined;
    if (targetSlotMode === srcMode && raw.seeds) {
      return {
        seeds: raw.seeds,
        syntax: raw.syntax || buildPalette(targetSlotMode, raw.seeds?.primary, null).syntax,
        ...(wallpapers ? { wallpapers } : {}),
      };
    }
    const pal = buildPalette(targetSlotMode, raw.seeds?.primary, null, {
      sidebar: getAlpha(refSlot.seeds?.sidebar, 0.72),
      card: getAlpha(refSlot.seeds?.card, 0.8),
    });
    return {
      seeds: pal.seeds,
      syntax: pal.syntax,
      ...(wallpapers ? { wallpapers } : {}),
    };
  };

  state.activeDark = id;
  state.activeLight = id;
  state.lastRotateAt = Date.now();
  if (!state.itemSettings?.[id]) {
    state.chatFocusX = -1;
  }
  writeState(state);
  writeSlot('dark', makeVariant('dark', curDark));
  writeSlot('light', makeVariant('light', curLight));
  applySavedItemSettings(id, state);
}

// Background auto-rotation check (runs every 60s)
setInterval(() => {
  try {
    const state = readState();
    if (!state.autoRotate || state.autoRotate === 'off') return;
    const intervalMs = state.autoRotate === 'hourly' ? 3600 * 1000 : 86400 * 1000;
    if (Date.now() - (Number(state.lastRotateAt) || 0) < intervalMs) return;
    const catalog = getCatalogResponse();
    const favs = new Set(Array.isArray(state.favorites) ? state.favorites : []);
    let pool = catalog.items;
    if (state.rotateSource === 'favorites' && favs.size > 0) {
      pool = pool.filter((x) => favs.has(x.token));
    }
    pool = pool.filter((x) => x.token !== state.activeDark);
    if (!pool.length) return;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    activateItem(pick.source, pick.id, 'auto', 'all', false);
  } catch {}
}, 60 * 1000);

const app = new SidecarApp();

app.page('/', () => readFileSync(join(__dirname, 'index.html'), 'utf-8'));

app.api('/api/catalog', () => {
  try {
    return getCatalogResponse();
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}, 'GET');

app.api('/api/activate', (rawData) => {
  try {
    const body = parseBody(rawData);
    const imgVariant = body.imgVariant === 'dark' || body.imgVariant === 'light' ? body.imgVariant : 'auto';
    const surface = body.surface === 'home' || body.surface === 'chat' ? body.surface : 'all';
    activateItem(body.source, body.id, imgVariant, surface, true);
    return getCatalogResponse();
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}, 'POST');

app.api('/api/clear-chat-wallpaper', () => {
  try {
    pushUndoSnapshot();
    for (const m of ['dark', 'light']) {
      const slot = readSlot(m);
      if (slot.wallpapers?.chat) {
        delete slot.wallpapers.chat;
        delete slot._chatBaseSrc;
        writeSlot(m, slot);
      }
    }
    return getCatalogResponse();
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}, 'POST');

app.api('/api/undo', () => {
  try {
    const prev = undoStack.pop();
    if (!prev) return { ok: false, error: '没有可撤销的历史记录' };
    writeSlot('dark', prev.dark);
    writeSlot('light', prev.light);
    writeState(prev.state);
    return getCatalogResponse();
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}, 'POST');

app.api('/api/tune', (data) => {
  try {
    const state = readState();
    if (state.focusMode) {
      state.focusMode = false;
      state.focusSaved = null;
      writeState(state);
    }
    for (const m of ['dark', 'light']) {
      const slot = readSlot(m);
      if (data?.home !== undefined && slot.wallpapers?.home?.src) {
        slot.wallpapers.home.opacity = clamp(data.home, 0.01, 1, slot.wallpapers.home.opacity);
      }
      if (data?.chat !== undefined && slot.wallpapers?.chat?.src) {
        slot.wallpapers.chat.opacity = clamp(data.chat, 0.01, 1, slot.wallpapers.chat.opacity);
      }
      if (!slot.seeds) slot.seeds = {};
      if (data?.sidebar !== undefined) {
        slot.seeds.sidebar = setAlpha(slot.seeds.sidebar, data.sidebar, m === 'light' ? '#FFFFFF' : '#1A1822');
      }
      if (data?.card !== undefined) {
        slot.seeds.card = setAlpha(slot.seeds.card, data.card, m === 'light' ? '#FFFFFF' : '#24212E');
      }
      writeSlot(m, slot);
    }
    const st = readState();
    saveActiveItemSettings(st);
    writeState(st);
    return getCatalogResponse();
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}, 'GET');

app.api('/api/vignette', (data) => {
  try {
    const enabled = data?.enabled === '1' || data?.enabled === 'true';
    const state = readState();
    state.chatVignette = enabled;
    saveActiveItemSettings(state);
    writeState(state);
    for (const m of ['dark', 'light']) {
      writeSlot(m, readSlot(m));
    }
    return getCatalogResponse();
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}, 'GET');

app.api('/api/image-fx', (data) => {
  try {
    const state = readState();
    if (data?.blur !== undefined) state.chatBlur = Math.max(0, Math.min(24, Math.round(Number(data.blur) || 0)));
    if (data?.brightness !== undefined) state.chatBrightness = clamp(data.brightness, 0.5, 1.3, 1);
    if (data?.saturation !== undefined) state.chatSaturation = clamp(data.saturation, 0, 1.5, 1);
    saveActiveItemSettings(state);
    writeState(state);
    syncSlotsChatCrop();
    return getCatalogResponse();
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}, 'GET');

app.api('/api/scene', (data) => {
  try {
    const scene = String(data?.scene || '');
    const presets = {
      code: { home: 0.25, chat: 0.10, sidebar: 0.88, card: 0.92, blur: 8, brightness: 0.86, saturation: 0.85, vignette: true, effect: 'none' },
      vibe: { home: 0.45, chat: 0.16, sidebar: 0.72, card: 0.80, blur: 2, brightness: 1.0, saturation: 1.0, vignette: false, effect: 'auto' },
      clean: { home: 0.70, chat: 0.35, sidebar: 0.52, card: 0.64, blur: 0, brightness: 1.0, saturation: 1.06, vignette: false, effect: 'auto' },
    };
    const cfg = presets[scene];
    if (!cfg) return { ok: false, error: '未知情景模式' };
    pushUndoSnapshot();
    const state = readState();
    state.focusMode = false;
    state.chatBlur = cfg.blur;
    state.chatBrightness = cfg.brightness;
    state.chatSaturation = cfg.saturation;
    state.chatVignette = cfg.vignette;
    state.particleEffect = cfg.effect;
    writeState(state);
    for (const m of ['dark', 'light']) {
      const slot = readSlot(m);
      if (slot.wallpapers?.home?.src) slot.wallpapers.home.opacity = cfg.home;
      if (slot.wallpapers?.chat?.src) slot.wallpapers.chat.opacity = cfg.chat;
      if (slot.seeds) {
        slot.seeds.sidebar = setAlpha(slot.seeds.sidebar, cfg.sidebar, m === 'light' ? '#FFFFFF' : '#1A1822');
        slot.seeds.card = setAlpha(slot.seeds.card, cfg.card, m === 'light' ? '#FFFFFF' : '#24212E');
      }
      writeSlot(m, slot);
    }
    syncSlotsChatCrop();
    const st2 = readState();
    saveActiveItemSettings(st2);
    writeState(st2);
    return getCatalogResponse();
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}, 'GET');

app.api('/api/cache-clear', () => {
  try {
    pruneCropCache(0);
    return getCatalogResponse();
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}, 'POST');

app.api('/api/asset-dataurl', (data) => {
  try {
    const rel = String(data?.path || '');
    if (!rel.startsWith('assets/')) return { ok: false, error: '无效路径' };
    const abs = resolve(STUDIO_DIR, rel);
    if (!existsSync(abs) || !isInside(ASSETS_DIR, abs)) return { ok: false, error: '文件不存在' };
    const ext = extname(abs).toLowerCase();
    const mime = MIME_BY_EXT[ext] || 'image/jpeg';
    const b64 = readFileSync(abs).toString('base64');
    return { ok: true, fileName: basename(abs), dataUrl: `data:${mime};base64,${b64}` };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}, 'GET');

app.api('/api/focus', (data) => {
  try {
    const enabled = data?.enabled === '1' || data?.enabled === 'true';
    const state = readState();
    const curDark = readSlot('dark');
    if (enabled && !state.focusMode) {
      state.focusSaved = {
        home: curDark.wallpapers?.home?.opacity ?? 0.45,
        chat: curDark.wallpapers?.chat?.opacity ?? 0.12,
        sidebar: getAlpha(curDark.seeds?.sidebar, 0.72),
        card: getAlpha(curDark.seeds?.card, 0.8),
      };
      state.focusMode = true;
      writeState(state);
      for (const m of ['dark', 'light']) {
        const slot = readSlot(m);
        if (slot.wallpapers?.home) slot.wallpapers.home.opacity = 0.12;
        if (slot.wallpapers?.chat) slot.wallpapers.chat.opacity = 0.02;
        if (slot.seeds) {
          slot.seeds.sidebar = setAlpha(slot.seeds.sidebar, 0.94, m === 'light' ? '#FFFFFF' : '#1A1822');
          slot.seeds.card = setAlpha(slot.seeds.card, 0.96, m === 'light' ? '#FFFFFF' : '#24212E');
        }
        writeSlot(m, slot);
      }
    } else if (!enabled && state.focusMode) {
      const saved = state.focusSaved || { home: 0.45, chat: 0.12, sidebar: 0.72, card: 0.8 };
      state.focusMode = false;
      state.focusSaved = null;
      writeState(state);
      for (const m of ['dark', 'light']) {
        const slot = readSlot(m);
        if (slot.wallpapers?.home) slot.wallpapers.home.opacity = saved.home;
        if (slot.wallpapers?.chat) slot.wallpapers.chat.opacity = saved.chat;
        if (slot.seeds) {
          slot.seeds.sidebar = setAlpha(slot.seeds.sidebar, saved.sidebar, m === 'light' ? '#FFFFFF' : '#1A1822');
          slot.seeds.card = setAlpha(slot.seeds.card, saved.card, m === 'light' ? '#FFFFFF' : '#24212E');
        }
        writeSlot(m, slot);
      }
    }
    return getCatalogResponse();
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}, 'GET');

app.api('/api/syntax-preset', (data) => {
  try {
    const preset = String(data?.preset || 'default');
    const state = readState();
    state.syntaxPreset = preset === 'default' || SYNTAX_PRESETS[preset] ? preset : 'default';
    writeState(state);
    for (const m of ['dark', 'light']) {
      const slot = readSlot(m);
      if (state.syntaxPreset === 'default') {
        slot.syntax = buildPalette(m, slot.seeds?.primary, null).syntax;
      }
      writeSlot(m, slot);
    }
    const st = readState();
    saveActiveItemSettings(st);
    writeState(st);
    return getCatalogResponse();
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}, 'GET');

app.api('/api/rotation', (data) => {
  try {
    const state = readState();
    const mode = data?.mode;
    const source = data?.source;
    if (mode === 'off' || mode === 'hourly' || mode === 'daily') state.autoRotate = mode;
    if (source === 'all' || source === 'favorites') state.rotateSource = source;
    state.lastRotateAt = Date.now();
    writeState(state);
    return getCatalogResponse();
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}, 'GET');

app.api('/api/export', (data) => {
  try {
    const mode = data?.mode === 'light' ? 'light' : 'dark';
    const slot = readSlot(mode);
    const clean = { ...slot };
    delete clean._chatBaseSrc;
    return { ok: true, mode, json: JSON.stringify(clean, null, 2) };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}, 'GET');

app.api('/api/panel-ping', (data) => {
  const open = data?.open === '1' || data?.open === 'true';
  setPanelOpen(open);
  return { ok: true, panelOpen };
}, 'GET');

app.api('/api/panel-ping', (data) => {
  const open = data?.open === '1' || data?.open === 'true';
  setPanelOpen(open);
  return { ok: true, panelOpen };
}, 'POST');

app.api('/api/chat-offset', (data) => {
  try {
    const offset = Math.max(0, Math.min(100, Math.round(Number(data?.offset) || 0)));
    const state = readState();
    state.chatFocusOffset = offset;
    saveActiveItemSettings(state);
    writeState(state);
    syncSlotsChatCrop();
    return getCatalogResponse();
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}, 'GET');

app.api('/api/favorite', (data) => {
  try {
    const token = String(data?.token || '');
    if (!token) return { ok: false, error: '无效 token' };
    const state = readState();
    const favs = new Set(Array.isArray(state.favorites) ? state.favorites : []);
    if (favs.has(token)) favs.delete(token);
    else favs.add(token);
    state.favorites = [...favs];
    writeState(state);
    return getCatalogResponse();
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}, 'GET');

app.api('/api/accent', (data) => {
  try {
    const hex = normalizeHex6(data?.color, null);
    if (!hex) return { ok: false, error: '无效颜色' };
    for (const m of ['dark', 'light']) {
      const slot = readSlot(m);
      if (!slot.seeds) slot.seeds = {};
      slot.seeds.primary = hex;
      slot.seeds.primaryForeground = luminance(hex) > 0.42 ? '#16141C' : '#FFFFFF';
      slot.seeds.cardBorder = setAlpha(hex, 0.22, hex);
      slot.seeds.cardBorderStrong = setAlpha(hex, 0.36, hex);
      slot.seeds.homeGlow = setAlpha(hex, 0.14, hex);
      writeSlot(m, slot);
    }
    const st = readState();
    saveActiveItemSettings(st);
    writeState(st);
    return getCatalogResponse();
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}, 'GET');

app.api('/api/create', (rawData) => {
  try {
    const body = parseBody(rawData);
    const label = String(body.label || '').trim() || '自定义主题';
    const category = String(body.category || '我的').trim().slice(0, 20) || '我的';
    const mode = body.mode === 'light' ? 'light' : 'dark';
    const assetRel = body.dataUrl ? saveDataUrlAsset(label, body.dataUrl, body.fileName) : null;
    const homeOp = clamp(body.homeOpacity, 0.01, 1, 0.45);
    const chatOp = clamp(body.chatOpacity, 0.01, 1, 0.12);
    const id = uniqueLibraryId(`${label}-${mode}`);
    const pal = buildPalette(mode, body.primary, null);
    const obj = {
      id,
      label,
      category,
      mode,
      seeds: pal.seeds,
      syntax: pal.syntax,
      ...(assetRel
        ? {
            wallpapers: {
              home: { src: assetRel, rendering: 'auto', opacity: homeOp },
              chat: { src: assetRel, rendering: 'auto', opacity: chatOp },
            },
          }
        : {}),
    };
    writeFileSync(join(LIBRARY_DIR, `${id}.json`), `${JSON.stringify(obj, null, 2)}\n`, 'utf-8');
    activateItem('library', id, 'auto', 'all', true);
    return { ...getCatalogResponse(), createdId: id };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}, 'POST');

app.api('/api/import-json', (rawData) => {
  try {
    const body = parseBody(rawData);
    const parsed = JSON.parse(stripJsonc(String(body.jsonText || '')));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: '主题 JSON 必须是对象 {}' };
    }
    const mode = String(parsed.mode || 'dark').toLowerCase() === 'light' ? 'light' : 'dark';
    const label = String(body.label || parsed.label || parsed.id || '导入主题').trim();
    const category = String(body.category || parsed.category || '我的').trim().slice(0, 20) || '我的';
    const id = uniqueLibraryId(parsed.id || label);

    if (parsed.wallpapers && typeof parsed.wallpapers === 'object') {
      for (const k of ['home', 'chat', 'chatColumn']) {
        const src = parsed.wallpapers[k]?.src;
        if (src && !existsSync(resolve(STUDIO_DIR, src))) delete parsed.wallpapers[k];
      }
      if (Object.keys(parsed.wallpapers).length === 0) delete parsed.wallpapers;
    }

    const obj = { ...parsed, id, label, category, mode };
    writeFileSync(join(LIBRARY_DIR, `${id}.json`), `${JSON.stringify(obj, null, 2)}\n`, 'utf-8');
    activateItem('library', id, 'auto', 'all', true);
    return { ...getCatalogResponse(), createdId: id };
  } catch (err) {
    return { ok: false, error: `JSON 解析失败：${err?.message || err}` };
  }
}, 'POST');

app.api('/api/delete', (rawData) => {
  try {
    const body = parseBody(rawData);
    const source = body.source === 'preset' ? 'preset' : 'library';
    const id = body.id;
    if (!SAFE_NAME_RE.test(id || '')) return { ok: false, error: '无效 ID' };

    if (source === 'preset') {
      const state = readState();
      const hidden = new Set(Array.isArray(state.hiddenPresets) ? state.hiddenPresets : []);
      hidden.add(id);
      state.hiddenPresets = [...hidden];
      writeState(state);
      return getCatalogResponse();
    }

    const p = join(LIBRARY_DIR, `${id}.json`);
    if (!existsSync(p)) return { ok: false, error: '主题不存在' };
    const raw = readJsonc(p);
    const assets = [raw.wallpapers?.home?.src, raw.wallpapers?.chat?.src].filter(Boolean);
    unlinkSync(p);
    for (const a of assets) cleanupUnusedAsset(a);
    return getCatalogResponse();
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}, 'POST');

app.api('/api/restore-presets', () => {
  try {
    const state = readState();
    state.hiddenPresets = [];
    writeState(state);
    return getCatalogResponse();
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}, 'POST');

app.api('/api/reorder', (rawData) => {
  try {
    const body = parseBody(rawData);
    if (!Array.isArray(body.order)) return { ok: false, error: '无效排序' };
    const state = readState();
    state.order = body.order.filter((x) => typeof x === 'string' && x.length < 120);
    writeState(state);
    return getCatalogResponse();
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}, 'POST');

app.api('/api/rename', (rawData) => {
  try {
    const body = parseBody(rawData);
    const token = String(body.token || '');
    const label = String(body.label || '').trim().slice(0, 40);
    if (!token || !label) return { ok: false, error: '名称不能为空' };
    const state = readState();
    if (!state.customLabels || typeof state.customLabels !== 'object') state.customLabels = {};
    state.customLabels[token] = label;
    writeState(state);
    return getCatalogResponse();
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}, 'POST');

app.api('/api/img', (data) => {
  try {
    const rel = String(data?.path || '');
    if (!rel.startsWith('assets/')) return new Response('Not found', { status: 404, contentType: 'text/plain' });
    const full = resolve(STUDIO_DIR, rel);
    if (!existsSync(full) || !statSync(full).isFile() || !isInside(ASSETS_DIR, full)) {
      return new Response('Not found', { status: 404, contentType: 'text/plain' });
    }
    const ext = extname(full).toLowerCase();
    return new Response(readFileSync(full), { contentType: MIME_BY_EXT[ext] || 'application/octet-stream' });
  } catch {
    return new Response('Error', { status: 500, contentType: 'text/plain' });
  }
}, 'GET');

app.api('/api/cloud-config', (rawData) => {
  try {
    const body = parseBody(rawData);
    const urlStr = String(body.cloudUrl || '').trim().replace(/\/+$/, '');
    if (urlStr && !/^https?:\/\/.+/.test(urlStr)) {
      return { ok: false, error: '请输入有效的 http:// 或 https:// 地址' };
    }
    const state = readState();
    state.cloudUrl = urlStr;
    writeState(state);
    return getCatalogResponse();
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}, 'POST');

app.api('/api/cloud-install', async (rawData) => {
  try {
    const body = parseBody(rawData);
    const imageUrl = String(body.imageUrl || '').trim();
    if (!/^https?:\/\/.+/.test(imageUrl)) return { ok: false, error: '无效的云端图片地址' };
    const resp = await fetch(imageUrl);
    if (!resp.ok) return { ok: false, error: `下载壁纸失败（HTTP ${resp.status}）` };
    const ct = (resp.headers.get('content-type') || 'image/jpeg').split(';')[0].trim().toLowerCase();
    const ext = EXT_BY_MIME[ct] || '.jpg';
    const buf = Buffer.from(await resp.arrayBuffer());
    const limit = ext === '.svg' ? MAX_SVG_BYTES : MAX_RASTER_BYTES;
    if (buf.length > limit) return { ok: false, error: '云端壁纸体积超出限制' };

    const label = String(body.label || '社区主题').trim().slice(0, 40) || '社区主题';
    const category = String(body.category || '我的').trim().slice(0, 20) || '我的';
    const mode = body.mode === 'light' ? 'light' : 'dark';
    const assetName = `${slugify(label)}-${Date.now().toString(36).slice(-5)}${ext}`;
    writeFileSync(join(ASSETS_DIR, assetName), buf);
    const assetRel = `assets/${assetName}`;

    // Download optional paired light wallpaper if provided
    let lightAssetRel = '';
    const lightUrl = String(body.lightImageUrl || '').trim();
    if (/^https?:\/\/.+/.test(lightUrl)) {
      try {
        const lResp = await fetch(lightUrl);
        if (lResp.ok) {
          const lCt = (lResp.headers.get('content-type') || 'image/jpeg').split(';')[0].trim().toLowerCase();
          const lExt = EXT_BY_MIME[lCt] || '.jpg';
          const lBuf = Buffer.from(await lResp.arrayBuffer());
          if (lBuf.length <= (lExt === '.svg' ? MAX_SVG_BYTES : MAX_RASTER_BYTES)) {
            const lName = `${slugify(label)}-light-${Date.now().toString(36).slice(-5)}${lExt}`;
            writeFileSync(join(ASSETS_DIR, lName), lBuf);
            lightAssetRel = `assets/${lName}`;
          }
        }
      } catch {}
    }

    const id = uniqueLibraryId(`${label}-${mode}`);
    const pal = buildPalette(mode, body.primary, body.background);
    const curDark = readSlot('dark');
    const obj = {
      id,
      label,
      category,
      mode: lightAssetRel ? 'both' : mode,
      seeds: pal.seeds,
      syntax: pal.syntax,
      ...(lightAssetRel ? { lightWallpaper: lightAssetRel } : {}),
      wallpapers: {
        home: { src: assetRel, rendering: 'auto', opacity: curDark.wallpapers?.home?.opacity ?? 0.45 },
        chat: { src: assetRel, rendering: 'auto', opacity: curDark.wallpapers?.chat?.opacity ?? 0.12 },
      },
    };
    writeFileSync(join(LIBRARY_DIR, `${id}.json`), `${JSON.stringify(obj, null, 2)}\n`, 'utf-8');
    activateItem('library', id, 'auto', 'all', true);
    return { ...getCatalogResponse(), createdId: id };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}, 'POST');

function getLocalVersion() {
  try {
    const p = JSON.parse(readFileSync(join(STUDIO_DIR, 'plugin.json'), 'utf-8'));
    return String(p.version || '2.0.0').replace(/^v/, '');
  } catch {
    return '2.0.0';
  }
}

function isNewerVersion(remote, local) {
  const pa = String(remote || '0').replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(local || '0').replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const a = pa[i] || 0;
    const b = pb[i] || 0;
    if (a > b) return true;
    if (a < b) return false;
  }
  return false;
}

async function fetchRepoFile(relPath) {
  const bust = `?t=${Date.now()}`;
  const urls = [
    `https://cdn.jsdelivr.net/gh/${UPDATE_REPO}@${UPDATE_BRANCH}/${relPath}${bust}`,
    `https://raw.githubusercontent.com/${UPDATE_REPO}/${UPDATE_BRANCH}/${relPath}${bust}`,
  ];
  let lastErr = 'network error';
  for (const u of urls) {
    try {
      const resp = await fetch(u, { headers: { 'User-Agent': 'theme-studio-updater' } });
      if (resp.ok) return Buffer.from(await resp.arrayBuffer());
      lastErr = `HTTP ${resp.status}`;
    } catch (e) {
      lastErr = String(e?.message || e);
    }
  }
  throw new Error(`拉取 ${relPath} 失败（${lastErr}）`);
}

app.api('/api/effect', (data) => {
  try {
    const state = readState();
    if (data?.effect && VALID_EFFECTS.has(data.effect)) {
      state.particleEffect = data.effect;
    }
    if (data?.opacity !== undefined) {
      state.particleOpacity = clamp(data.opacity, 0.05, 1, 0.65);
    }
    writeState(state);
    for (const m of ['dark', 'light']) {
      writeSlot(m, readSlot(m));
    }
    return getCatalogResponse();
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}, 'GET');

app.api('/api/check-update', async () => {
  const currentVersion = getLocalVersion();
  try {
    const raw = (await fetchRepoFile('plugin/plugin.json')).toString('utf-8');
    const remoteMeta = JSON.parse(raw);
    const latestVersion = String(remoteMeta.version || currentVersion).replace(/^v/, '');
    return {
      ok: true,
      currentVersion,
      latestVersion,
      hasUpdate: isNewerVersion(latestVersion, currentVersion),
      releaseUrl: `https://github.com/${UPDATE_REPO}/releases`,
    };
  } catch (err) {
    return {
      ok: false,
      currentVersion,
      latestVersion: currentVersion,
      hasUpdate: false,
      error: String(err?.message || err),
    };
  }
}, 'GET');

app.api('/api/perform-update', async () => {
  try {
    const coreFiles = [
      ['plugin/plugin.json', join(STUDIO_DIR, 'plugin.json')],
      ['plugin/README.md', join(STUDIO_DIR, 'README.md')],
      ['plugin/assets/logo.png', join(ASSETS_DIR, 'logo.png')],
      ['plugin/sidecars/studio/main.mjs', join(__dirname, 'main.mjs')],
      ['plugin/sidecars/studio/index.html', join(__dirname, 'index.html')],
      ['plugin/sidecars/studio/fx-filter.jxa', join(__dirname, 'fx-filter.jxa')],
      ['plugin/sidecars/studio/sidecar.json', join(__dirname, 'sidecar.json')],
      ['plugin/assets/presets/presets.json', join(PRESETS_DIR, 'presets.json')],
      ['plugin/assets/effects/sakura.svg', join(EFFECTS_DIR, 'sakura.svg')],
      ['plugin/assets/effects/rain.svg', join(EFFECTS_DIR, 'rain.svg')],
      ['plugin/assets/effects/glow.svg', join(EFFECTS_DIR, 'glow.svg')],
      ['plugin/assets/effects/stars.svg', join(EFFECTS_DIR, 'stars.svg')],
      ['plugin/assets/effects/snow.svg', join(EFFECTS_DIR, 'snow.svg')],
    ];

    const downloads = [];
    for (const [remoteRel, localAbs] of coreFiles) {
      const buf = await fetchRepoFile(remoteRel);
      downloads.push([localAbs, buf]);
    }

    // Download any newly added preset images without touching user library/
    const presetsEntry = downloads.find(([p]) => p.endsWith('presets.json'));
    const newPresetsBuf = presetsEntry ? presetsEntry[1] : null;
    if (newPresetsBuf) try {
      const remotePresets = JSON.parse(newPresetsBuf.toString('utf-8'));
      const imgNames = new Set();
      for (const p of remotePresets) {
        if (p.file) imgNames.add(p.file);
        if (p.lightFile) imgNames.add(p.lightFile);
      }
      for (const name of imgNames) {
        if (!SAFE_NAME_RE.test(name)) continue;
        const dest = join(PRESETS_DIR, name);
        if (!existsSync(dest)) {
          const imgBuf = await fetchRepoFile(`plugin/assets/presets/${name}`);
          writeFileSync(dest, imgBuf);
        }
      }
    } catch {}

    for (const [localAbs, buf] of downloads) {
      writeFileSync(localAbs, buf);
    }

    const updatedTo = getLocalVersion();
    // Restart sidecar cleanly after response flushes (restart_policy: always)
    setTimeout(() => process.exit(0), 450);
    return { ok: true, updatedTo, restarting: true };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}, 'POST');

app.run();
