byBadusha portfolio + admin panel, for GitHub + Vercel + Supabase
=================================================================

PART 1: SUPABASE (stores your photos, text and messages)
1. Go to supabase.com, sign in, click "New project". Choose a name, a database
   password (save it somewhere) and the region closest to you. Wait ~2 minutes.
2. Left menu > SQL Editor > New query. Open the file setup.sql from this folder,
   copy ALL of it, paste it in, and press Run. It should say "Success".
3. Open Project Settings > API Keys. Keep this page open, you need three values:
      Project URL ........ looks like https://abcdxyz.supabase.co
                           (shown on the Connect button at the top, or Settings > Data API)
      Secret key ......... starts with sb_secret_...  (create one with "New secret key" if none)
   The secret key is like a master password. Never post it anywhere except Vercel.
   If your project only shows the older keys, use the "service_role" key instead.

PART 2: GITHUB
4. Unzip this folder.
5. Go to github.com/new and create a PRIVATE repository.
6. Click "uploading an existing file", open the unzipped folder, select everything
   INSIDE it (api, data, public, package.json, vercel.json, setup.sql, README.txt)
   and drag it in. Click "Commit changes".

PART 3: VERCEL
7. Go to vercel.com/new and Import that repository.
8. Before you press Deploy, open "Environment Variables" and add these three:
      ADMIN_PASSWORD       a password you choose for your admin panel
      SUPABASE_URL         your Project URL
      SUPABASE_SECRET_KEY  your secret key (sb_secret_...)
9. Press Deploy.

DONE
  Your portfolio:   https://YOUR-PROJECT.vercel.app
  Your admin panel: https://YOUR-PROJECT.vercel.app/admin

HOW TO EDIT
  Profile picture ....... Profile and text > About photo > Change photo
  Home page picture ..... Profile and text > Home photo > Change photo
                          (use a PNG with the background removed)
  Your designs .......... Photos > Add photos / Change photo / Remove
  What you do ........... Services > Add service / Remove
  Your software ......... Skills > Add skill / Remove
  Name and all text ..... Profile and text
  Instagram, WhatsApp ... Contact
  Visitor messages ...... Messages
Always press the orange "Save changes" button, then refresh your site.
After you change an environment variable in Vercel, redeploy (Deployments > ... > Redeploy).

FORGOT THE PASSWORD YOU CHANGED IN THE ADMIN PANEL?
  Supabase > Table Editor > kv > delete the row whose key is "auth".
  The ADMIN_PASSWORD from step 8 works again.

FREE PLAN NOTE
  Supabase pauses free projects after about a week with no activity. Visiting your
  admin panel or site now and then keeps it awake; if it ever pauses, press
  "Restore project" in the Supabase dashboard.
