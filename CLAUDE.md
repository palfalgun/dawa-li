# For AI coding sessions

Read `CONTEXT.md` before doing anything. It is the single source of truth for this project.

@CONTEXT.md

## Rules

1. **Know your track.** If the person has not said which track they are on (CONTEXT.md,
   section 3), ask. Change only the files that track owns. A shared file changes in its own
   small commit.
2. **Keep CONTEXT.md true.** When you change a decision, a data shape, a route, a setting,
   the folder layout or the status of a task, update CONTEXT.md in the same commit: tick
   the task in section 8, add a dated line to section 9, and change the "Last updated" line.
3. **Write decisions down even when no code changes.** If the person tells you about a new
   decision, a change of plan or something a doctor or organiser said, put it in CONTEXT.md
   and commit it, so the other session sees it on its next pull.
4. **Pull before you start a task**, and read CONTEXT.md again if it changed.
5. **The safety rules (CONTEXT.md, section 5.7) are fixed.** Do not weaken them. If a
   request would, say so and ask both owners first.
6. **Sentences the product speaks live only in `packages/core/src/packs/`.** Never generate
   or machine-translate a spoken sentence at run time.
7. **Before every commit:** `npm test` and `npm run typecheck`. `main` must start with
   `docker compose up --build` and no `.env` file.
8. **This repo is public.** Never commit `.env`, a key, a real person's phone number, or
   anything about a real patient.
9. **Commits.** Each person commits under their own GitHub name, never as Claude:
   `falgunPal` on the calls track, `adi-ray` on the counter and family track. If the person
   has not said who they are, ask. Before your first commit in a new clone run
   `git config user.name` and `git config user.email` with their name and their GitHub
   no-reply address: `falgunPal` and `falgunPal@users.noreply.github.com`, or `adi-ray`
   and `96347576+adi-ray@users.noreply.github.com`. Write a one-line commit message: no
   body, no "Co-Authored-By" line, no session link.
