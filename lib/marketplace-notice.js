// ── Marketplace entry notice ─────────────────────────────────────────────────
// The "Important Notice" box shown when a customer enters the marketplace.
// One settings document in MongoDB, edited from Admin → Marketplace notice.
//   GET  /api/marketplace-notice         public - only what the popup needs
//   GET  /api/admin/marketplace-notice   admin  - full settings (+ defaults)
//   PUT  /api/admin/marketplace-notice   admin  - validate + save
//   POST /api/admin/marketplace-notice/reset admin - restore defaults
// Every value is plain text (no HTML). Validation happens here on the server.

const DEFAULTS = Object.freeze({
  enabled: true,
  icon: '⚠️',
  title: 'Important Notice',
  intro: 'By accessing the Logs/Store section, you agree to our terms of use.',
  bullets: [
    'Only purchase accounts you are authorized to use.',
    'All sales are final — no refunds after delivery.',
    'Sharing account credentials with others is prohibited.',
    'Suspicious activity will result in account suspension.'
  ],
  closing: 'Proceed responsibly.',
  acceptButtonText: 'I Understand — Proceed',
  backButtonText: 'Go Back',
  displayFrequency: 'session'   // 'session' = once per browser tab visit, 'every' = every time it loads
});

const FREQUENCIES = ['session', 'every'];
const LIMITS = { icon: 8, title: 80, intro: 400, bullet: 220, closing: 220, acceptButtonText: 50, backButtonText: 50 };
const MAX_BULLETS = 12;

function cleanText(v, max) {
  return String(v == null ? '' : v)
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, max);
}

// Returns { ok, value } or { ok:false, error }.
function validate(body) {
  const b = body || {};
  const out = {};
  if (typeof b.enabled !== 'boolean') return { ok: false, error: 'Status must be on or off.' };
  out.enabled = b.enabled;

  for (const k of ['icon', 'title', 'intro', 'closing', 'acceptButtonText', 'backButtonText']) {
    const raw = String(b[k] == null ? '' : b[k]);
    if (raw.length > LIMITS[k] * 3) return { ok: false, error: `${k} is far too long (max ${LIMITS[k]} characters).` };
    const v = cleanText(raw, LIMITS[k] + 1);
    if (v.length > LIMITS[k]) return { ok: false, error: `${k} is too long (max ${LIMITS[k]} characters).` };
    out[k] = v;
  }
  if (!out.title) return { ok: false, error: 'The title cannot be empty.' };
  if (!out.acceptButtonText) return { ok: false, error: 'The main button text cannot be empty.' };
  if (!out.backButtonText) return { ok: false, error: 'The back button text cannot be empty.' };

  // Bullets arrive as an array (or a newline-separated string); one point per line.
  let items = Array.isArray(b.bullets) ? b.bullets : String(b.bullets == null ? '' : b.bullets).split(/\r?\n/);
  items = items.map(s => cleanText(s, LIMITS.bullet + 1)).filter(Boolean);
  if (items.length > MAX_BULLETS) return { ok: false, error: `Use at most ${MAX_BULLETS} points.` };
  if (items.some(s => s.length > LIMITS.bullet)) return { ok: false, error: `Each point can be at most ${LIMITS.bullet} characters.` };
  out.bullets = items;

  if (!FREQUENCIES.includes(b.displayFrequency)) return { ok: false, error: 'Pick how often the notice should appear.' };
  out.displayFrequency = b.displayFrequency;
  return { ok: true, value: out };
}

function register(app, deps) {
  const { mongoose, adminAuth } = deps;

  const schema = new mongoose.Schema({
    key: { type: String, default: 'main', unique: true },
    enabled: { type: Boolean, default: DEFAULTS.enabled },
    icon: { type: String, default: DEFAULTS.icon },
    title: { type: String, default: DEFAULTS.title },
    intro: { type: String, default: DEFAULTS.intro },
    bullets: { type: [String], default: DEFAULTS.bullets },
    closing: { type: String, default: DEFAULTS.closing },
    acceptButtonText: { type: String, default: DEFAULTS.acceptButtonText },
    backButtonText: { type: String, default: DEFAULTS.backButtonText },
    displayFrequency: { type: String, default: DEFAULTS.displayFrequency },
    updatedAt: { type: Date, default: null },
    updatedBy: { type: String, default: '' }
  });
  const MarketplaceNotice = mongoose.models.MarketplaceNotice || mongoose.model('MarketplaceNotice', schema);

  const fields = Object.keys(DEFAULTS);
  const pick = (doc) => {
    const o = {};
    for (const k of fields) {
      const v = doc ? doc[k] : undefined;
      o[k] = v !== undefined && v !== null ? (Array.isArray(DEFAULTS[k]) ? [...v] : v) : (Array.isArray(DEFAULTS[k]) ? [...DEFAULTS[k]] : DEFAULTS[k]);
    }
    return o;
  };

  app.get('/api/marketplace-notice', async (req, res) => {
    try {
      const doc = await MarketplaceNotice.findOne({ key: 'main' }).lean();
      const s = pick(doc);
      res.set('Cache-Control', 'public, max-age=30');
      res.json({ ...s, version: doc?.updatedAt ? new Date(doc.updatedAt).getTime() : 0 });
    } catch (e) {
      res.set('Cache-Control', 'no-store');
      res.json({ enabled: false });
    }
  });

  app.get('/api/admin/marketplace-notice', adminAuth, async (req, res) => {
    try {
      const doc = await MarketplaceNotice.findOne({ key: 'main' }).lean();
      res.json({ settings: pick(doc), updatedAt: doc?.updatedAt || null, updatedBy: doc?.updatedBy || '', defaults: DEFAULTS, limits: { ...LIMITS, bullets: MAX_BULLETS } });
    } catch (e) { res.status(500).json({ error: 'Could not load the notice settings.' }); }
  });

  app.put('/api/admin/marketplace-notice', adminAuth, async (req, res) => {
    const v = validate(req.body);
    if (!v.ok) return res.status(400).json({ error: v.error });
    try {
      const set = { ...v.value, updatedAt: new Date(), updatedBy: 'Admin' };
      await MarketplaceNotice.updateOne({ key: 'main' }, { $set: set, $setOnInsert: { key: 'main' } }, { upsert: true });
      const doc = await MarketplaceNotice.findOne({ key: 'main' }).lean();
      res.json({ ok: true, settings: pick(doc), updatedAt: doc.updatedAt, updatedBy: doc.updatedBy });
    } catch (e) { console.error('[MarketplaceNotice] save failed:', e.message); res.status(500).json({ error: 'Could not save. Please try again.' }); }
  });

  app.post('/api/admin/marketplace-notice/reset', adminAuth, async (req, res) => {
    try {
      const set = { ...DEFAULTS, bullets: [...DEFAULTS.bullets], updatedAt: new Date(), updatedBy: 'Admin' };
      await MarketplaceNotice.updateOne({ key: 'main' }, { $set: set, $setOnInsert: { key: 'main' } }, { upsert: true });
      const doc = await MarketplaceNotice.findOne({ key: 'main' }).lean();
      res.json({ ok: true, settings: pick(doc), updatedAt: doc.updatedAt, updatedBy: doc.updatedBy });
    } catch (e) { res.status(500).json({ error: 'Could not reset the settings.' }); }
  });
}

module.exports = { register, validate, DEFAULTS };
