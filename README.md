# Unitime

Shared weekly schedule app: see when your whole group is free. Static frontend (vanilla JS) + Supabase (auth, Postgres, RLS) + Brevo (auth emails over SMTP), hosted on Netlify.

```
public/              deployed as-is
  index.html
  css/styles.css
  js/config.js       Supabase URL + anon key (generated on Netlify)
  js/api.js          data layer: Supabase, or localStorage demo mode
  js/app.js          UI, state, events
supabase/schema.sql  tables, triggers, RLS policies
supabase/002_chat.sql  messages table + Realtime
scripts/build-config.mjs   writes js/config.js from env vars at build time
netlify.toml
```

## 1. Try it locally (demo mode)
`npm run dev` (or `python3 -m http.server 8000 --directory public`), open http://localhost:8000. With no keys it runs on fake data in your browser.

## 2. Supabase
1. Create a project, then run `supabase/schema.sql` in SQL Editor.
2. Project Settings > API: copy the Project URL and the anon/publishable key.
3. For local testing against the real backend, paste both into `public/js/config.js` (don't commit them if the repo is public; the anon key is safe to expose, but keep the file tidy).

### Chat
After `schema.sql`, also run `supabase/002_chat.sql`. It adds the `messages` table, the RLS rules and turns on Realtime for it. If the last line errors, enable it in Database > Replication instead.

### Live schedule editing
After `schema.sql` (and `002_chat.sql`), run `supabase/003_live_editing.sql`. It adds the `enabled` column, the "update own slots" policy and turns on Realtime for `blocks`. If the last line errors, enable it in Database > Replication instead.

In the app, open the calendar with **You** highlighted:
- drag the top or bottom edge of a slot to resize it (15-minute steps; arrow keys work too when a handle is focused)
- drag across an empty part of a day to add a slot, then name it
- the eye button switches a slot off for the week (it stops counting as busy but is kept); click a slot to rename, move or delete it
- changes from groupmates appear within a moment with a short highlight, and a green dot marks who has the group open

Then run `supabase/004_quarter_hours.sql` to allow 15-minute slots (it changes `start_h` / `end_h` from whole hours to decimal hours, so existing data is kept). Slots snap to 15 minutes while dragging, a label shows the exact time, and Shift + Up/Down on a focused handle moves it a whole hour.

Demo mode simulates this: a fake friend edits their slots every few seconds, and a second browser tab stays in sync.

### Friends
Run `supabase/005_friends.sql`, then `supabase/006_friends_by_username.sql`. The first adds the `friendships` table plus two functions. In the app, click **Add friend** under **Friends** in the sidebar and type their user name (the display name they signed up with). They accept from their own Add friend window; accepted friends show in the Friends list and can chat with you and see your schedule. Display names aren't unique, so if two people share a name the app says so instead of guessing. Demo mode has a few fake people (Ria, Paolo) and one request already waiting.

## 3. Brevo SMTP (auth emails)
Brevo: SMTP & API > SMTP > generate an SMTP key. Supabase: Authentication > Emails > SMTP Settings, enable custom SMTP:
- Host `smtp-relay.brevo.com`, port `587`
- Username: your Brevo SMTP login; password: the SMTP key (not the API key)
- Sender: an address or domain verified in Brevo

## 4. Deploy to Netlify
1. Push this folder to GitHub, then Netlify > Add new site > Import from Git. `netlify.toml` sets the build command and publish dir.
2. Site settings > Environment variables: add `SUPABASE_URL` and `SUPABASE_ANON_KEY`. Redeploy.
3. Supabase > Authentication > URL Configuration: set Site URL to your Netlify URL and add it (plus `http://localhost:8000`) under Redirect URLs. Without this, confirmation links point to the wrong place.

Never put the `service_role` key or any Brevo key in the frontend or in Netlify env vars used by the build.
