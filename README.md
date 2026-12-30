# PayDay *by Dinaglyphs*

**Know what's yours to spend until you're next paid.**

PayDay is a free app for sorting your bills on payday. You type in what came in and decide what happens to each bill, and it shows what is safe to spend until the next payday. It never connects to your bank.

**[Open the web app](https://pay-day-omega.vercel.app)** · [Try the demo](#try-the-demo) · [Host your own copy](#host-your-own-copy) · [Windows version](#windows-version)

<p>
  <img src="docs/screenshots/now.png" width="32%" alt="The Now screen: £488.00 is safe to spend until 28 January, with the bills still to pay listed below it">
  <img src="docs/screenshots/payday.png" width="32%" alt="The Payday screen: one bill at a time, here Energy at £96.00, with buttons for Paid, Pay it later and Skip this time">
  <img src="docs/screenshots/progress.png" width="32%" alt="The Progress screen: debt-free by July 2027, a credit card 30% paid off, and three past paydays">
</p>

The figures in these screenshots are made up.

## What it does

**On payday**

- Drafts a plan from your regular bills and debt payments. If recent paydays show a bill costing something different, or being left out, it suggests which amount to use.
- Lets you accept the plan, or go through each bill: paid, pay it later or skip this time.
- Offers to bring over any bills left unpaid last payday.

**Between paydays**

- Shows what is safe to spend, what that is per day, and what is still to pay, by due date.
- Points out when a bill like broadband has gone up, and drafts a message asking the company why.

**Over time**

- Works out when you'll be debt-free, and how much sooner if you pay a little more. It assumes one payday a month and no interest.
- Keeps your past paydays, adds up your year, and saves any past payday as a PDF or Excel file.

There are light and dark themes and a wide choice of currencies. Changing the currency changes the symbol. It doesn't convert your amounts.

## Your data

- You sign in with an email and password. The database only lets each person read and change their own rows.
- Payslips stay in the browser you add them from and are never uploaded.
- If a change can't be saved, it stays on screen, PayDay tells you, and it keeps trying.
- In Settings you can download everything as an Excel file, or delete your account and everything in it.

## Try the demo

You need [Node.js](https://nodejs.org) 20 or later. The demo needs no account or database, and keeps its data in your browser.

```bash
git clone https://github.com/Dinaglyphs/PayDay.git
cd PayDay
npm install
npm run demo
```

Then open http://localhost:3000.

## Host your own copy

You also need a [Supabase](https://supabase.com) project. The free plan is enough.

1. **Set up the database.** In Supabase's SQL Editor, run `supabase/schema.sql`, then `supabase/migration.sql`, then `supabase/public-ready.sql`.
2. **Set your address.** In Supabase's sign-in settings, set the Site URL to where your copy will live, so confirmation and password reset emails link back to it.
3. **Add your keys.** Copy `.env.example` to `.env` and fill in your project's URL and anon key. Add `VITE_TURNSTILE_SITE_KEY` with your own Cloudflare Turnstile site key, or your sign-in page will try to use PayDay's.
4. **Change the two files that point at PayDay's own database.**
   - `vercel.json`: replace the Supabase address with yours, both times it appears. Otherwise browsers will block your copy from reaching its database.
   - `.github/workflows/keep-supabase-awake.yml`: use your own address and key, or delete the file.
5. **Run it.** `npx vite` starts it at http://localhost:3000, and `npm run build:react` builds the site into `build/`.

To put it online with Vercel, import the repo and add the same keys as environment variables. `vercel.json` has the other settings.

## Tests

```bash
npm test
```

They cover the money sums, saving and loading, the payday screens, and who can see what. The database tests run the real SQL files on an in-memory Postgres, so they don't need a Supabase project.

## How it's built

| Part | Tools |
|---|---|
| App | React 18, Vite 5, plain CSS |
| Sign-in and database | Supabase, with Cloudflare Turnstile on the sign-in forms |
| PDF and Excel files | pdf-lib, SheetJS |
| Tests | Vitest, PGlite |
| Hosting | Vercel, which redeploys on every push to `main` |

```
src/
├── App.jsx          Signing in, loading, saving and moving between screens
├── screens/         Now, Payday, Progress, Settings and the rest
├── usePayday.js     What the screens can see and change in the open payday
├── lib/
│   ├── money.js     The only place totals are worked out, in whole pence
│   ├── payday.js    The rules: drafting, due dates, debts and price rises
│   ├── slips.js     Payslips, kept in the browser
│   └── export*.js   PDF and Excel files
└── store/           Loading from and saving to Supabase
supabase/            Database scripts and their tests
docs/                Screenshots and the December 2026 audit
```

## Windows version

The Windows app is an earlier, offline version. It needs no account and keeps your data on your own computer, but it has the older design and doesn't do everything listed above. Get it from the [Microsoft Store](https://apps.microsoft.com/detail/9nw8xd4q2fn9) or the [v1.0.0 release](https://github.com/Dinaglyphs/PayDay/releases/tag/v1.0.0).

Its latest code is on the [`desktop-offline`](https://github.com/Dinaglyphs/PayDay/tree/desktop-offline) branch. The `electron` folder and the `dev` and `build` scripts on `main` are left over from it and aren't kept up to date.

## Credits

Vibecoded by **Opeyemi Daniel Abatan** · [@dinaglyphs](https://github.com/dinaglyphs)

## Licence

PayDay's code is released under the [MIT Licence](LICENSE). That includes release v1.0.0, which first went out as all rights reserved. The Dinaglyphs name and logo are not covered by the licence.

*Copyright © 2026 Opeyemi Daniel Abatan.*
