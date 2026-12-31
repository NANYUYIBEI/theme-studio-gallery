-- Themes table (status: 'pending' | 'approved' | 'rejected' | 'taken_down')
CREATE TABLE IF NOT EXISTS themes (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT 'Anonymous',
  category TEXT NOT NULL DEFAULT '二次元',
  mode TEXT NOT NULL DEFAULT 'dark',
  primary_color TEXT NOT NULL DEFAULT '#A98BFF',
  background_color TEXT NOT NULL DEFAULT '#141318',
  r2_key TEXT NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'image/jpeg',
  light_r2_key TEXT NOT NULL DEFAULT '',
  light_content_type TEXT NOT NULL DEFAULT '',
  downloads INTEGER NOT NULL DEFAULT 0,
  likes INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  agreed_terms INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_themes_status_created ON themes(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_themes_category ON themes(category);

-- DMCA / copyright takedown & abuse reports
CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  theme_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  contact TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status, created_at DESC);
