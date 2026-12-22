const express = require("express");
const { google } = require("googleapis");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");

const app = express();
app.use(express.json({ limit: "1mb" }));

const COOKIE = "orgsol_session";
const SHEETS = {
  Users: ["id","name","email","passwordHash","role","active","createdAt"],
  Candidates: ["id","name","phone","email","location","experience","skills","resumeUrl","status","assignedTo","notes","createdAt","updatedAt"],
  Clients: ["id","company","contactName","phone","email","location","notes","createdAt"],
  Jobs: ["id","clientId","title","location","salary","vacancies","status","description","createdAt"],
  Tasks: ["id","title","description","assignedTo","dueDate","priority","status","createdBy","createdAt","updatedAt"],
  Followups: ["id","candidateId","dueAt","outcome","notes","assignedTo","status","createdAt"],
  Submissions: ["id","candidateId","jobId","submittedAt","status","notes","createdBy"]
};

let sheetsClient;
async function getSheets() {
  if (sheetsClient) return sheetsClient;
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw || !process.env.GOOGLE_SHEET_ID) throw new Error("Google Sheets environment variables are missing.");
  const credentials = JSON.parse(raw);
  const auth = new google.auth.GoogleAuth({
    credentials,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"]
  });
  sheetsClient = google.sheets({ version: "v4", auth });
  return sheetsClient;
}
const spreadsheetId = () => process.env.GOOGLE_SHEET_ID;

async function readRows(tab) {
  const sheets = await getSheets();
  const result = await sheets.spreadsheets.values.get({
    spreadsheetId: spreadsheetId(), range: `${tab}!A:Z`
  });
  const values = result.data.values || [];
  if (!values.length) return [];
  const headers = values[0];
  return values.slice(1).filter(r => r.some(v => v !== "")).map(row =>
    Object.fromEntries(headers.map((h, i) => [h, row[i] || ""]))
  );
}
async function appendRow(tab, obj) {
  const sheets = await getSheets();
  const headers = SHEETS[tab];
  await sheets.spreadsheets.values.append({
    spreadsheetId: spreadsheetId(),
    range: `${tab}!A:${String.fromCharCode(64 + headers.length)}`,
    valueInputOption: "USER_ENTERED",
    insertDataOption: "INSERT_ROWS",
    requestBody: { values: [headers.map(h => obj[h] == null ? "" : String(obj[h]))] }
  });
}
async function updateRow(tab, id, patch) {
  const sheets = await getSheets();
  const rows = await readRows(tab);
  const index = rows.findIndex(r => r.id === id);
  if (index < 0) return null;
  const headers = SHEETS[tab];
  const updated = { ...rows[index], ...patch, id };
  const rowNumber = index + 2;
  const endCol = String.fromCharCode(64 + headers.length);
  await sheets.spreadsheets.values.update({
    spreadsheetId: spreadsheetId(),
    range: `${tab}!A${rowNumber}:${endCol}${rowNumber}`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values: [headers.map(h => updated[h] == null ? "" : String(updated[h]))] }
  });
  return updated;
}
async function ensureTabs() {
  const sheets = await getSheets();
  const meta = await sheets.spreadsheets.get({ spreadsheetId: spreadsheetId() });
  const existing = new Set((meta.data.sheets || []).map(s => s.properties.title));
  const missing = Object.keys(SHEETS).filter(t => !existing.has(t));
  if (missing.length) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: spreadsheetId(),
      requestBody: { requests: missing.map(title => ({ addSheet: { properties: { title } } })) }
    });
  }
  for (const [tab, headers] of Object.entries(SHEETS)) {
    const current = await sheets.spreadsheets.values.get({
      spreadsheetId: spreadsheetId(), range: `${tab}!1:1`
    }).catch(() => ({ data: { values: [] } }));
    if (!current.data.values || !current.data.values.length) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: spreadsheetId(), range: `${tab}!A1`,
        valueInputOption: "RAW", requestBody: { values: [headers] }
      });
    }
  }
}
function cookieOptions() {
  return {
    httpOnly: true, secure: process.env.NODE_ENV === "production",
    sameSite: "strict", path: "/", maxAge: 8 * 60 * 60 * 1000
  };
}
function setCookie(res, token) {
  res.setHeader("Set-Cookie", `${COOKIE}=${token}; HttpOnly; Path=/; SameSite=Strict; Max-Age=28800${process.env.NODE_ENV === "production" ? "; Secure" : ""}`);
}
function clearCookie(res) {
  res.setHeader("Set-Cookie", `${COOKIE}=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0${process.env.NODE_ENV === "production" ? "; Secure" : ""}`);
}
function makeToken(user) {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) throw new Error("JWT_SECRET must be at least 32 characters.");
  return jwt.sign({ id: user.id, email: user.email, role: user.role, name: user.name }, process.env.JWT_SECRET, { expiresIn: "8h" });
}
function auth(req, res, next) {
  try {
    const token = (req.headers.cookie || "").split(";").map(x => x.trim()).find(x => x.startsWith(COOKIE + "="))?.slice(COOKIE.length + 1);
    if (!token) return res.status(401).json({ error: "Please log in." });
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch { return res.status(401).json({ error: "Session expired. Please log in again." }); }
}
const adminOnly = (req, res, next) => req.user.role === "admin" ? next() : res.status(403).json({ error: "Admin permission required." });
const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();

app.get("/api/health", (req, res) => res.json({ ok: true, app: "OrgSol Recruitment System" }));

// Run once after configuring Google Sheets. Creates tabs and the first admin account.
app.post("/api/setup", async (req, res) => {
  try {
    if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD) return res.status(500).json({ error: "Set ADMIN_EMAIL and ADMIN_PASSWORD in environment variables first." });
    if (process.env.ADMIN_PASSWORD.length < 12) return res.status(400).json({ error: "ADMIN_PASSWORD must be at least 12 characters." });
    await ensureTabs();
    const users = await readRows("Users");
    if (users.length) return res.status(409).json({ error: "Setup already completed. Use the admin account to manage users." });
    const passwordHash = await bcrypt.hash(process.env.ADMIN_PASSWORD, 12);
    await appendRow("Users", { id: id(), name: "OrgSol Founder", email: process.env.ADMIN_EMAIL.toLowerCase(), passwordHash, role: "admin", active: "true", createdAt: now() });
    res.json({ ok: true, message: "Setup complete. Your admin account has been created." });
  } catch (e) { console.error(e); res.status(500).json({ error: e.message || "Setup failed." }); }
});

app.post("/api/login", async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    if (!email || !password) return res.status(400).json({ error: "Email and password are required." });
    const users = await readRows("Users");
    const user = users.find(u => String(u.email).toLowerCase() === email && String(u.active).toLowerCase() !== "false");
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) return res.status(401).json({ error: "Incorrect email or password." });
    setCookie(res, makeToken(user));
    res.json({ ok: true, user: { name: user.name, email: user.email, role: user.role } });
  } catch (e) { console.error(e); res.status(500).json({ error: "Login service error." }); }
});
app.post("/api/logout", (req, res) => { clearCookie(res); res.json({ ok: true }); });
app.get("/api/me", auth, (req, res) => res.json({ user: req.user }));

app.get("/api/data/:type", auth, async (req, res) => {
  try {
    const tab = req.params.type;
    if (!SHEETS[tab] || tab === "Users") return res.status(404).json({ error: "Unknown data type." });
    if (tab === "Clients" && req.user.role !== "admin") return res.status(403).json({ error: "Admin permission required." });
    let rows = await readRows(tab);
    if (req.user.role !== "admin") {
      if (tab === "Candidates" || tab === "Tasks" || tab === "Followups") rows = rows.filter(r => String(r.assignedTo).toLowerCase() === req.user.email.toLowerCase());
      else if (tab === "Jobs" || tab === "Submissions") rows = [];
    }
    res.json({ rows });
  } catch (e) { console.error(e); res.status(500).json({ error: "Could not load records." }); }
});

app.post("/api/data/:type", auth, async (req, res) => {
  try {
    const tab = req.params.type;
    if (!["Candidates","Clients","Jobs","Tasks","Followups","Submissions"].includes(tab)) return res.status(404).json({ error: "Unknown data type." });
    if (["Clients","Jobs","Tasks","Submissions"].includes(tab) && req.user.role !== "admin") return res.status(403).json({ error: "Admin permission required." });
    const body = req.body || {};
    const record = { ...body, id: id(), createdAt: now() };
    if (tab === "Candidates" && req.user.role !== "admin") record.assignedTo = req.user.email;
    if (tab === "Tasks") record.createdBy = req.user.email;
    if (tab === "Submissions") record.createdBy = req.user.email;
    if (tab === "Followups" && req.user.role !== "admin") record.assignedTo = req.user.email;
    await appendRow(tab, record);
    res.status(201).json({ row: record });
  } catch (e) { console.error(e); res.status(500).json({ error: "Could not save record." }); }
});

app.patch("/api/data/:type/:id", auth, async (req, res) => {
  try {
    const tab = req.params.type;
    if (!["Candidates","Clients","Jobs","Tasks","Followups","Submissions"].includes(tab)) return res.status(404).json({ error: "Unknown data type." });
    if (req.user.role !== "admin" && !["Candidates","Tasks","Followups"].includes(tab)) return res.status(403).json({ error: "Admin permission required." });
    const existing = (await readRows(tab)).find(r => r.id === req.params.id);
    if (!existing) return res.status(404).json({ error: "Record not found." });
    if (req.user.role !== "admin" && String(existing.assignedTo).toLowerCase() !== req.user.email.toLowerCase()) return res.status(403).json({ error: "This record is not assigned to you." });
    let patch = req.body || {};
    if (req.user.role !== "admin") {
      const allowed = tab === "Tasks" ? ["status"] : tab === "Candidates" ? ["status","notes","phone","email","location","experience","skills"] : ["outcome","notes","dueAt","status"];
      patch = Object.fromEntries(Object.entries(patch).filter(([k]) => allowed.includes(k)));
    }
    patch.updatedAt = now();
    const row = await updateRow(tab, req.params.id, patch);
    res.json({ row });
  } catch (e) { console.error(e); res.status(500).json({ error: "Could not update record." }); }
});

app.post("/api/team", auth, adminOnly, async (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    if (!name || !email || !password) return res.status(400).json({ error: "Name, email and temporary password are required." });
    if (String(password).length < 12) return res.status(400).json({ error: "Use a password of at least 12 characters." });
    const normalized = String(email).trim().toLowerCase();
    const users = await readRows("Users");
    if (users.some(u => u.email.toLowerCase() === normalized)) return res.status(409).json({ error: "An account with this email already exists." });
    const row = { id: id(), name: String(name).trim(), email: normalized, passwordHash: await bcrypt.hash(String(password), 12), role: "intern", active: "true", createdAt: now() };
    await appendRow("Users", row);
    res.status(201).json({ user: { name: row.name, email: row.email, role: row.role } });
  } catch (e) { console.error(e); res.status(500).json({ error: "Could not create account." }); }
});

app.get("/api/team", auth, adminOnly, async (req, res) => {
  try {
    const users = await readRows("Users");
    res.json({ users: users.map(({passwordHash, ...u}) => u) });
  } catch (e) { res.status(500).json({ error: "Could not load team." }); }
});

module.exports = app;
