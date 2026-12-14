'use strict';
// King Social Hub: support-bot API.
//
// No bot key is needed. The bot works like this:
//   1. POST /api/bot/verify/send   {email}          -> a 6-digit code is emailed to the account's own address
//   2. POST /api/bot/verify/check  {ref, code}      -> a signed session token for that one customer
//   3. GET  /api/bot/customer      (Bearer token)   -> that customer's wallet facts only
//   4. GET  /api/bot/staff/lookup  {email} + x-admin-passcode (the site's ADMIN_PASSCODE) -> staff lookup
//   5. GET  /api/bot/order/:id  (Bearer token)   -> login details of one of that customer's own orders
// Everything here is read-only except sending the code. The code is never returned to the bot.
//
// Mount it in server.js, after the User and Transaction models are defined
// (for example next to the live-purchases line):
//   require('./lib/bot-api').register(app, { mongoose, User, Transaction });

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const mailer = require('./mailer');

const CODE_MINUTES = 10;   // how long a code works
const MAX_ATTEMPTS = 5;    // wrong guesses allowed per code
const SENDS_PER_HOUR = 3;  // codes per account per hour
const TOKEN_DAYS = 30;     // how long a verified session token works
const ORDER_FRESH_MINUTES = 30; // login details need a code entered this recently
const BRAND_NAME = process.env.BOT_BRAND_NAME || process.env.BRAND_NAME || 'King Social Hub';
const EMAIL_OK = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// Finds one of a customer's own purchases by the Purchases-page ID, the marketplace order ID,
// the item ID, or the account number written in its login details. Newest first.
// SHORT_ID_PATCH: also matches the short ID (last 8 characters of the purchase ID, e.g. KSH-1A2B3C4D).
const ID_PREFIX = String(process.env.ORDER_ID_PREFIX || 'KSH').toUpperCase();
const shortOf = v => String(v || '').slice(-8).toLowerCase();
function findOrder(list, id, isAccountNo) {
  const newest = list.slice().reverse();
  if (/^[a-f0-9]{8}$/.test(id)) {
    return newest.find(x => [x._id, x.logId, x.subAccountId].some(v => v && shortOf(v) === id));
  }
  const byRef = newest.find(x => [x._id, x.logId, x.subAccountId].some(v => v && String(v) === id));
  if (byRef || !isAccountNo) return byRef;
  const whole = new RegExp(`(^|\\D)${id}(\\D|$)`); // id is digits only, checked by the caller
  return newest.find(x => whole.test(String(x.logDetails || '')));
}

function register(app, { mongoose, User, Transaction }) {
  const BotCode = mongoose.models.BotVerifyCode || mongoose.model('BotVerifyCode', new mongoose.Schema({
    ref: { type: String, unique: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, required: true },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    createdAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true, index: { expires: 0 } }
  }));

  const hashCode = (code, ref) =>
    crypto.createHmac('sha256', process.env.JWT_SECRET || 'bot').update(`${ref}:${code}`).digest('hex');
  const tokenSecret = () => (process.env.JWT_SECRET || '') + '_support';

  const safeEqual = (a, b) => {
    const x = Buffer.from(String(a)), y = Buffer.from(String(b));
    return x.length === y.length && crypto.timingSafeEqual(x, y);
  };

  // Every customer's request arrives from the bot's one IP address, so limits are counted per
  // email / code / customer, with a high ceiling per IP on top.
  const limit = (max, keyGenerator) => rateLimit({
    windowMs: 15 * 60 * 1000, max, standardHeaders: true, legacyHeaders: false,
    ...(keyGenerator ? { keyGenerator } : {}),
    message: { error: 'Too many attempts. Please wait a few minutes and try again.' }
  });
  const field = (req, name) => String((req.body && req.body[name]) || '').trim().toLowerCase().slice(0, 120);
  const ipCeiling = limit(600);
  const sendLimit = limit(6, req => 'email:' + field(req, 'email'));
  const checkLimit = limit(10, req => 'ref:' + field(req, 'ref'));
  const accountLimit = limit(60, req => 'auth:' +
    crypto.createHash('sha256').update(String(req.headers.authorization || '')).digest('hex'));
  const staffLimit = limit(40); // stays strict: protects the admin passcode

  // Reads the signed session token from the request.
  const session = req => {
    const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    try {
      const p = jwt.verify(bearer, tokenSecret());
      return p && p.scope === 'support' && mongoose.isValidObjectId(p.uid) ? p : null;
    } catch { return null; }
  };

  // Wallet summary for one customer. No passwords, keys, tokens or transaction references.
  async function summary(userId) {
    const u = await User.findById(userId).select('name email balance restricted createdAt').lean();
    if (!u) return null;
    const [txs, dep] = await Promise.all([
      Transaction.find({ userId: u._id }).sort({ createdAt: -1 }).limit(15)
        .select('type amount status description createdAt reversed').lean(),
      Transaction.aggregate([
        { $match: { userId: u._id, type: 'deposit', status: 'success' } },
        { $group: { _id: null, total: { $sum: '$amount' } } }
      ])
    ]);
    return {
      id: String(u._id),
      email: u.email,
      name: u.name || '',
      balance: Number(u.balance) || 0,
      restricted: !!u.restricted,
      joined: u.createdAt,
      totalDeposited: Number(dep[0] && dep[0].total) || 0,
      transactions: txs.map(t => ({
        type: t.type,
        amount: Number(t.amount) || 0,
        status: t.status,
        description: String(t.description || '').slice(0, 120),
        date: t.createdAt,
        reversed: !!t.reversed
      }))
    };
  }

  // Step 1: send a code. Always answers the same way, so nobody can use this to find out which emails have accounts.
  app.post('/api/bot/verify/send', ipCeiling, sendLimit, async (req, res) => {
    const ref = crypto.randomBytes(12).toString('base64url');
    try {
      if (!process.env.JWT_SECRET) return res.status(503).json({ error: 'Support verification is not configured' });
      const email = String((req.body && req.body.email) || '').trim().toLowerCase().slice(0, 120);
      if (!EMAIL_OK.test(email)) return res.status(400).json({ error: 'Send a valid email address' });

      const user = await User.findOne({ email }).select('_id email name restricted').lean();
      if (user && !user.restricted) {
        const recent = await BotCode.countDocuments({ userId: user._id, createdAt: { $gt: new Date(Date.now() - 3600e3) } });
        if (recent < SENDS_PER_HOUR) {
          const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
          await BotCode.create({
            ref, userId: user._id, codeHash: hashCode(code, ref),
            expiresAt: new Date(Date.now() + CODE_MINUTES * 60e3)
          });
          const first = String(user.name || '').split(' ')[0] || 'there';
          await mailer.sendMail({
            to: user.email,
            subject: `Your ${BRAND_NAME} verification code`,
            category: 'reset',
            userId: user._id,
            content: {
              title: 'Your verification code',
              preheader: `Your code is ${code}`,
              greeting: `Hi ${first},`,
              lines: [
                'Use this code to confirm it is you in our support chat.',
                `It expires in ${CODE_MINUTES} minutes.`,
                'If you did not ask for this, ignore this email. Nobody can use it without the code.'
              ],
              code,
              footNote: `${BRAND_NAME} will never ask you for this code by phone or chat.`
            }
          });
        }
      }
      res.json({ ok: true, ref, minutes: CODE_MINUTES });
    } catch (e) {
      console.error('[bot-api] send code failed:', e.message);
      res.status(500).json({ error: 'Could not send the code right now' });
    }
  });

  // Step 2: check the code. On success, returns a session token for that one customer only.
  app.post('/api/bot/verify/check', ipCeiling, checkLimit, async (req, res) => {
    try {
      if (!process.env.JWT_SECRET) return res.status(503).json({ error: 'Support verification is not configured' });
      const ref = String((req.body && req.body.ref) || '').slice(0, 64);
      const code = String((req.body && req.body.code) || '').replace(/\s/g, '');
      const doc = ref ? await BotCode.findOne({ ref }) : null;
      if (!doc || doc.expiresAt < new Date() || doc.attempts >= MAX_ATTEMPTS) {
        if (doc) await BotCode.deleteOne({ _id: doc._id });
        return res.status(400).json({ error: 'Code is wrong or has expired' });
      }
      await BotCode.updateOne({ _id: doc._id }, { $inc: { attempts: 1 } });
      if (!/^\d{6}$/.test(code) || !safeEqual(hashCode(code, ref), doc.codeHash)) {
        if (doc.attempts + 1 >= MAX_ATTEMPTS) await BotCode.deleteOne({ _id: doc._id });
        return res.status(400).json({ error: 'Code is wrong or has expired' });
      }
      await BotCode.deleteOne({ _id: doc._id }); // a code works once
      const userId = String(doc.userId);
      const token = jwt.sign({ uid: userId, scope: 'support' }, tokenSecret(), { expiresIn: `${TOKEN_DAYS}d` });
      res.json({ ok: true, userId, token });
    } catch (e) {
      console.error('[bot-api] check code failed:', e.message);
      res.status(500).json({ error: 'Could not check the code right now' });
    }
  });

  // Step 3: the verified customer's own wallet facts. The customer id comes only from the signed token.
  app.get('/api/bot/customer', ipCeiling, accountLimit, async (req, res) => {
    try {
      if (!process.env.JWT_SECRET) return res.status(503).json({ error: 'Support verification is not configured' });
      const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      let payload;
      try { payload = jwt.verify(bearer, tokenSecret()); } catch { payload = null; }
      if (!payload || payload.scope !== 'support' || !mongoose.isValidObjectId(payload.uid)) {
        return res.status(401).json({ error: 'Verification expired' });
      }
      const customer = await summary(payload.uid);
      if (!customer) return res.status(404).json({ error: 'Customer not found' });
      res.set('Cache-Control', 'no-store');
      res.json({ customer });
    } catch (e) {
      console.error('[bot-api] customer failed:', e.message);
      res.status(500).json({ error: 'Lookup failed' });
    }
  });

  // One order's login details, only for the verified customer who bought it.
  // The id is the "ID:" shown on the order in the website's Purchases page.
  app.get('/api/bot/order/:id', ipCeiling, accountLimit, async (req, res) => {
    try {
      res.set('Cache-Control', 'no-store');
      if (!process.env.JWT_SECRET) return res.status(503).json({ error: 'Support verification is not configured' });
      const p = session(req);
      if (!p) return res.status(401).json({ error: 'Verification expired' });
      if (Date.now() / 1000 - p.iat > ORDER_FRESH_MINUTES * 60) {
        return res.status(401).json({ error: 'Please verify again' });
      }
      const id = String(req.params.id || '').toLowerCase();
      const shortMatch = id.match(/^(?:[a-z]{2,6}[-_ ]?)?([a-f0-9]{8})$/);
      const isShort = !!shortMatch && !/^\d{10,20}$/.test(id);
      const isRef = /^[a-f0-9]{24}$/.test(id);
      const isAccountNo = /^\d{10,20}$/.test(id); // the account's own number inside the login details
      if (!isRef && !isAccountNo && !isShort) return res.status(404).json({ error: 'Order not found' });
      const u = await User.findById(p.uid).select('restricted purchaseDetails').lean();
      if (!u) return res.status(404).json({ error: 'Order not found' });
      if (u.restricted) return res.status(403).json({ error: 'This account is restricted' });
      // Searches this customer's own purchases only.
      const o = findOrder(u.purchaseDetails || [], isShort && !isRef ? shortMatch[1] : id, isAccountNo);
      if (!o) return res.status(404).json({ error: 'Order not found' });
      res.json({ order: {
        id: String(o._id),
        title: String(o.logTitle || 'Your order'),
        type: o.logType || 'log',
        purchasedAt: o.purchasedAt,
        details: String(o.logDetails || ''),
        toolLink: String(o.toolLink || ''),
        deliverableFile: String(o.deliverableFile || ''),
        deliverableFileName: String(o.deliverableFileName || '')
      } });
    } catch (e) {
      console.error('[bot-api] order failed:', e.message);
      res.status(500).json({ error: 'Lookup failed' });
    }
  });

  // Staff lookup by exact email. Needs the site's own ADMIN_PASSCODE (the same one the admin panel uses).
  app.get('/api/bot/staff/lookup', staffLimit, async (req, res) => {
    try {
      const want = String(process.env.ADMIN_PASSCODE || '');
      if (!want || !safeEqual(req.headers['x-admin-passcode'] || '', want)) {
        return res.status(403).json({ error: 'Access denied' });
      }
      const email = String(req.query.email || '').trim().toLowerCase().slice(0, 120);
      if (!EMAIL_OK.test(email)) return res.status(400).json({ error: 'Send a valid email address' });
      const u = await User.findOne({ email }).select('_id').lean();
      res.json({ customer: u ? await summary(u._id) : null });
    } catch (e) {
      console.error('[bot-api] staff lookup failed:', e.message);
      res.status(500).json({ error: 'Lookup failed' });
    }
  });

  console.log('[bot-api] support bot routes mounted' + (process.env.JWT_SECRET ? '' : ' (JWT_SECRET not set: disabled)'));
}

module.exports = { register };
