# TALA lending management

TALA is a private, single-administrator micro-lending workspace built with Next.js App Router, TypeScript, Tailwind CSS, Shadcn-style controls, Lucide icons, Recharts, and Supabase PostgreSQL. Business name and loan defaults are configurable. All monetary values are Philippine pesos, and contractual dates follow Asia/Manila.

## Try the fictional demo

1. Install Node.js 22 LTS or a newer version supported by your hosting provider.
2. Open a PowerShell terminal in this project folder.
3. Run the following commands.

   ```powershell
   npm ci
   npm run dev
   ```

4. Open [http://localhost:3000](http://localhost:3000).
5. Explore the 10 fictional borrowers, 15 loans, expenses, capital and reminders. The demo is labeled on every page. You can reset or clear it under Settings.

Demo transactions live in your browser's local storage. Keep real borrower information and real financial records in the authenticated PostgreSQL workspace. Demo data is never sent to a production database.

## Set up your private Supabase database

Use a new Supabase project dedicated to TALA. The initial migration creates the complete schema and is intended to run once on an empty project.

1. Sign in at [Supabase](https://supabase.com/dashboard). Create a project and choose a region near the Philippines. Retain the database password securely.
2. Open SQL Editor in the new project. Create a new query and copy the entire contents of `supabase/migrations/202612210001_initial.sql` into it. Click Run. Confirm the query succeeds.
3. Open Authentication and the user management page. Add your own email address and strong password. Copy your new user's UUID, and run this query in SQL Editor after replacing the example UUID with yours:

   ```sql
   insert into public.profiles (id, role)
   values ('00000000-0000-0000-0000-000000000000', 'admin');
   ```

4. In Authentication settings, disable new-user registration and anonymous sign-ins. Keep the email/password provider enabled. See [Supabase Auth configuration](https://supabase.com/docs/guides/auth/general-configuration).
5. Open the project's Connect dialog or API Keys settings. Copy the project URL and publishable key. A project's service-role or secret key is unnecessary.
6. Copy `.env.example` to `.env.local`. Fill in the two values as follows:

   ```dotenv
   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
   ```

7. In Authentication URL Configuration, set the Site URL for your app. For local testing use `http://localhost:3000`. Add `http://localhost:3000/auth/callback` to the redirect URLs. Once deployed, add the actual HTTPS site URL and its `/auth/callback` path. Configure the password reset email delivery for your administrator account.
8. Restart the development server, then sign in. The live workspace starts empty. Record your initial capital and add borrowers before releasing a loan.
9. Before entering real records, run the mandatory reconciliation scenario on a separate test project. Confirm that an unauthenticated browser and an authenticated account without a `profiles` admin row cannot read or write data.

The application checks the Supabase session on every data request. Database row-level policies and security-definer routines independently require the administrator profile. The authenticated database role has read-only table access and performs writes through the transactional `apply_command` function. The database lock serializes financial mutations, reference sequences generate unique IDs, and payment request IDs prevent duplicate submissions. Audit logs record corrections and their reasons. Notifications are derived from current unpaid installments so they resolve automatically and do not duplicate installment/reminder combinations.

## Put the source on GitHub

1. Create a **private** empty repository named `tala-lending` on [GitHub](https://github.com/new).
2. In the TALA project folder, run the commands below, using your own repository URL. The `.gitignore` excludes credentials, dependencies, and generated files.

   ```powershell
   git init
   git add .
   git commit -m "Initial TALA lending application"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/tala-lending.git
   git push -u origin main
   ```

3. Confirm the repository is private and that `.env.local` did not appear in the uploaded files.

## Deploy to Vercel

1. Sign in at [Vercel](https://vercel.com/new). Check the available plan's business-use terms and costs before accepting them.
2. Click New Project, connect your GitHub account and import `tala-lending`. Choose the Next.js framework preset and project root. Keep the standard `npm run build` build command.
3. Under Environment Variables, enter the two public Supabase configuration values from `.env.local`. Set Production. For previews, use a separate test database or leave configuration empty for the fictional demo.
   For a personal, fictional test deployment, also set `NEXT_PUBLIC_TALA_TEST_MODE=true` and connect a dedicated test database.
4. Deploy the project and wait for the build to succeed. Copy the deployment HTTPS URL into Supabase Authentication's Site URL and add `<your-url>/auth/callback` to allowed redirects.
5. Visit your deployment, sign in with your administrator credentials, confirm your empty database, and verify a test payment and password reset in a separate test environment before using live records.

See [Vercel Git deployment](https://vercel.com/docs/git) and [environment variables](https://vercel.com/docs/environment-variables).

## Development and automated tests

```powershell
npm run typecheck
npm run lint
npm test
npm run build
npm run start
```

`tests/finance.test.ts` tests the integer-centavo engine, Monday–Sunday reporting, Manila midnight, scheduling, allocation, reversals, expenses, duplicate submissions, the mandatory ₱100,000 scenario, and fictional seed. `tests/database.test.ts` runs the migration against an embedded PostgreSQL database with simulated Supabase roles and UUIDs, tests administrator authorization, actual RPC mutations, idempotency, notification resolution, and a pair of queued conflicting payments. A live multi-session Supabase concurrency and authentication smoke test remains necessary before production use.

## Daily operation

- **Capital Management** records original and added investment, capital withdrawals, owner withdrawals, collections, releases, and expenses. Cash already includes collected principal and interest.
- **Borrowers and Loans** stores profiles, archives, loan history, confirmation of multiple outstanding loans, full schedules and loan cancellation for accounts with no valid payments.
- **Collections** previews allocation using the original loan contract and records payment with a stable request ID. Print a receipt or choose Save as PDF in the browser's print dialog.
- **Dashboard, Calendar and Overdue Accounts** show current balances separately from reporting-period activity. The unpaid portions of each installment determine timing and aging independently. Follow-up commitments preserve original due dates.
- **Notifications** show overdue, today and upcoming reminders. The notification center remains accessible after the login reminder is dismissed. Copy a template into your own messaging app when needed.
- **Reports** exports CSV or Excel and uses browser printing for PDF. Active receivables and aging reflect current balances. Collection efficiency is the amount allocated to installments scheduled within the period, divided by those installments' full scheduled amount. Advance payments are attributed to the installment schedule.
- **Settings** updates the business identity, default loan rate and duration, advance-payments rule, and reminder templates. Existing loans retain their rate, duration and advance-payment eligibility.

### Financial representation

All posted money is stored as integer centavos in PostgreSQL `bigint` fields. Interest uses exact PostgreSQL numeric calculation and rounding, and the TypeScript preview uses integer/BigInt arithmetic. The final installment absorbs centavo differences so contracted principal and interest reconcile exactly. Payments apply to scheduled interest then principal within the oldest unpaid installment. Reversals preserve original rows and rebuild allocations atomically. Corrections that would make available cash negative are rejected. Every posted payment is a cash receipt and only its interest allocation contributes to gross interest income.

### Launch status and operational limitations

- The local fictional workspace can be used without external services. A real Supabase project, administrator user, and deployment URL must be provided/configured before real records can be stored. No account, hosted database or public deployment is created by the demo.
- The default business rules support fixed flat interest, full principal disbursement, no late fees and weekly due dates. PHP and Asia/Manila are fixed for Version 1. Other allocation policies, collector permissions and restructurings are future features.
- Collection and interest reports use the current valid transaction and allocation records, so a correction restates historical period activity. The cash movement ledger includes original transactions and offsetting reversal rows, and the audit trail preserves former values. Browser PDF generation uses the print dialog.
- Live deployment requires testing the actual Supabase cookie, email reset and database connections. Keep project backups and review account access before relying on this workspace for production balances.
