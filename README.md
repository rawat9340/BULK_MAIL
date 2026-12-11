# BulkMail — send job-application emails from your college Outlook account

A small app that runs **only on your own PC** (localhost). You keep a spreadsheet of HRs and
recruiters, write email templates with placeholders like `{HRName}`, `{Company}` and `{RoleName}`,
and send personalised emails one by one through your **college Microsoft 365 / Outlook** mailbox.

Based on [vedantmagarde/Bulk-Mails](https://github.com/vedantmagarde/Bulk-Mails), with every
external service removed:

| | Original | This version |
|---|---|---|
| Database | MongoDB (optional) + local files | **Local JSON files only** (`server/data/`) |
| 24h send counter | Redis (optional) + local file | **Local file only** |
| Background queue | BullMQ + Redis (optional) | **In-browser queue only** |
| Hosting | Localhost | **Localhost only**, backend bound to `127.0.0.1` |
| Sending | Microsoft Graph (`/me/sendMail`) | Same: your Outlook account, after you sign in |

Nothing is uploaded anywhere except the emails themselves, which go out through Microsoft.

## Features

- **Recipient spreadsheet**: add columns such as `HRName`, `Company`, `RoleName`, `JobLink`,
  import a CSV, drag-to-fill cells, select rows to send.
- **Templates**: rich-text editor, click-to-insert placeholders, many saved templates.
- **Safe sending**: emails go one at a time with a random delay between them (you set the range),
  live status per row, auto-retry on Microsoft rate limits, and a rolling 24-hour sent counter.
- **Schedule** sends for later, and a **Follow-up manager** that reminds you to follow up after N days.
- **Auto-save** of everything to `server/data/*.json` (git-ignored, never committed).

---

## Setup on Windows (one time)

### 1. Install Node.js
Download and install the **LTS** version from <https://nodejs.org>. Accept the defaults.

### 2. Get the code
```bat
git clone https://github.com/rawat9340/BULK_MAIL.git
cd BULK_MAIL
```
(Or on GitHub click **Code → Download ZIP** and extract it.)

### 3. Register the app with Microsoft (so it can send from your college mail)
The app signs you in with Microsoft and asks for permission to send mail as you. For that
Microsoft needs an "app registration" ID. It is free.

1. Go to <https://entra.microsoft.com> and sign in **with your college email**.
   (If you are refused, try <https://portal.azure.com> instead, or sign in with a personal
   Microsoft account; see *Troubleshooting* below.)
2. **Applications → App registrations → New registration**.
3. Name: `BulkMail` (anything is fine).
4. Supported account types: **Accounts in any organizational directory and personal Microsoft accounts**.
5. Redirect URI: platform **Single-page application (SPA)**, URL `http://localhost:5173`.
6. Click **Register**, then copy the **Application (client) ID** shown on the overview page.
7. Open **API permissions → Add a permission → Microsoft Graph → Delegated permissions**,
   tick **User.Read** and **Mail.Send**, and click **Add permissions**.

### 4. Install and configure
Double-click **`Setup.bat`**. It installs everything and creates two private settings files:

- `client\.env`: open it in Notepad and paste your ID:
  ```env
  VITE_AZURE_CLIENT_ID=paste-your-application-client-id-here
  VITE_AZURE_TENANT_ID=common
  VITE_API_URL=http://127.0.0.1:5000
  ```
- `server\.env`: nothing to change.

`.env` files are listed in `.gitignore`, so they are never pushed to GitHub. There are no
passwords in them: you sign in to Microsoft in the browser each time.

---

## Running it

- **Start:** double-click **`Launch-Mail-App.bat`**. It starts the backend (port 5000) and the
  website (port 5173) in the background and opens <http://localhost:5173>.
- **Stop:** double-click **`Stop-Mail-App.bat`**.
- Logs are written to the `logs\` folder if something goes wrong.

### Start automatically with Windows
1. Press `Win + R`, type `shell:startup` and press Enter.
2. In that folder create a shortcut with this target (use your own folder path):
   ```
   wscript.exe //nologo "E:\BULK_MAILS\Launch-Mail-App.vbs" /background
   ```

BulkMail then starts hidden each time you sign in, without opening a browser window.
To turn this off, delete the shortcut from `shell:startup`.

Or by hand in two terminals:
```bat
cd server && npm start
cd client && npm run dev
```

**First run:** click *Sign in with Microsoft*, use your college email, and accept the permission prompt.

**Try it without sending anything:** open <http://localhost:5173/?demo=true>. In demo mode
sends are simulated; outside demo mode the app never pretends to send.

### Recommended sending habits
Keep the random delay at a minute or more between emails and stay well under ~300 emails a day
(the counter in the top bar turns amber/red as you approach that). College mailboxes that
send too fast can get temporarily blocked by Microsoft.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| *"Need admin approval"* after signing in | Your college has blocked students from approving apps. Ask college IT to approve the app for **Mail.Send**, or register the app inside your college's directory (step 3 signed in with the college account) and set `VITE_AZURE_TENANT_ID` to your college's *Directory (tenant) ID*. |
| Can't create an app registration with the college account | Create a free Microsoft account / Azure account with a personal email, register the app there (step 3), and keep "any organizational directory and personal accounts" selected. You still sign in to *BulkMail* with your college email. |
| `AADSTS50011` redirect URI mismatch | The redirect URI must be exactly `http://localhost:5173` with platform **SPA**. |
| Page loads but data doesn't save | The backend isn't running. Run `Stop-Mail-App.bat` then `Launch-Mail-App.bat`, or check `logs\backend.log`. |
| Port already in use | Run `Stop-Mail-App.bat`. |
| Your college uses Gmail, not Outlook | This app sends through Microsoft only. |

## Where your data lives
`server\data\` holds `templates.json`, `recipients.json`, `outreach_vault.json` (sent history for
follow-ups), `stats.json` and `settings.json`. Back up that folder if you want to keep your history.
Delete it to start fresh.

## Project layout
```
client/   React + Vite website (sign-in, spreadsheet, templates, sending through Microsoft Graph)
server/   Small Express API that saves everything to server/data/*.json
Setup.bat, Launch-Mail-App.bat, Stop-Mail-App.bat   Windows helpers
```
