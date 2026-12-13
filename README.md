# Split

An ad-free, friends-only expense-splitting PWA, installed with **Add to Home Screen**. It adapts to the device: Apple HIG styling on iOS and Material 3 on Android, using Konsta UI.

**Stack:** React 19 + TypeScript + Vite + Tailwind 4 + Konsta UI · Supabase (Postgres, Google OAuth, RLS, Realtime, private Storage, Edge Functions) · Gemini Flash for reading receipts · GitHub Pages (or Vercel/Cloudflare Pages) at `split.hareeshwar.com`.

## Directory structure

```text
split/
├── .env.example                    # every env var; real values never committed
├── .github/workflows/deploy.yml    # test → build → GitHub Pages on push to main
├── index.html                      # viewport-fit=cover, apple-mobile-web-app-capable, theme-color
├── vite.config.ts                  # React, Tailwind, PWA (injectManifest → src/sw.ts), Vitest
├── vercel.json · public/_redirects # SPA fallbacks if you host on Vercel / Cloudflare Pages
├── public/
│   ├── CNAME                       # split.hareeshwar.com
│   └── icons/                      # 192/512/maskable/apple-touch icons
├── supabase/
│   ├── config.toml
│   ├── migrations/20261214000000_init.sql   # tables, FTS, RLS, RPCs, realtime, storage bucket + policies
│   └── functions/
│       ├── parse-receipt/index.ts  # Gemini Flash → { merchant, total_amount, date, category, line_items, raw_text }
│       ├── notify/index.ts         # VAPID Web Push fan-out to group members
│       └── _shared/cors.ts
└── src/
    ├── main.tsx · App.tsx          # router, OS-adaptive Konsta shell, bottom tab bar
    ├── index.css                   # native-feel globals (overscroll, touch-action, ≥16px inputs, blur bars)
    ├── sw.ts                       # precache + SPA fallback + push + notificationclick
    ├── types.ts
    ├── lib/
    │   ├── money.ts                # paise parsing/formatting, largest-remainder allocation
    │   ├── splits.ts               # equal / exact / percent / shares / itemized
    │   ├── ledger.ts               # net balances, pairwise debts, greedy min-cash-flow simplification
    │   ├── quickAdd.ts             # "1200 dinner with Rahul and Karthik"
    │   ├── splitwiseCsv.ts         # Splitwise CSV parser + import planner
    │   ├── upi.ts                  # upi://pay deep links
    │   ├── compress.ts             # client-side WebP/JPEG receipt compression (~150–300 KB)
    │   ├── push.ts · api.ts · supabase.ts · platform.ts
    ├── hooks/useAuth.tsx · useGroup.ts   # session/profile; realtime group sync
    ├── components/                 # SwipeSheet (drag-to-dismiss), ZoomImage (pinch-zoom), ExpenseRow, Avatar, Icons
    ├── pages/                      # Login, Groups, Group, ExpenseForm, SettleUp, GroupSettings, Join, Search, Settings, Import
    └── test/core.test.ts           # ledger / splits / parser / CSV / UPI tests
```

## Money rules

- Every amount is an integer number of **paise** (`bigint` in Postgres). The app never stores floats.
- Splits use the largest-remainder method, so the parts always add up to the total exactly.
- `save_expense()` runs in a single transaction and rejects any splits that don't sum to the amount, or that name non-members.
- Net balance = paid − owed + settlements sent − settlements received. A positive balance means the person is owed money.
- Simplify debts uses a greedy min-cash-flow pass: the largest debtor pays the largest creditor, giving at most n−1 payments.

## Setup

### 1. Supabase (free tier)
1. Create a project at supabase.com.
2. Apply the schema: `npx supabase link --project-ref <ref>`, then `npx supabase db push`. Alternatively, paste the migration into the SQL editor.
3. Set up Google sign-in:
   - In Google Cloud Console, create an OAuth client of type "Web application".
   - Add `https://<ref>.supabase.co/auth/v1/callback` as an authorized redirect URI.
   - In Supabase, go to Auth → Providers → Google and paste in the client ID and secret.
4. Under Auth → URL Configuration:
   - Set Site URL to `https://split.hareeshwar.com`.
   - Add these redirect URLs: `https://split.hareeshwar.com/**` and `http://localhost:5173/**`.
5. Deploy the Edge Functions and their secrets:
   ```bash
   npx web-push generate-vapid-keys          # once
   npx supabase secrets set GEMINI_API_KEY=... VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:you@example.com APP_URL=https://split.hareeshwar.com
   npx supabase functions deploy parse-receipt
   npx supabase functions deploy notify
   ```

### 2. Local dev
```bash
cp .env.example .env.local   # fill in VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_VAPID_PUBLIC_KEY
npm install
npm run dev
npm test
```

### 3. Deploy to `split.hareeshwar.com` with GitHub Pages
1. Push this repo to GitHub.
   - GitHub Pages is free on **public** repos. A private repo needs a paid plan, or you can use Vercel/Cloudflare Pages instead.
2. In the repo, go to Settings → Pages → Source and choose **GitHub Actions**.
3. Go to Settings → Secrets and variables → Actions → **Variables** and add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_VAPID_PUBLIC_KEY`.
   - These values are public. Never put the service-role key here.
4. In GoDaddy DNS for `hareeshwar.com`, add a `CNAME` record: host `split` → `hareeshwarc.github.io`.
5. Back in Settings → Pages, set the custom domain to `split.hareeshwar.com` and tick **Enforce HTTPS** once the certificate is issued.

**Vercel / Cloudflare Pages:**
- Import the repo with build command `npm run build` and output directory `dist`.
- Set the same `VITE_*` variables.
- Point the `split` CNAME at the host they give you.

## Installing on phones
- **iPhone:** open the site in Safari, tap Share → **Add to Home Screen**. Push notifications only work from the Home Screen app, on iOS 16.4 or later.
- **Android:** open the site in Chrome, open the ⋮ menu and choose **Install app**.

## Security notes
- RLS: you can only read groups, expenses, splits, settlements and receipt files for groups that have your `auth.uid()` in `group_members`.
- The only ways to join a group are creating it or calling `join_group(invite_code)`. Admins can reset the invite link to invalidate the old one.
- Expense and member writes go through `SECURITY DEFINER` RPCs that validate their input. Direct `INSERT`/`UPDATE` on those tables is revoked.
- Receipts live in a **private** bucket at `receipts/{group_id}/{expense_id}.webp`. The app shows them through 1-hour signed URLs.
- `GEMINI_API_KEY`, the VAPID private key and the service-role key exist only as Edge Function secrets.
