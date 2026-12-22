# Vibling

**Use it: [vibling.vercel.app](https://vibling.vercel.app/)** · [Download for Mac and Windows](https://vibling.vercel.app/#/get)

Vibling warns you before free trials, subscriptions and bills charge you, puts every due date on one calendar,
and explains your cash flow (income, spending, loans, savings) in plain words with charts.
People can ask questions, report problems and suggest ideas in the Forum.

There are no accounts: each person's list is saved on their own device. A small server stores only what people choose
to share (forum posts, a linked calendar, the owner's announcements).
It installs as an app on Windows, Mac, iPad, iPhone and Android, and works offline.

The main site is the React + TypeScript app in `app/`. The earlier single-file site in `web/` is still published at
`/classic/`: it has the forum and the site owner's settings. Cash flow is a page of the main site (`/#/cashflow`).
The policy pages and downloads page are part of the main site. Old links (`#terms`, `#cashflow`, `#forum`, `/next/` and so on) go to the right place,
and anything a person saved in the classic site is brought over the first time they open the new one. New visitors start with an empty list and no example items; examples that older versions added automatically are removed once.

```
app/          the main site (React + TypeScript). See app/ENGINEERING.md
web/          the classic site, published at /classic/
  index.html    the classic app
  site.json     your published settings for the classic site, owner passcode
scripts/build-site.sh   builds both into site/ (main site at the root, classic at /classic/)
vercel.json   tells Vercel to run that script and publish site/
desktop/      the Windows and Mac app (ships the same built site)
.github/workflows/
  pages.yml     publishes the site to GitHub Pages whenever app/ or web/ changes
  desktop.yml   builds Vibling-Setup.exe and Vibling.dmg and attaches them to a GitHub Release
```

## 1. Put the website online (free, GitHub Pages)

1. Push this folder to a GitHub repository (for example `yourname/vibling`).
2. On GitHub, open the repository's **Settings**, then **Pages**. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Open the **Actions** tab. **Publish website** runs on every change to `app/` or `web/`; run it once by hand the first time.
4. Your site is at `https://yourname.github.io/vibling/`. To use your own domain, add it under **Settings**, then **Pages**, then **Custom domain**.

The site is also on Vercel (https://vibling.vercel.app/), which redeploys on every push. Any static host works: run `scripts/build-site.sh` and upload the `site` folder.

## 2. Become the owner

1. Open `https://yourname.github.io/vibling/classic/#admin`, or in the classic site press the gear (Settings) at the top, then **Sign in as the owner**.
2. Create your **owner passcode**. Whoever knows it can open Admin and is never charged.
3. In Admin, open **Settings** (or the gear, then **Site settings**) and fill in your website address and your GitHub repository (`yourname/vibling`).
4. Open **Publish**, press **Download site.json**, and upload it to the `web` folder of your repository
   (on GitHub: open `web`, choose **Add file**, then **Upload files**, then **Commit changes**). The site updates in about a minute.

Every change you make in Admin (About page, My payments look, plans and prices, common answers, announcement, settings) shows on your device
right away. To make it live for everyone, repeat step 4.

Then, on the main site, open **Settings**, press **Site owner sign-in** at the bottom and enter the same passcode.
On that device **Settings** becomes **Admin** with your owner tools, and in the Forum you can pin, mark answered and delete
any post, and your replies are labelled **Vibling**. Nobody else sees Admin. Sign in once on each device you use.

## 3. Windows and Mac downloads

1. In the **Actions** tab, open **Build desktop apps**, press **Run workflow** and type a version (like `1.0.0`).
2. About 10 minutes later the repository has a Release with **Vibling-Setup.exe** (Windows 10 and 11) and **Vibling.dmg** (Apple silicon and Intel Macs).
3. Once your repository is in Admin, then Settings, the **Get the app** page shows **Download for Windows** and **Download for Mac** buttons pointing to the latest release.

The builds aren't code-signed yet, so the first time you open them:
- **Windows** shows "Windows protected your PC". Choose **More info**, then **Run anyway**.
- **macOS** says it can't check the app. Open **System Settings**, then **Privacy & Security**, and choose **Open Anyway**.

To remove those warnings, sign the apps: a Windows code-signing certificate, and an Apple Developer ID
(Apple Developer Program, US$99 a year) with notarization. electron-builder supports both through repository secrets
(`CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`).

The desktop app runs the same web app from inside itself (on `http://localhost:47321`), so it works offline.
It reads `site.json` from your live website when online, so your About page and prices stay current without a new download.
The Mac app can also read Mac Calendar and keep a "Vibling" calendar up to date.

To try the desktop app on your own computer: install Node.js, then in `desktop/` run `npm install` and `npm start`.

**Updates:** from version 1.3.6 the desktop app loads the latest website from https://vibling.vercel.app each time it
opens, and checks every 15 minutes while it's open (it reloads while the window is in the background). Lists stay
on the computer, and offline it uses the copy it kept last time. A new download is only needed for changes to the
app itself (its window, Mac Calendar access, notifications).

## 4. iPad and iPhone

Open the website in **Safari**, tap **Share**, then **Add to Home Screen** (keep **Open as Web App** on), then **Add**.
Vibling then opens full screen from its own icon, like any app: a plain top bar, the tab bar at the bottom, works offline,
and can send notifications (iOS / iPadOS 16.4 or later; turn on **Browser notifications** in Customize inside the app).
Safari shows a small tip about this until it's dismissed.

The Home Screen app keeps its own storage, separate from Safari. To move a list made in Safari: **Settings → Copy my list**
in Safari, then **Paste my list** in the app.

A listing in the App Store is a separate step: it needs the Apple Developer Program (US$99 a year), a Mac with Xcode,
and a wrapper such as Capacitor around the site, then App Review.

## 5. Link to Apple Calendar, Google Calendar and Outlook

In the main site, **Link to my calendar** (on Payments and Calendar) gives each person a private calendar link that
Apple Calendar, Google Calendar and Outlook subscribe to. It updates by itself when they change their list.
The link is served by your Vercel site (`api/cal.js`), which needs a small free database. Do this once:

1. Open your project on [vercel.com](https://vercel.com/dashboard) (the one for `vibling`), then the **Storage** tab.
2. Click **Create Database**, choose **Upstash for Redis** (from the Marketplace), keep the free plan, and create it.
3. When it asks which project to connect, choose your `vibling` project (all environments). Vercel adds the
   database keys to the project for you (`KV_REST_API_URL` and `KV_REST_API_TOKEN`).
4. Open **Deployments**, click **⋯** on the newest one, then **Redeploy**.

Until then, people who try to link see “Calendar linking isn’t available on this website yet” and can still use
**Download a file**. Every copy of the app (GitHub Pages, desktop, phones) uses the feed at `https://vibling.vercel.app`.

What gets stored: for each person who turns linking on, the calendar file of their active trials and payments,
under a random private link, plus a hash of a key only their device has. It's replaced when their list changes,
deleted when they turn linking off, and expires after about 13 months without updates.

*Classic site only:* the classic site at `/classic/` can also sign in to Google Calendar directly. That needs a Google
OAuth client ID (Google Cloud console → enable the Google Calendar API → create a **Web application** client with your
site's origin and `http://localhost:47321`), pasted in classic Admin → Settings. Google must review the app before
more than 100 people can use it, so the calendar link above is the easier option.

## 6. Forum

The **Forum** tab lets anyone ask a question, report a problem or share an idea, and reply, with no account. Posts are
public and stored in the same Upstash database as the calendar link (section 5): until that database is connected in
Vercel, the forum says it isn't open yet.

- **Moderate:** sign in as the owner (section 2). Then you can pin a post, mark it answered, and delete any post or reply.
- **Spam limits:** 6 posts or replies per 10 minutes from one address, 300 a day in total, at most 3 links per message,
  and a hidden field that catches simple bots.
- People can delete their own posts and replies from the device they wrote them on.

## 6b. Announcements

Signed in as the owner (section 2), open **Admin → Announcements**, write the message, add a link if you like
(`https://…` or a Vibling page such as `#/forum`), choose a style and how long to show it, then **Post announcement**.
It appears at the top of Vibling for everyone within about 30 seconds; each person can close it. Up to 3 at a time;
remove one from the same card. Uses the same Upstash database as the forum.

## 6c. Chrome, Edge and Google search

- **Install from Chrome or Edge:** Vibling offers an **Install** button itself when the browser allows it, or use the
  install icon in the address bar. It then opens in its own window with the other apps. Steps are on the Download page.
- **Showing up in search:** the site has a sitemap, a search-readable intro and structured data, and the
  *Tell search engines* workflow notifies Bing (which also feeds DuckDuckGo, Yahoo and Ecosia) after every update.
  For **Google**: open https://search.google.com/search-console, **Add property → URL prefix**, enter
  `https://vibling.vercel.app/`, choose **HTML tag**, and send me the `content="…"` code (or add the tag to
  `app/index.html`). After it's verified, submit `sitemap.xml` under **Sitemaps**, then use **URL inspection →
  Request indexing** on the home page. For Bing, https://www.bing.com/webmasters can import the site from
  Search Console. New sites usually show up within a few days to a few weeks.

## 7. Payments (Stripe)

Admin, then **Payments and plans**, has step-by-step instructions: make a Stripe Payment Link for each plan, paste it in,
and generate each plan's unlock code. Stripe needs an adult (18+) as the account holder.

Because Vibling has no server, plans are unlocked with a code shown after payment, and the check happens in the browser.
That's fine to start with; to stop people sharing codes or to manage seats properly you'd later add a small server
(for example Stripe webhooks with Supabase or Firebase).

## 8. Android app on Google Play

The Android app (`android/`) opens https://vibling.vercel.app full screen as its own app (a *Trusted Web Activity*), so
it always shows the latest website and shares the list with Chrome on that phone. App ID: `com.vibling.app`.

**One-time: the signing password.** The upload key `android/upload-key.p12` is encrypted. Its password was given to
you once; keep it in a password manager. Add it to GitHub: open the repository, **Settings → Secrets and variables →
Actions → New repository secret**, name it `ANDROID_KEY_PASSWORD`, paste the password, **Add secret**.

**Build:** **Actions → Build Android app → Run workflow**, type a version (1.0.0 first, then higher each time).
The release named *Vibling for Android* has **Vibling.aab** (for Google Play) and **Vibling.apk** (to try on a phone).

**Google Play Console** (https://play.google.com/console/signup):
1. Create a developer account: **Personal**, US$25 once. You must be 18 or over, so a parent or guardian signs up and
   verifies their ID; their name is shown as the developer. Google also asks you to verify an Android phone.
2. **Create app**: name Vibling, App, Free. Fill in the store listing and the App content forms with
   `android/store-listing/LISTING.md` and the pictures in that folder.
3. **Test and release → Testing → Closed testing → Create track**, then **Create new release**, upload
   **Vibling.aab**, and roll it out. New personal accounts must have **at least 12 testers opted in for 14 days in a
   row** before Google allows a public release: add friends' and family's Gmail addresses as testers and send them
   the opt-in link.
4. After the first upload, open **Test and release → App integrity → App signing**, copy the **SHA-256 certificate
   fingerprint** of the *App signing key*, and add it to `app/public/.well-known/assetlinks.json` (or send it to
   me). Without it, the app from Google Play shows a small browser bar at the top.
5. After the 14 days: **Dashboard → Apply for production**, answer the questions, then release to **Production**.
   Reviews usually take a few days.

**Paid plans:** if paid plans unlock features inside the Android app, Google requires Google Play Billing for that
(15% fee for the first US$1M a year). Payments made on the website with Stripe are fine.

## Privacy

Vibling has no server and no analytics. Each person's payments, money numbers and calendar stay in their browser
(or in the desktop app). **My payments**, then **Back up**, saves a file they can **Restore** on another device.
Google Calendar sync talks directly from the person's device to Google.

## Policy pages

Terms, Privacy, Refunds and Contact are pages of the main site, and so is Download (the Download button in the top bar) (`/#/terms`, `/#/privacy`, `/#/refunds`, `/#/contact`, `/#/get`), linked at the bottom of every page. The old addresses (`/#terms` and so on) open them too. They read your business name, support email, state and country, and Stripe customer portal link from `site.json`. Fill in your business name, support email, state and country, and Stripe customer portal link in the classic site's **Admin → Settings**, then publish. Stripe checks your site for these before it turns on live payments. They're a plain-language starting point, not legal advice.

## Vercel

`vercel.json` makes Vercel build and serve the same site as GitHub Pages (`scripts/build-site.sh`, output `site/`). In the Vercel project, leave **Root Directory** empty and set **Framework Preset** to **Other** so this file is used.
