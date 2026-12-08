# Marketplace 4 — AccsZone

Marketplace 4 now buys from AccsZone (https://accszone.com/api/v1) instead of Lucy Lynx Socials.
All code is in `lib/market4.js`.

## 1. Set the key (Render → Environment)

- `MARKET4_API_KEY` = your AccsZone key (starts with `acz_`)  — or paste it in Admin → Marketplace 4.
- Optional: `MARKET4_USD_NGN_RATE` (fixed rate). Without it the live rate from `lib/fx.js` is used.
- Optional: `MARKET4_FX_BUFFER` (default `0.02` = 2% safety margin on the USD→NGN rate).
- Optional: `MARKET4_EXTRA_KEYWORDS=word1,word2` to allow extra products without editing code.
- Optional: `MARKET4_FULL_CATALOGUE=1` to walk the whole AccsZone catalogue (still filtered by the allowed list).

AccsZone must have API access enabled on your account, and your wallet topped up there.

## 2. First start after deploy

The first start switches Marketplace 4 over automatically:
the old provider's saved products, prices and API key are cleared (order history is kept) and
**Marketplace 4 is turned OFF**. Then:

1. Admin → Marketplace 4: confirm the URL is `https://accszone.com/api/v1` and the key is set.
2. Click sync / refresh products.
3. Set your markup or prices, then switch Marketplace 4 ON.

## 3. Allowed categories (everything else is ignored)

Facebook, TikTok, Instagram, Threads, WhatsApp, Telegram, Hotmail/Outlook, Yahoo Mail, Pinterest,
USA Travel eSIM, Grindr, Snapchat, Discord, Twitch, Reddit, Gmail, Google Voice.

Edit `ALLOWED_CATEGORIES` at the top of `lib/market4.js` to change the list.

## 4. How it works / limits

- AccsZone prices are USD; this site's wallet is NGN, so prices are converted at sync time.
- Catalogue calls are limited to 15/minute. The sync downloads only the allowed categories (100 per page)
  and automatically waits `Retry-After` seconds if it is rate limited. Customers only see the saved copy.
- Purchases send a `client_reference` UUID derived from the order, so a retry can never buy twice.
- Default markup is ₦300 per item (`MARKET4_DEFAULT_MARKUP_NGN` or Admin → default markup). AccsZone items can cost
  under ₦200, so lower this if ₦300 is too much.
