---
name: feedback_project_map_updates
description: "After changing the repo's files, update the user's private project-map page (same URL every time) with scripts/project-map/project-map.js and give them the link — they review changes on it from their phone."
metadata:
  node_type: memory
  type: feedback
  modified: 2026-12-25
---

The user follows sessions from their phone (Claude remote), where there's no file browser. They review the repo and
every uncommitted change on one private page:

**https://claude.ai/artifact/Km4QX1guTwNLq8JsewyhiF** — artifact slug `97eb5209-7c24-4452-9d17-e1311fcdb738`, title
"Personal Copilot project map". Always update this artifact; never create a new one.

**Why:** asked 2026-12-24 ("give me this updated when you make changes") and 2026-12-25 ("all new sessions give me the
url you are giving me").

**When:** after any change to the repo's files: code, docs, plans or config. That includes a commit, after which the
page shows nothing uncommitted. Not after a turn that changed nothing.

**How:**
1. Run `node scripts/project-map/project-map.js "<what changed, a few words>"`. It writes the page to
   `scripts/project-map/out/index.html`, which is gitignored and inside the repo so the session is allowed to attach
   it, and prints that path.
2. Run `get_artifact` on the slug for its current version.
3. Run `publish_files` with that slug and `base_version`: `as: index.html`, `path:` the printed path. Leave out
   `shared_live`, because the page is private to the user (`read: owner`). Never share it.
4. Tell the user in one line, with the link above. Say "updated", never "published", because the page stays private.

Without the `claude-artifacts` tools (some clients lack them), say so instead of skipping it silently.

**The page is finished; don't redesign it.** `scripts/project-map/template.html` is the design, and the script only
fills in fresh data. The layout the user asked for:
- a Folders | All files switch, with Folders the default;
- the tree starts closed and shows only folders; a folder's own files sit behind an "N files" row when it has
  subfolders;
- each folder shows "N added · N modified · N deleted" in green, amber and red;
- a folder whose every file was deleted is red and struck through; other changed folders are amber;
- each changed file shows its +added −deleted line counts, and tapping it opens the diff in a popup window;
- no separate list of changes above the tree.

Change the template only when the user asks for a change to the page.

**Folder notes:** the one-line notes under folders are `scripts/project-map/notes.json`, keyed by folder path. Add one
for a new top-level or service folder, and fix one that no longer describes its folder.

**Safety:** the page shows only files git tracks or would track, so it never includes `.env`, `secrets/` or other
ignored files. Keep it that way.
