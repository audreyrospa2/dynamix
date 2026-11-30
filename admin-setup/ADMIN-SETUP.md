# Admin setup (one time, about 15 minutes)

The admin lives at **https://plus.onesparklabo.org/admin/**. The client edits text and images there and presses
**Publish**. The admin saves the edits into the GitHub repository (`src/data/overrides.json` and
`public/images/uploads/`), which starts your existing GitHub Action. About 2 minutes later the site is rebuilt and live.
The public site stays 100% static, so it is just as fast and safe as before.

## 1. Create a GitHub access token
GitHub → your profile photo → **Settings** → **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**.

- **Resource owner:** audreyrospa2
- **Repository access:** *Only select repositories* → **dynamix**
- **Permissions → Repository permissions:** **Contents: Read and write**, **Actions: Read-only** (Metadata is added automatically)
- **Expiration:** 1 year (put a reminder in your calendar; when it expires the admin shows a warning)

Copy the token (it starts with `github_pat_`). It is shown only once. Do not give it Workflows permission: that keeps
it unable to change your deploy workflow.

## 2. Create a password hash for each person
In the project folder:

```bash
node admin-setup/make-hash.mjs
```

Type the password twice (it is hidden). It prints a line starting with `pbkdf2$sha256$…`. Repeat for each person.
The password itself is never stored anywhere, only this hash.

## 3. Create the config file on the server (outside the website folder)
In cPanel → **File Manager** → open your **home** folder (the one that contains `public_html`) → **+ File** →
`dynamix-admin-config.php` → **Edit** → paste the contents of `admin-setup/dynamix-admin-config.example.php` and fill in
the emails, hashes and token. Then right-click the file → **Change Permissions** → `600`.

Keep it **outside** `public_html` so it can never be downloaded. The admin refuses to use a config file inside the web root.

## 4. Deploy
```bash
git add -A
git commit -m "Add admin"
git push
```
Wait for the green tick in GitHub → Actions. Then open `/admin/` and sign in.

## 5. First test
Change one sentence, press **Publish changes**, wait about 2 minutes (the status badge turns to **Live**), reload the website.

## Good to know
- **Undo:** every publish is a normal Git commit. In the admin use *Reset to original* per field, or `git revert <commit>`.
- **What the client can change:** all text, the search/SEO titles and descriptions, the contact details, and images. Links, layout, colours and the
  list of pages stay under your control (that is intentional).
- **Images:** the admin shrinks and converts uploads to WebP. For a swapped image to look right it should have a similar shape to the one it replaces.
- **Logs:** `dynamix-admin-data/audit.log` (next to the config file) records sign-ins and publishes, and `error.log` records problems.
- **Security:** sign-in is rate-limited (5 failures then a 15-minute pause), sessions expire after 1 hour idle, every request is CSRF-protected, and all
  edits are re-validated at build time, so no one can inject scripts or links through the admin.
- **Branch protection:** if you turn on "require pull request" for `main`, the admin cannot publish. Leave it off, or allow the token to bypass.
- **Changing a password:** make a new hash and replace it in the config file.
