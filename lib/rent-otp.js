// OTPSuite number rentals (Buy Number 1 and /rental)
module.exports = ({ app, mongoose, User, Transaction, auth, anyAdminAuth }) => {
  const path = require('path');
  const Cfg = mongoose.model('RentOtpConfig', new mongoose.Schema({ enabled: { type: Boolean, default: true }, percent: { type: Number, default: 25 }, ngn: { type: Number, default: 0 }, fixed: { type: Object, default: {} }, off: [String], apiKey: String }, { minimize: false }));
  const Rent = mongoose.model('RentOtpOrder', new mongoose.Schema({ userId: mongoose.Schema.Types.ObjectId, ref: { type: String, unique: true }, service: String, country: String, price: Number, supplierId: String, number: String, status: String, expiresAt: Date, codes: { type: Array, default: [] } }, { timestamps: true }));
  const cfg = async () => (await Cfg.findOne()) || Cfg.create({});
  class Fail extends Error { constructor(m, unclear) { super(m); this.unclear = unclear; } }
  async function call(p, body) {
    const key = (await cfg()).apiKey || process.env.OTPSUITE_API_KEY;
    if (!key) throw new Fail('Rentals are not available right now.');
    let j;
    try {
      const r = await fetch('https://otpsuite.com/api/v1' + p, { method: body ? 'POST' : 'GET', headers: { 'X-API-KEY': key }, body: body && new URLSearchParams(body), signal: AbortSignal.timeout(25000) });
      if (r.status >= 500) throw new Error();
      j = await r.json();
    } catch { throw new Fail('No clear answer from the number server.', true); }
    if (!j || j.success !== true) { console.error('[rent-otp]', p, JSON.stringify(j)); throw new Fail('This number is not available right now.'); }
    return j.data;
  }
  const route = fn => async (req, res) => { try { await fn(req, res); } catch (e) { console.error('[rent-otp]', e.message); if (!res.headersSent) res.status(400).json({ error: e instanceof Fail ? e.message : 'Something went wrong.' }); } };
  const rows = async country => {
    if (!/^[A-Z]{2,3}$/.test(country)) throw new Fail('Choose a country.');
    const c = await cfg();
    return (await call('/rental-services?country=' + country)).services.filter(s => s.price > 0).map(s => {
      const id = `${country}:${s.service_id}:${s.days}`;
      return { id, service: s.service_id, name: s.service_name, days: s.days, available: s.available, cost: s.price, off: (c.off || []).includes(id), price: (c.fixed || {})[id] || Math.ceil(s.price * (1 + c.percent / 100) + c.ngn) };
    });
  };
  const view = o => { const live = o.status === 'active' && o.expiresAt > Date.now(); return { id: o.id, service: o.service, country: o.country, number: o.number, price: o.price, status: o.status === 'active' && !live ? 'expired' : o.status, expiresAt: o.expiresAt, codes: o.codes, canCancel: live && !o.codes.length && Date.now() - o.createdAt >= 300000 }; };
  const mine = async req => { const o = await Rent.findOne({ _id: req.params.id, userId: req.user._id }); if (!o) throw new Fail('Rental not found.'); return o; };
  async function refund(o) {
    // only one request can move the order to refunded
    const r = await Rent.findOneAndUpdate({ _id: o._id, status: { $in: ['active', 'review'] } }, { status: 'refunded' });
    if (!r) return;
    await User.updateOne({ _id: r.userId }, { $inc: { balance: r.price } });
    await Transaction.create({ userId: r.userId, type: 'refund', amount: r.price, description: 'Rental refund: ' + r.service, status: 'success' }).catch(() => {});
  }

  app.get(['/buy-number-1', '/rental'], (q, res) => res.sendFile(path.join(__dirname, '..', 'public', 'rent-otp.html')));
  app.get('/rental-old', (q, res) => res.sendFile(path.join(__dirname, '..', 'public', 'rental.html')));
  app.get('/api/rent1/countries', auth, route(async (q, res) => res.json((await call('/countries')).countries)));
  app.get('/api/rent1/services', auth, route(async (req, res) => res.json((await cfg()).enabled ? (await rows(String(req.query.country))).filter(r => !r.off && r.available > 0).map(({ cost, off, ...r }) => r) : [])));
  app.get('/api/rent1/orders', auth, route(async (req, res) => res.json((await Rent.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(50)).map(view))));
  app.post('/api/rent1/buy', auth, route(async (req, res) => {
    if (!(await cfg()).enabled) throw new Fail('Renting is turned off for now.');
    const { country, id, ref } = req.body || {};
    const row = (await rows(String(country))).find(r => r.id === id && !r.off && r.available > 0);
    if (!row || !ref) throw new Fail('That option is no longer available.');
    let o;
    try { o = await Rent.create({ userId: req.user._id, ref: req.user.id + ':' + String(ref).slice(0, 60), service: `${row.name} (${row.days} days)`, country, price: row.price, status: 'new' }); }
    catch { throw new Fail('This rental was already sent. Check My rentals.'); }
    const paid = await User.findOneAndUpdate({ _id: req.user._id, balance: { $gte: row.price } }, { $inc: { balance: -row.price } });
    if (!paid) { await o.deleteOne(); throw new Fail('Insufficient wallet balance.'); }
    o.status = 'review'; await o.save();
    await Transaction.create({ userId: req.user._id, type: 'purchase', amount: row.price, description: 'Rental: ' + row.name, status: 'success' }).catch(() => {});
    try {
      const d = await call('/rent-number', { country, service: row.service, days: String(row.days) });
      Object.assign(o, { supplierId: d.order_id, number: d.number, expiresAt: new Date(d.expires_at), status: 'active' }); await o.save();
    } catch (e) {
      if (e.unclear) return res.json({ message: 'We are checking this rental. Do not buy again; contact support.' });
      await refund(o); throw e;
    }
    res.json({ message: 'Number rented. It is listed below.' });
  }));
  app.get('/api/rent1/sms/:id', auth, route(async (req, res) => {
    let o = await mine(req);
    if (o.status === 'active') {
      const d = await call('/get-sms?order_id=' + encodeURIComponent(o.supplierId));
      const codes = d.codes && d.codes.length ? d.codes : d.sms ? [{ text: d.sms }] : [];
      if (codes.length) await Rent.updateOne({ _id: o._id }, { codes });
      if (d.status === 'cancelled') await refund(o);
      o = await mine(req);
    }
    res.json(view(o));
  }));
  app.post('/api/rent1/cancel/:id', auth, route(async (req, res) => {
    const o = await mine(req);
    if (!view(o).canCancel) throw new Fail('This rental cannot be cancelled.');
    await call('/cancel-number', { order_id: o.supplierId }); await refund(o);
    res.json(view(await mine(req)));
  }));

  const out = async () => { const c = (await cfg()).toObject(); const k = c.apiKey || process.env.OTPSUITE_API_KEY; delete c.apiKey; return { ...c, hasKey: !!k }; };
  app.get('/api/admin/rent1/config', anyAdminAuth, route(async (req, res) => { if (req.adminRole !== 'super') return res.status(403).json({ error: 'Owner only.' }); res.json(await out()); }));
  app.put('/api/admin/rent1/config', anyAdminAuth, route(async (req, res) => {
    if (req.adminRole !== 'super') return res.status(403).json({ error: 'Owner only.' });
    const b = req.body || {}; const c = await cfg(); const percent = Number(b.percent), ngn = Number(b.ngn);
    if (!(percent >= 0 && ngn >= 0)) throw new Fail('Check the profit numbers.');
    Object.assign(c, { enabled: !!b.enabled, percent, ngn, fixed: b.fixed || {}, off: b.off || [] }); if (b.apiKey) c.apiKey = String(b.apiKey).trim();
    c.markModified('fixed'); await c.save(); res.json(await out());
  }));
  app.get('/api/admin/rent1/prices', anyAdminAuth, route(async (req, res) => { if (req.adminRole !== 'super') return res.status(403).json({ error: 'Owner only.' }); res.json(await rows(String(req.query.country))); }));
};
