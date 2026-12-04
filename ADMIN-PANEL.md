# Site settings panel (`/qwedsa`)

Manage Google Tag Manager, GA4, Google Ads, Meta Pixel, TikTok, Microsoft Clarity, site-verification tags and custom code
without a deploy. Saved changes are applied to every page immediately.

- Panel: `https://globalpetcab.ae/qwedsa` (not linked anywhere on the site, `noindex`)
- Code: `admin-panel.js`, hooked into `server.js` (it runs before Next.js sees a request)
- Settings are saved in `data/site-settings.json` (git-ignored, so a deploy never overwrites them)

## Environment variables (Hostinger → Environment variables), all optional

| Variable | Purpose |
|---|---|
| `GPC_SETTINGS_FILE` | Full path of the settings file. **Recommended:** a folder outside the app folder, e.g. `/home/<user>/gpc-data/site-settings.json`, so settings survive any redeploy |
| `GPC_ADMIN_PATH` | Panel path, default `qwedsa` |
| `GPC_ADMIN_USER` | Login name before the first change inside the panel (default `gpcadmin`) |
| `GPC_ADMIN_PASSWORD_HASH` | Replaces the built-in password. Format `scrypt$<salt>$<hash>` |
| `GPC_SESSION_SECRET` | Signs the login cookie (default: derived from the password hash) |

A login name / password changed inside the panel is stored in the settings file and wins over the built-in one.

## How tags reach the page

`server.js` passes every html response through `inject()`: scripts go right after `<head>`, noscript fallbacks and custom
end-of-body code go before `</body>`. API, `_next`, images and the panel itself are never touched. The html is requested
uncompressed from the inner server (the host's proxy compresses it again).

## Security notes

- Passwords are stored as scrypt hashes. Five wrong attempts lock an address for 15 minutes.
- The session cookie is `HttpOnly`, `SameSite=Strict`, `Secure` on https, valid 8 hours.
- Changes need the same origin and an `X-Requested-With` header (basic CSRF protection).
- Custom code is added exactly as typed. Only paste code from a source you trust.

## Enquiry emails (`mailer.js`)

A pet taxi booking or relocation request sends one email to the admin and one to the customer.

1. In the panel open **Email (SMTP)**, enter the SMTP username and password, **Save email settings**, then **Send test**.
2. The four templates can be previewed from links in the same card.

- Settings saved in the panel are stored in the settings file (the password is stored as typed, so keep that file private;
  it is never sent back to the browser or included in "Download backup"). Alternatively set the environment variables
  `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`, `MAIL_ADMIN`.
- Never commit SMTP credentials to this repository.
- The sender domain (`globalpetcab.ae`) must be allowed to send through the relay (SPF / DKIM DNS records), or mail
  may be rejected or land in spam.
- Limits against abuse: 10 submissions per visitor per hour, 3 customer copies per address per hour.
- If the database save fails, the admin still gets an email marked **[NOT SAVED]**.

## Enquiry backup

If the database cannot save an enquiry, `lead-backup.js` stores it in `enquiries-backup.jsonl` next to the settings file,
confirms it to the customer, sends the usual emails and lists it in the panel. Set `GPC_SETTINGS_FILE` to a folder outside
the app folder so these entries survive a redeploy.

## Database and data folder (`data-dir.js`)

- On the Linux host the database (`gpc.db`), panel settings and enquiry backup live in `~/gpc-data`, outside the app, so a
  redeploy does not erase them. Override with `GPC_DATA_DIR`. On Windows / macOS they live in the git-ignored `data/` folder.
- The first start copies `prisma/dev.db` there; it is never overwritten afterwards. Back that folder up from time to time.
- `/qwedsa` lists the latest enquiries. The old `/admin` pages and `/api/admin/*` now ask for the panel username and
  password first. Saving prices and changing status in the old dashboard do not work in this build.
- Command line (`db:push`, `db:seed`) needs `GPC_DATABASE_URL`, see `.env.example`.
- Local Windows: run `npx prisma generate` once so the database engine for Windows is present.

- Safety net: every 30 seconds the server also emails any database enquiry from the last 24 hours that was not emailed yet.
  Marker files in `<data folder>/mailed/` make sure each email is sent once. "Recent email activity" in the panel shows
  each form received and each email sent or refused.

## Card payments for pet taxi bookings (`payments.js`, Stripe Checkout)

1. In `/qwedsa` open **Card payments (Stripe)**, paste the Stripe **secret key** (`sk_test_...` to try, `sk_live_...` for real money),
   tick **Accept card payments**, Save, then **Test connection**. The key is stored on the server only and is never shown again.
   (Or set `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` as environment variables.) Never put keys in the code or in git.
2. In Stripe (Developers > Webhooks) add `https://globalpetcab.ae/api/stripe/webhook`, event `checkout.session.completed`,
   and paste its signing secret (`whsec_...`) in the same panel card.
3. Customers get a **Pay securely by card** button after sending a taxi booking, and a pay link in their confirmation email.
   The team can send `https://globalpetcab.ae/pay/<reference>` on WhatsApp for any booking.

- The amount is worked out on the server by pricing the stored booking again; the browser never says what to charge.
- Card details are entered on Stripe's page only. A payment is recorded once (marker in `<data folder>/paid/`, list in
  `payments.jsonl`, shown in the panel), the booking status becomes `Paid` and the admin and customer get an email.
- Try it in test mode with card `4242 4242 4242 4242`, any future date, any CVC.
