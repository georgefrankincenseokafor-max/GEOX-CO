require("dotenv").config();
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const Database = require("better-sqlite3");

const app = express();
const db = new Database(process.env.DATABASE_PATH || path.join(__dirname, "geox.db"));
db.exec(fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8"));

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY || "";

app.use(helmet());
app.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 300, standardHeaders: true, legacyHeaders: false }));

function safeHttpUrl(raw) {
  if (!raw) return "";
  try {
    const u = new URL(String(raw));
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : "";
  } catch {
    return "";
  }
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const key = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${key}`;
}

function verifyPassword(password, stored) {
  const [salt, keyHex] = String(stored).split(":");
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, "hex");
  return derived.length === storedBuf.length && crypto.timingSafeEqual(derived, storedBuf);
}

function signToken(payloadObj) {
  const body = Buffer.from(JSON.stringify(payloadObj)).toString("base64url");
  const sig = crypto.createHmac("sha256", SESSION_SECRET).update(body).digest("base64url");
  return `${body}.${sig}`;
}

function parseToken(cookieHeader) {
  const match = String(cookieHeader || "").match(/(?:^|;\s*)geox_session=([^;]+)/);
  if (!match) return null;
  const [body, sig] = match[1].split(".");
  if (!body || !sig) return null;
  const expected = crypto.createHmac("sha256", SESSION_SECRET).update(body).digest("base64url");
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    return parsed.exp > Date.now() ? parsed : null;
  } catch {
    return null;
  }
}

function setSessionCookie(res, user) {
  const token = signToken({ uid: user.id, role: user.role, exp: Date.now() + 7 * 24 * 3600 * 1000 });
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Set-Cookie", `geox_session=${token}; HttpOnly; SameSite=Lax; Path=/${secure}`);
}

function notify(userId, eventType, message) {
  db.prepare("INSERT INTO notifications (user_id, event_type, message) VALUES (?, ?, ?)").run(
    userId,
    eventType,
    message
  );
}

function audit(actorId, action, targetType, targetId, detail = "") {
  db.prepare(
    "INSERT INTO audit_logs (actor_id, action, target_type, target_id, detail) VALUES (?, ?, ?, ?, ?)"
  ).run(actorId, action, targetType, targetId, detail);
}

function getSettingInt(key, fallback) {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(key);
  const n = Number(row ? row.value : fallback);
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : fallback;
}

const confirmDepositTx = db.transaction((reference, userId, amountKobo) => {
  const existing = db.prepare("SELECT id, status FROM wallet_transactions WHERE reference = ?").get(reference);
  if (existing && existing.status === "confirmed") return false;
  if (existing) {
    db.prepare("UPDATE wallet_transactions SET status = 'confirmed' WHERE id = ?").run(existing.id);
  } else {
    db.prepare(
      "INSERT INTO wallet_transactions (reference, user_id, kind, direction, amount_kobo, status, note) VALUES (?, ?, 'deposit', 'credit', ?, 'confirmed', 'Verified Paystack deposit')"
    ).run(reference, userId, amountKobo);
  }
  db.prepare("UPDATE wallet_accounts SET available_kobo = available_kobo + ? WHERE user_id = ?").run(
    amountKobo,
    userId
  );
  notify(userId, "payment_confirmed", `Deposit of ₦${(amountKobo / 100).toLocaleString("en-NG")} confirmed.`);
  return true;
});

app.post("/webhooks/paystack", express.raw({ type: "application/json" }), (req, res) => {
  if (!PAYSTACK_SECRET) return res.status(503).send("Paystack secret not configured");
  const expected = crypto.createHmac("sha512", PAYSTACK_SECRET).update(req.body).digest("hex");
  const signature = String(req.headers["x-paystack-signature"] || "");
  if (expected.length !== signature.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature))) {
    return res.status(401).send("Invalid webhook signature");
  }
  const event = JSON.parse(req.body.toString("utf8"));
  if (event.event === "charge.success" && event.data?.reference && Number(event.data.amount) > 0) {
    const userId = Number(event.data.metadata?.user_id);
    if (userId) confirmDepositTx(String(event.data.reference), userId, Math.trunc(Number(event.data.amount)));
  }
  res.sendStatus(200);
});

app.use(express.json({ limit: "256kb" }));

app.use((req, res, next) => {
  if (/\.(db|db-wal|db-shm|sql|env)$/i.test(req.path) || req.path === "/server.js") {
    return res.status(403).send("Forbidden");
  }
  next();
});

app.use(express.static(__dirname));

app.use((req, _res, next) => {
  const session = parseToken(req.headers.cookie);
  if (session) {
    const user = db.prepare("SELECT id, role, full_name, email, suspended FROM users WHERE id = ?").get(session.uid);
    if (user && !user.suspended) req.user = user;
  }
  next();
});

function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: "Authentication required" });
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: "Authentication required" });
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: "Insufficient permissions" });
    next();
  };
}

// Auth
app.post("/api/auth/register", (req, res) => {
  const { role, full_name, email, password } = req.body || {};
  const allowedRole = role === "client" || role === "freelancer" ? role : null;
  if (!allowedRole || !full_name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || "") || String(password || "").length < 8) {
    return res.status(400).json({ error: "Provide client/freelancer role, full name, valid email, and 8+ char password." });
  }
  const cleanEmail = String(email).trim().toLowerCase();
  try {
    const info = db
      .prepare("INSERT INTO users (role, full_name, email, password_hash) VALUES (?, ?, ?, ?)")
      .run(allowedRole, String(full_name).trim().slice(0, 100), cleanEmail, hashPassword(password));
    db.prepare("INSERT INTO wallet_accounts (user_id) VALUES (?)").run(info.lastInsertRowid);
    const user = { id: Number(info.lastInsertRowid), role: allowedRole, full_name: String(full_name).trim(), email: cleanEmail };
    setSessionCookie(res, user);
    res.status(201).json(user);
  } catch {
    res.status(409).json({ error: "Email already registered" });
  }
});

app.post("/api/auth/login", (req, res) => {
  const { email, password } = req.body || {};
  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(String(email || "").trim().toLowerCase());
  if (!user || user.suspended || !verifyPassword(String(password || ""), user.password_hash)) {
    return res.status(401).json({ error: "Invalid credentials or suspended account" });
  }
  setSessionCookie(res, user);
  res.json({ id: user.id, role: user.role, full_name: user.full_name, email: user.email });
});

app.post("/api/auth/logout", (_req, res) => {
  res.setHeader("Set-Cookie", "geox_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0");
  res.json({ ok: true });
});

app.get("/api/auth/me", (req, res) => {
  if (!req.user) return res.json({ user: null });
  const profile = db
    .prepare(
      "SELECT id, role, full_name, email, headline, bio, skills, avatar_url, experience_level, hourly_rate_kobo, availability, verified_status FROM users WHERE id = ?"
    )
    .get(req.user.id);
  const wallet = db.prepare("SELECT available_kobo, pending_kobo FROM wallet_accounts WHERE user_id = ?").get(req.user.id);
  res.json({ user: profile, wallet });
});

app.patch("/api/profile", requireAuth, (req, res) => {
  const { headline, bio, skills, avatar_url, experience_level, hourly_rate_kobo, availability, request_verification } = req.body || {};
  const exp = ["entry", "intermediate", "expert"].includes(experience_level) ? experience_level : "intermediate";
  const avail = ["available", "busy", "unavailable"].includes(availability) ? availability : "available";
  const rate = Math.max(0, Math.trunc(Number(hourly_rate_kobo) || 0));
  db.prepare(
    "UPDATE users SET headline = ?, bio = ?, skills = ?, avatar_url = ?, experience_level = ?, hourly_rate_kobo = ?, availability = ?, verified_status = CASE WHEN ? = 1 AND verified_status = 'unverified' THEN 'pending' ELSE verified_status END WHERE id = ?"
  ).run(
    String(headline || "").slice(0, 140),
    String(bio || "").slice(0, 1500),
    String(skills || "").slice(0, 400),
    safeHttpUrl(avatar_url),
    exp,
    rate,
    avail,
    request_verification ? 1 : 0,
    req.user.id
  );
  res.json({ ok: true });
});

// Categories & discovery
app.get("/api/categories", (_req, res) => {
  res.json(db.prepare("SELECT * FROM categories WHERE enabled = 1 ORDER BY id ASC").all());
});

app.get("/api/freelancers", (req, res) => {
  const q = `%${String(req.query.q || "").trim()}%`;
  const sort = req.query.sort === "price" ? "u.hourly_rate_kobo ASC" : req.query.sort === "rating" ? "avg_rating DESC" : "u.id DESC";
  const rows = db
    .prepare(
      `SELECT u.id, u.full_name, u.headline, u.skills, u.experience_level, u.hourly_rate_kobo, u.availability, u.verified_status,
COALESCE(AVG((r.quality_score + r.communication_score + r.professionalism_score + r.timeliness_score) / 4.0), 0) AS avg_rating,
COUNT(r.id) AS review_count
FROM users u
LEFT JOIN reviews r ON r.reviewee_id = u.id
WHERE u.role = 'freelancer' AND u.suspended = 0
AND (u.full_name LIKE ? OR u.skills LIKE ? OR u.headline LIKE ?)
GROUP BY u.id
ORDER BY ${sort}
LIMIT 30`
)
.all(q, q, q);
res.json(rows);
});
// Jobs & proposals
app.get("/api/jobs", (req, res) => {
const q = %${String(req.query.q || "").trim()}%;
const categoryId = Number(req.query.category_id) || 0;
const page = Math.max(1, Number(req.query.page) || 1);
const offset = (page - 1) * 20;
const rows = db
.prepare(
SELECT j.*, c.name AS category_name, u.full_name AS client_name FROM jobs j JOIN categories c ON c.id = j.category_id JOIN users u ON u.id = j.client_id WHERE j.status = 'open' AND (? = 0 OR j.category_id = ?) AND (j.title LIKE ? OR j.description LIKE ? OR j.required_skills LIKE ?) ORDER BY j.id DESC LIMIT 20 OFFSET ?
)
.all(categoryId, categoryId, q, q, q, offset);
res.json(rows);
});
app.post("/api/jobs", requireRole("client"), (req, res) => {
const {
category_id,
title,
description,
required_skills,
budget_kobo,
payment_type,
delivery_date,
experience_level,
attachment_url,
freelancers_needed,
confirm_posting_fee
} = req.body || {};
const budget = Math.trunc(Number(budget_kobo));
const fee = getSettingInt("job_posting_fee_kobo", 0);
if (fee > 0 && !confirm_posting_fee) {
return res.status(400).json({ error: Disclosed job posting fee of ₦${fee / 100} must be confirmed. });
}
if (!title || !description || !required_skills || budget <= 0 || !["fixed", "hourly"].includes(payment_type)) {
return res.status(400).json({ error: "Missing or invalid job fields" });
}
const createJobTx = db.transaction(() => {
if (fee > 0) {
const w = db.prepare("SELECT available_kobo FROM wallet_accounts WHERE user_id = ?").get(req.user.id);
if (!w || w.available_kobo < fee) throw new Error("INSUFFICIENT_BALANCE");
db.prepare("UPDATE wallet_accounts SET available_kobo = available_kobo - ? WHERE user_id = ?").run(fee, req.user.id);
db.prepare(
"INSERT INTO wallet_transactions (reference, user_id, kind, direction, amount_kobo, status, note) VALUES (?, ?, 'posting_fee', 'debit', ?, 'confirmed', 'Disclosed job posting fee')"
).run(POST-${Date.now()}-${req.user.id}, req.user.id, fee);
}
return db
.prepare(
"INSERT INTO jobs (client_id, category_id, title, description, required_skills, budget_kobo, payment_type, delivery_date, experience_level, attachment_url, freelancers_needed, posting_fee_kobo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
)
.run(
req.user.id,
Number(category_id),
String(title).trim().slice(0, 140),
String(description).trim().slice(0, 4000),
String(required_skills).trim().slice(0, 400),
budget,
payment_type,
String(delivery_date || "").slice(0, 20),
["entry", "intermediate", "expert"].includes(experience_level) ? experience_level : "intermediate",
safeHttpUrl(attachment_url),
Math.max(1, Math.trunc(Number(freelancers_needed) || 1)),
fee
);
});
try {
const info = createJobTx();
res.status(201).json({ id: Number(info.lastInsertRowid), posting_fee_kobo: fee });
} catch (err) {
res.status(400).json({
error: err.message === "INSUFFICIENT_BALANCE" ? "Insufficient wallet balance for posting fee" : "Could not create job"
});
}
});
app.post("/api/jobs/:id/proposals", requireRole("freelancer"), (req, res) => {
const job = db.prepare("SELECT * FROM jobs WHERE id = ? AND status = 'open'").get(Number(req.params.id));
if (!job) return res.status(404).json({ error: "Open job not found" });
const { intro, proposed_kobo, estimated_days, experience_summary, portfolio_links, cover_letter } = req.body || {};
const amount = Math.trunc(Number(proposed_kobo));
if (!intro || amount <= 0 || !cover_letter) {
return res.status(400).json({ error: "Intro, positive proposed price, and cover letter are required" });
}
try {
const info = db
.prepare(
"INSERT INTO proposals (job_id, freelancer_id, intro, proposed_kobo, estimated_days, experience_summary, portfolio_links, cover_letter) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
)
.run(
job.id,
req.user.id,
String(intro).slice(0, 400),
amount,
Math.max(1, Math.trunc(Number(estimated_days) || 1)),
String(experience_summary || "").slice(0, 1000),
String(portfolio_links || "").slice(0, 500),
String(cover_letter).slice(0, 3000)
);
notify(job.client_id, "new_proposal", New proposal received for "${job.title}".);
res.status(201).json({ id: Number(info.lastInsertRowid) });
} catch {
res.status(409).json({ error: "You have already applied to this job" });
}
});
app.post("/api/proposals/:id/accept", requireRole("client"), (req, res) => {
const prop = db
.prepare("SELECT p.*, j.client_id, j.title FROM proposals p JOIN jobs j ON j.id = p.job_id WHERE p.id = ?")
.get(Number(req.params.id));
if (!prop || prop.client_id !== req.user.id) return res.status(404).json({ error: "Proposal not found" });
const acceptTx = db.transaction(() => {
db.prepare("UPDATE proposals SET status = 'accepted' WHERE id = ?").run(prop.id);
db.prepare("UPDATE jobs SET status = 'in_progress' WHERE id = ?").run(prop.job_id);
const info = db
.prepare("INSERT INTO projects (source_type, source_id, title, client_id, freelancer_id, amount_kobo) VALUES ('job', ?, ?, ?, ?, ?)")
.run(prop.job_id, prop.title, prop.client_id, prop.freelancer_id, prop.proposed_kobo);
notify(prop.freelancer_id, "proposal_accepted", Your proposal for "${prop.title}" was accepted.);
return Number(info.lastInsertRowid);
});
res.status(201).json({ project_id: acceptTx() });
});
// Services (Basic / Standard / Premium)
app.get("/api/services", (req, res) => {
const categoryId = Number(req.query.category_id) || 0;
const rows = db
.prepare(
SELECT s.*, c.name AS category_name, u.full_name AS freelancer_name FROM services s JOIN categories c ON c.id = s.category_id JOIN users u ON u.id = s.freelancer_id WHERE s.active = 1 AND (? = 0 OR s.category_id = ?) ORDER BY s.id DESC LIMIT 30
)
.all(categoryId, categoryId);
res.json(rows);
});
app.post("/api/services", requireRole("freelancer"), (req, res) => {
const b = req.body || {};
const info = db
.prepare(
INSERT INTO services (freelancer_id, category_id, title, description, cover_image_url, revision_policy, portfolio_links, basic_price_kobo, basic_days, standard_price_kobo, standard_days, premium_price_kobo, premium_days) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
)
.run(
req.user.id,
Number(b.category_id),
String(b.title || "").slice(0, 140),
String(b.description || "").slice(0, 3000),
safeHttpUrl(b.cover_image_url),
String(b.revision_policy || "2 revisions included").slice(0, 300),
String(b.portfolio_links || "").slice(0, 500),
Math.trunc(Number(b.basic_price_kobo)),
Math.max(1, Math.trunc(Number(b.basic_days) || 1)),
Math.trunc(Number(b.standard_price_kobo)),
Math.max(1, Math.trunc(Number(b.standard_days) || 3)),
Math.trunc(Number(b.premium_price_kobo)),
Math.max(1, Math.trunc(Number(b.premium_days) || 7))
);
res.status(201).json({ id: Number(info.lastInsertRowid) });
});
app.post("/api/services/:id/order", requireRole("client"), (req, res) => {
const svc = db.prepare("SELECT * FROM services WHERE id = ? AND active = 1").get(Number(req.params.id));
if (!svc) return res.status(404).json({ error: "Service not found" });
const tier = ["basic", "standard", "premium"].includes(req.body?.tier) ? req.body.tier : "basic";
const price = svc[${tier}_price_kobo];
const info = db
.prepare("INSERT INTO projects (source_type, source_id, title, client_id, freelancer_id, amount_kobo) VALUES ('service', ?, ?, ?, ?, ?)")
.run(svc.id, ${svc.title} (${tier}), req.user.id, svc.freelancer_id, price);
res.status(201).json({ project_id: Number(info.lastInsertRowid), amount_kobo: price });
});
// Wallet deposit verification (server-side Paystack verify call)
app.post("/api/wallet/verify-deposit", requireRole("client"), async (req, res) => {
const reference = String(req.body?.reference || "").trim();
if (!reference || !PAYSTACK_SECRET) {
return res.status(400).json({ error: "Reference and configured PAYSTACK_SECRET_KEY are required." });
}
const resp = await fetch(
https://paystack.co{encodeURIComponent(reference)},
{ headers: { Authorization: Bearer ${PAYSTACK_SECRET} } }
);
const data = await resp.json();
if (!resp.ok || data?.data?.status !== "success") {
return res.status(400).json({ error: "Payment provider did not confirm this transaction." });
}
confirmDepositTx(reference, req.user.id, Math.trunc(Number(data.data.amount)));
res.json({ verified: true, amount_kobo: Math.trunc(Number(data.data.amount)) });
});
// Project-held funds, submission, explicit client approval (10% commission split)
const releaseProjectTx = db.transaction((projectId, actorId) => {
const project = db.prepare("SELECT * FROM projects WHERE id = ?").get(projectId);
if (!project || !["submitted", "disputed"].includes(project.status)) {
throw new Error("INVALID_STATE");
}
const bps = getSettingInt("commission_bps", 1000);
const commission = Math.round((project.amount_kobo * bps) / 10000);
const net = project.amount_kobo - commission;
db.prepare(
"UPDATE projects SET status = 'completed', commission_kobo = ?, freelancer_net_kobo = ?, completed_at = datetime('now') WHERE id = ?"
).run(commission, net, project.id);
db.prepare("UPDATE wallet_accounts SET pending_kobo = pending_kobo - ? WHERE user_id = ?").run(
project.amount_kobo,
project.client_id
);
db.prepare("UPDATE wallet_accounts SET available_kobo = available_kobo + ? WHERE user_id = ?").run(
net,
project.freelancer_id
);
const stamp = ${project.id}-${Date.now()};
db.prepare(
"INSERT INTO wallet_transactions (reference, user_id, project_id, kind, direction, amount_kobo, status, note) VALUES (?, ?, ?, 'project_release', 'credit', ?, 'confirmed', 'Completed project earnings after platform commission')"
).run(REL-${stamp}, project.freelancer_id, project.id, net);
db.prepare(
"INSERT INTO wallet_transactions (reference, user_id, project_id, kind, direction, amount_kobo, status, note) VALUES (?, ?, ?, 'commission', 'debit', ?, 'confirmed', 'GEO X platform commission')"
).run(COM-${stamp}, project.freelancer_id, project.id, commission);
audit(actorId, "project_funds_released", "project", project.id, commission_kobo=${commission});
notify(project.freelancer_id, "project_completed", Approved: ₦${(net / 100).toLocaleString("en-NG")} released.);
return { commission_kobo: commission, freelancer_net_kobo: net };
});
app.post("/api/projects/:id/fund", requireRole("client"), (req, res) => {
const fundTx = db.transaction(() => {
const p = db.prepare("SELECT * FROM projects WHERE id = ? AND client_id = ?").get(Number(req.params.id), req.user.id);
if (!p || p.status !== "unfunded") throw new Error("Project cannot be funded");
const w = db.prepare("SELECT available_kobo FROM wallet_accounts WHERE user_id = ?").get(req.user.id);
if (!w || w.available_kobo < p.amount_kobo) throw new Error("Insufficient available wallet balance");
db.prepare("UPDATE wallet_accounts SET available_kobo = available_kobo - ?, pending_kobo = pending_kobo + ? WHERE user_id = ?").run(
p.amount_kobo,
p.amount_kobo,
req.user.id
);
db.prepare("UPDATE projects SET status = 'held' WHERE id = ?").run(p.id);
db.prepare(
"INSERT INTO wallet_transactions (reference, user_id, project_id, kind, direction, amount_kobo, status, note) VALUES (?, ?, ?, 'project_hold', 'debit', ?, 'confirmed', 'Project-held funds locked')"
).run(HOLD-${p.id}-${Date.now()}, req.user.id, p.id, p.amount_kobo);
notify(p.freelancer_id, "milestone_funded", Project "${p.title}" is now funded.);
});
try {
fundTx();
res.json({ status: "held" });
} catch (err) {
res.status(400).json({ error: err.message });
}
});
app.post("/api/projects/:id/submit", requireRole("freelancer"), (req, res) => {
const p = db.prepare("SELECT * FROM projects WHERE id = ? AND freelancer_id = ?").get(Number(req.params.id), req.user.id);
if (!p || !["held", "revision_requested"].includes(p.status)) {
return res.status(400).json({ error: "Project must be funded before submitting work" });
}
db.prepare("UPDATE projects SET status = 'submitted', submission_note = ?, submission_url = ? WHERE id = ?").run(
String(req.body?.note || "").slice(0, 2000),
safeHttpUrl(req.body?.url),
p.id
);
notify(p.client_id, "project_submitted", Work submitted for "${p.title}". Please review and approve.);
res.json({ status: "submitted" });
});
app.post("/api/projects/:id/approve", requireRole("client"), (req, res) => {
const p = db.prepare("SELECT * FROM projects WHERE id = ? AND client_id = ?").get(Number(req.params.id), req.user.id);
if (!p) return res.status(404).json({ error: "Project not found" });
try {
res.json(releaseProjectTx(p.id, req.user.id));
} catch {
res.status(400).json({ error: "Project must be submitted before approval" });
}
});
app.post("/api/projects/:id/dispute", requireAuth, (req, res) => {
const p = db.prepare("SELECT * FROM projects WHERE id = ?").get(Number(req.params.id));
if (!p || (p.client_id !== req.user.id && p.freelancer_id !== req.user.id)) {
return res.status(403).json({ error: "Not authorized for this project" });
}
if (!["held", "submitted", "revision_requested"].includes(p.status)) {
return res.status(400).json({ error: "Project cannot be disputed in its current state" });
}
db.prepare("UPDATE projects SET status = 'disputed' WHERE id = ?").run(p.id);
db.prepare("INSERT OR IGNORE INTO disputes (project_id, opened_by, reason) VALUES (?, ?, ?)").run(
p.id,
req.user.id,
String(req.body?.reason || "Dispute opened").slice(0, 1000)
);
res.status(201).json({ status: "disputed" });
});
// Project-scoped messaging & verified reviews
app.get("/api/projects/:id/messages", requireAuth, (req, res) => {
const p = db.prepare("SELECT client_id, freelancer_id FROM projects WHERE id = ?").get(Number(req.params.id));
if (!p || (p.client_id !== req.user.id && p.freelancer_id !== req.user.id && req.user.role !== "admin")) {
return res.status(403).json({ error: "Unauthorized conversation" });
}
db.prepare("UPDATE messages SET read_at = datetime('now') WHERE project_id = ? AND sender_id != ? AND read_at IS NULL").run(
Number(req.params.id),
req.user.id
);
res.json(db.prepare("SELECT * FROM messages WHERE project_id = ? ORDER BY id ASC").all(Number(req.params.id)));
});
app.post("/api/projects/:id/messages", requireAuth, (req, res) => {
const p = db.prepare("SELECT client_id, freelancer_id FROM projects WHERE id = ?").get(Number(req.params.id));
if (!p || (p.client_id !== req.user.id && p.freelancer_id !== req.user.id)) {
return res.status(403).json({ error: "Unauthorized conversation" });
}
const body = String(req.body?.body || "").trim().slice(0, 2000);
if (!body) return res.status(400).json({ error: "Message body required" });
const info = db
.prepare("INSERT INTO messages (project_id, sender_id, body, attachment_url) VALUES (?, ?, ?, ?)")
.run(Number(req.params.id), req.user.id, body, safeHttpUrl(req.body?.attachment_url));
const recipient = p.client_id === req.user.id ? p.freelancer_id : p.client_id;
notify(recipient, "new_message", "You have a new project message.");
res.status(201).json({ id: Number(info.lastInsertRowid) });
});
app.post("/api/projects/:id/reviews", requireAuth, (req, res) => {
const p = db.prepare("SELECT * FROM projects WHERE id = ? AND status = 'completed'").get(Number(req.params.id));
if (!p || (p.client_id !== req.user.id && p.freelancer_id !== req.user.id)) {
return res.status(403).json({ error: "Only participants of a completed project can leave a review" });
}
const reviewee = p.client_id === req.user.id ? p.freelancer_id : p.client_id;
const s = req.body || {};
try {
db.prepare(
"INSERT INTO reviews (project_id, reviewer_id, reviewee_id, quality_score, communication_score, professionalism_score, timeliness_score, comment) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
).run(
p.id,
req.user.id,
reviewee,
Number(s.quality_score),
Number(s.communication_score),
Number(s.professionalism_score),
Number(s.timeliness_score),
String(s.comment || "").slice(0, 1000)
);
notify(reviewee, "new_review", New verified review received for "${p.title}".);
res.status(201).json({ ok: true });
} catch {
res.status(409).json({ error: "Review already submitted for this project" });
}
});
// Withdrawals & notifications
app.post("/api/withdrawals", requireRole("freelancer"), (req, res) => {
const { amount_kobo, bank_name, account_number, account_name } = req.body || {};
const amount = Math.trunc(Number(amount_kobo));
if (amount <= 0 || !bank_name || !/^\d{10}$/.test(String(account_number || "")) || !account_name) {
return res.status(400).json({ error: "Provide valid amount, bank name, 10-digit account number, and account name" });
}
const wdTx = db.transaction(() => {
const w = db.prepare("SELECT available_kobo FROM wallet_accounts WHERE user_id = ?").get(req.user.id);
if (!w || w.available_kobo < amount) throw new Error("Insufficient available earnings");
const ref = WD-${req.user.id}-${Date.now()};
db.prepare("UPDATE wallet_accounts SET available_kobo = available_kobo - ? WHERE user_id = ?").run(amount, req.user.id);
db.prepare("INSERT INTO withdrawals (freelancer_id, amount_kobo, bank_name, account_number, account_name, reference) VALUES (?, ?, ?, ?, ?, ?)").run(
req.user.id,
amount,
String(bank_name).slice(0, 80),
String(account_number),
String(account_name).slice(0, 100),
ref
);
db.prepare(
"INSERT INTO wallet_transactions (reference, user_id, kind, direction, amount_kobo, status, note) VALUES (?, ?, 'withdrawal_request', 'debit', ?, 'pending', 'Freelancer withdrawal queued')"
).run(ref, req.user.id, amount);
});
try {
wdTx();
res.status(201).json({ status: "pending" });
} catch (err) {
res.status(400).json({ error: err.message });
}
});
app.get("/api/notifications", requireAuth, (req, res) => {
res.json(db.prepare("SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 40").all(req.user.id));
});
// Admin control center & CSV report export
app.get("/api/admin/overview", requireRole("admin"), (_req, res) => {
res.json({
users: db.prepare("SELECT COUNT() AS n FROM users").get().n,
freelancers: db.prepare("SELECT COUNT() AS n FROM users WHERE role = 'freelancer' AND suspended = 0").get().n,
clients: db.prepare("SELECT COUNT() AS n FROM users WHERE role = 'client' AND suspended = 0").get().n,
jobs: db.prepare("SELECT COUNT() AS n FROM jobs").get().n,
active_projects: db.prepare("SELECT COUNT() AS n FROM projects WHERE status IN ('held', 'submitted', 'revision_requested', 'disputed')").get().n,
completed_projects: db.prepare("SELECT COUNT() AS n FROM projects WHERE status = 'completed'").get().n,
total_commission_kobo: db.prepare("SELECT COALESCE(SUM(amount_kobo), 0) AS n FROM wallet_transactions WHERE kind = 'commission' AND status = 'confirmed'").get().n,
daily_commission_kobo: db.prepare("SELECT COALESCE(SUM(amount_kobo), 0) AS n FROM wallet_transactions WHERE kind = 'commission' AND created_at >= date('now')").get().n,
weekly_commission_kobo: db.prepare("SELECT COALESCE(SUM(amount_kobo), 0) AS n FROM wallet_transactions WHERE kind = 'commission' AND created_at >= datetime('now', '-7 days')").get().n,
monthly_commission_kobo: db.prepare("SELECT COALESCE(SUM(amount_kobo), 0) AS n FROM wallet_transactions WHERE kind = 'commission' AND created_at >= datetime('now', '-30 days')").get().n,
pending_withdrawals: db.prepare("SELECT COUNT() AS n FROM withdrawals WHERE status = 'pending'").get().n,
open_disputes: db.prepare("SELECT COUNT() AS n FROM disputes WHERE status = 'open'").get().n,
pending_verifications: db.prepare("SELECT COUNT(*) AS n FROM users WHERE verified_status = 'pending'").get().n
});
});
app.get("/api/admin/reports/transactions.csv", requireRole("admin"), (_req, res) => {
const rows = db.prepare("SELECT reference, user_id, project_id, kind, direction, amount_kobo, status, created_at FROM wallet_transactions ORDER BY id DESC").all();
const lines = ["reference,user_id,project_id,kind,direction,amount_kobo,status,created_at"];
for (const r of rows) {
lines.push([r.reference, r.user_id, r.project_id ?? "", r.kind, r.direction, r.amount_kobo, r.status, r.created_at].join(","));
}
res.setHeader("Content-Type", "text/csv; charset=utf-8");
res.setHeader("Content-Disposition", 'attachment; filename="geox-transactions.csv"');
res.send(lines.join("\n"));
});
app.listen(Number(process.env.PORT) || 3000, () => {
console.log(GEO X marketplace listening on http://localhost:${Number(process.env.PORT) || 3000});
});