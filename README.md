# OrgSol Recruitment System — MVP

A starter recruitment workspace using HTML/CSS/vanilla JS, a Vercel Node API, and Google Sheets.

## Included in this starter
- Separate admin/intern accounts
- Password hashing with bcrypt
- Signed 8-hour session in an HttpOnly cookie
- Admin-only intern account creation
- Candidate, client, job, task and follow-up records
- Server-side role checks and assigned-record filtering
- Google Sheets tabs initialized by `/api/setup`

## Important limitations
This is an MVP starter, not a fully audited production HR system. Before storing real candidate information, add stronger operational controls: login rate limiting, audit logging, backup/restore, stricter field validation, account deactivation/password reset, CSRF protection appropriate to your deployment, and a privacy/retention policy. Do not store highly sensitive identity or financial data. Restrict spreadsheet access to the service account and authorized administrators.

The initial UI is intentionally small. Resume uploads, telephony, WhatsApp, interview calendar, task notifications, bulk import/export and advanced reporting are not included yet.

## 1. Create the Google Sheet
1. Create a new Google Spreadsheet named `OrgSol_Database`.
2. Copy its spreadsheet ID from the URL: the long value between `/d/` and `/edit`.
3. In Google Cloud Console, create/select a project and enable **Google Sheets API**.
4. Create a service account and download its JSON key.
5. Share the spreadsheet with the service account's `client_email` as an Editor.
6. Keep the JSON key private. Never put it in `public/` or commit it to GitHub.

The app creates these tabs and header rows on setup: Users, Candidates, Clients, Jobs, Tasks, Followups, Submissions.

## 2. Configure local environment
1. Install Node.js 20+ and Git.
2. Open this folder in VS Code.
3. Open Terminal in VS Code and run `npm install`.
4. Install Vercel CLI: `npm install -g vercel`.
5. Copy `.env.example` to `.env`.
6. Fill in `GOOGLE_SERVICE_ACCOUNT_JSON`, `GOOGLE_SHEET_ID`, `JWT_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`.
   - `GOOGLE_SERVICE_ACCOUNT_JSON` must be the complete one-line JSON value. Escape newlines in `private_key` as `\\n` in the JSON text.
   - Generate a long random JWT secret. Do not reuse your Google password.
   - Use a unique admin password of at least 12 characters.
7. Run `vercel dev` and open the local URL it prints.

## 3. Initialize the database once
After the app is running, open a terminal and run:

```bash
curl -X POST http://localhost:3000/api/setup
```

If your local Vercel URL is different, use that URL. Setup creates the tabs and first admin account. It refuses to run again once a user exists.

Then sign in using the `ADMIN_EMAIL` and `ADMIN_PASSWORD` values.

## 4. Deploy to Vercel
1. Push the project to a **private** GitHub repository.
2. Import that repository into Vercel.
3. In Vercel Project → Settings → Environment Variables, add:
   - `GOOGLE_SERVICE_ACCOUNT_JSON`
   - `GOOGLE_SHEET_ID`
   - `JWT_SECRET`
   - `ADMIN_EMAIL`
   - `ADMIN_PASSWORD`
   - `NODE_ENV` = `production`
4. Redeploy after adding environment variables.
5. Run setup once against the deployed URL:
   `curl -X POST https://YOUR-DOMAIN.vercel.app/api/setup`
6. Sign in. Create each intern account from the Team page.

## 5. Security checklist before inviting interns
- Keep the GitHub repository private.
- Never commit `.env`, service account JSON, or passwords.
- Share the Google Sheet only with the service account and people who truly need direct access.
- Use unique passwords and share them privately.
- Do not use public/shared computers for admin sessions.
- Test with dummy data and verify intern accounts cannot access clients or other interns' assigned candidates.
- Keep a separate backup of the spreadsheet.

## Troubleshooting
- `Google Sheets environment variables are missing`: check Vercel/local environment variables.
- `The caller does not have permission`: share the Sheet with the service account email as Editor.
- `Requested entity was not found`: check spreadsheet ID and API enablement.
- Login fails after deployment: confirm setup was run against the deployed URL and that environment variables are set for Production.
"# orgsol_recruitment_system" 
"# orgsol_recruitment_system" 
