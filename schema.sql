PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO settings (key, value) VALUES
  ('commission_bps', '1000'),
  ('job_posting_fee_kobo', '0'),
  ('announcement', '');

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role TEXT NOT NULL CHECK (role IN ('client', 'freelancer', 'admin')),
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  headline TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  skills TEXT NOT NULL DEFAULT '',
  avatar_url TEXT NOT NULL DEFAULT '',
  experience_level TEXT NOT NULL DEFAULT 'intermediate' CHECK (experience_level IN ('entry', 'intermediate', 'expert')),
  hourly_rate_kobo INTEGER NOT NULL DEFAULT 0,
  availability TEXT NOT NULL DEFAULT 'available' CHECK (availability IN ('available', 'busy', 'unavailable')),
  verified_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verified_status IN ('unverified', 'pending', 'verified', 'rejected')),
  suspended INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS portfolios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  freelancer_id INTEGER NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  sample_url TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  enabled INTEGER NOT NULL DEFAULT 1
);

INSERT OR IGNORE INTO categories (name, slug) VALUES
  ('Web Development', 'web-development'),
  ('Mobile App Development', 'mobile-app-development'),
  ('Graphics Design', 'graphics-design'),
  ('Logo and Branding', 'logo-and-branding'),
  ('UI/UX Design', 'ui-ux-design'),
  ('Video Editing', 'video-editing'),
  ('Animation and Motion Graphics', 'animation-and-motion-graphics'),
  ('Content Writing', 'content-writing'),
  ('Copywriting', 'copywriting'),
  ('Digital Marketing', 'digital-marketing'),
  ('Social Media Management', 'social-media-management'),
  ('SEO Services', 'seo-services'),
  ('Data Entry', 'data-entry'),
  ('Virtual Assistance', 'virtual-assistance'),
  ('Programming and Software Development', 'programming-and-software-development'),
  ('Database Management', 'database-management'),
  ('Cybersecurity Education and Consulting', 'cybersecurity-education-and-consulting'),
  ('AI and Automation Services', 'ai-and-automation-services'),
  ('Business Consulting', 'business-consulting'),
  ('Presentation Design', 'presentation-design'),
  ('Photography and Editing', 'photography-and-editing'),
  ('E-commerce Development', 'e-commerce-development'),
  ('Academic and Educational Support', 'academic-and-educational-support');

CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id INTEGER NOT NULL REFERENCES users(id),
  category_id INTEGER NOT NULL REFERENCES categories(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  required_skills TEXT NOT NULL,
  budget_kobo INTEGER NOT NULL CHECK (budget_kobo > 0),
  payment_type TEXT NOT NULL CHECK (payment_type IN ('fixed', 'hourly')),
  delivery_date TEXT NOT NULL,
  experience_level TEXT NOT NULL CHECK (experience_level IN ('entry', 'intermediate', 'expert')),
  attachment_url TEXT NOT NULL DEFAULT '',
  freelancers_needed INTEGER NOT NULL DEFAULT 1 CHECK (freelancers_needed >= 1),
  posting_fee_kobo INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'closed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS job_bookmarks (
  user_id INTEGER NOT NULL REFERENCES users(id),
  job_id INTEGER NOT NULL REFERENCES jobs(id),
  PRIMARY KEY (user_id, job_id)
);

CREATE TABLE IF NOT EXISTS proposals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id INTEGER NOT NULL REFERENCES jobs(id),
  freelancer_id INTEGER NOT NULL REFERENCES users(id),
  intro TEXT NOT NULL,
  proposed_kobo INTEGER NOT NULL CHECK (proposed_kobo > 0),
  estimated_days INTEGER NOT NULL CHECK (estimated_days >= 1),
  experience_summary TEXT NOT NULL,
  portfolio_links TEXT NOT NULL DEFAULT '',
  cover_letter TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'clarification', 'accepted', 'rejected')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (job_id, freelancer_id)
);

CREATE TABLE IF NOT EXISTS services (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  freelancer_id INTEGER NOT NULL REFERENCES users(id),
  category_id INTEGER NOT NULL REFERENCES categories(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  cover_image_url TEXT NOT NULL DEFAULT '',
  revision_policy TEXT NOT NULL,
  portfolio_links TEXT NOT NULL DEFAULT '',
  basic_price_kobo INTEGER NOT NULL CHECK (basic_price_kobo > 0),
  basic_days INTEGER NOT NULL CHECK (basic_days >= 1),
  standard_price_kobo INTEGER NOT NULL CHECK (standard_price_kobo > 0),
  standard_days INTEGER NOT NULL CHECK (standard_days >= 1),
  premium_price_kobo INTEGER NOT NULL CHECK (premium_price_kobo > 0),
  premium_days INTEGER NOT NULL CHECK (premium_days >= 1),
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_type TEXT NOT NULL CHECK (source_type IN ('job', 'service')),
  source_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  client_id INTEGER NOT NULL REFERENCES users(id),
  freelancer_id INTEGER NOT NULL REFERENCES users(id),
  amount_kobo INTEGER NOT NULL CHECK (amount_kobo > 0),
  commission_kobo INTEGER NOT NULL DEFAULT 0,
  freelancer_net_kobo INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'unfunded' CHECK (
    status IN ('unfunded', 'held', 'submitted', 'revision_requested', 'disputed', 'completed', 'refunded')
  ),
  submission_note TEXT NOT NULL DEFAULT '',
  submission_url TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS milestones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  title TEXT NOT NULL,
  amount_kobo INTEGER NOT NULL CHECK (amount_kobo > 0),
  due_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'submitted', 'approved'))
);

CREATE TABLE IF NOT EXISTS wallet_accounts (
  user_id INTEGER PRIMARY KEY REFERENCES users(id),
  available_kobo INTEGER NOT NULL DEFAULT 0 CHECK (available_kobo >= 0),
  pending_kobo INTEGER NOT NULL DEFAULT 0 CHECK (pending_kobo >= 0)
);

CREATE TABLE IF NOT EXISTS wallet_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reference TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  project_id INTEGER REFERENCES projects(id),
  kind TEXT NOT NULL CHECK (
    kind IN ('deposit', 'project_hold', 'project_release', 'commission', 'refund', 'withdrawal_request', 'withdrawal_paid', 'posting_fee')
  ),
  direction TEXT NOT NULL CHECK (direction IN ('credit', 'debit')),
  amount_kobo INTEGER NOT NULL CHECK (amount_kobo > 0),
  status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'rejected')),
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS withdrawals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  freelancer_id INTEGER NOT NULL REFERENCES users(id),
  amount_kobo INTEGER NOT NULL CHECK (amount_kobo > 0),
  bank_name TEXT NOT NULL,
  account_number TEXT NOT NULL,
  account_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'rejected')),
  reference TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS disputes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL UNIQUE REFERENCES projects(id),
  opened_by INTEGER NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved_release', 'resolved_refund')),
  resolution_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  sender_id INTEGER NOT NULL REFERENCES users(id),
  body TEXT NOT NULL,
  attachment_url TEXT NOT NULL DEFAULT '',
  read_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  reviewer_id INTEGER NOT NULL REFERENCES users(id),
  reviewee_id INTEGER NOT NULL REFERENCES users(id),
  quality_score INTEGER NOT NULL CHECK (quality_score BETWEEN 1 AND 5),
  communication_score INTEGER NOT NULL CHECK (communication_score BETWEEN 1 AND 5),
  professionalism_score INTEGER NOT NULL CHECK (professionalism_score BETWEEN 1 AND 5),
  timeliness_score INTEGER NOT NULL CHECK (timeliness_score BETWEEN 1 AND 5),
  comment TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (project_id, reviewer_id)
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  event_type TEXT NOT NULL,
  message TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id INTEGER NOT NULL REFERENCES users(id),
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id INTEGER,
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_jobs_cat_status ON jobs(category_id, status);
CREATE INDEX IF NOT EXISTS idx_services_cat_active ON services(category_id, active);
CREATE INDEX IF NOT EXISTS idx_projects_parties ON projects(client_id, freelancer_id, status);
CREATE INDEX IF NOT EXISTS idx_tx_user_kind ON wallet_transactions(user_id, kind, status);
CREATE INDEX IF NOT EXISTS idx_messages_project ON messages(project_id, id);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);
