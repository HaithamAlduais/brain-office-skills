# Release: from the test branch to the live site

Read by the master (SKILL.md) only when the person asks for a release in their own words («release», «put it live», «ship»). A release is a decision, never a check: nothing here starts by itself, and every step that touches the live site waits for the person's yes.

## 1. Read how THIS product releases, and use only that path

Read, and do not guess:
- the README;
- the root `AGENTS.md` and `brain/AGENTS.md`;
- `brain/test-site.md`;
- the workflows under `.github/workflows/`;
- the deploy settings in the repository (`vercel.json`, `netlify.toml`, `fly.toml`, a `Dockerfile`, a deploy script);
- the tags and releases (`gh release list`, `git tag --sort=-creatordate | head`).

Then say the path in three lines: what moves the code to live (a pull request from the test branch to the live branch, a tag, a deploy command), what moves the database, and who merges.
- **If the product has a path, use only that one.** Never invent a second way to live.
- **If it has none,** stop and say so. The person decides the path, and you write it into `brain/decisions/` before the first release.

## 2. List what goes live

For the person, in plain words, from the test branch's commits since the last release (`git log --oneline <live>..<test>`):
- every order on test since then, by its issue and title;
- every database change, with whether it can be undone;
- every change that touches money, a price, a reward, permissions, sign-in or real users' messages;
- anything on test that is **not** meant to go live yet. Name it, and ask whether to hold the release or hold that change back.

## 2b. Prove the whole release before anything live is touched

- **One combined build of everything going out,** at the test branch's head, with the product's own checks, run here. A failure is «not ours» only when the same test fails by name on the live branch too.
- **A dry run of every database change** against a copy or the product's own dry-run command, in the order it will run on live.
- Say both results to the person in the list of section 2.

## 3. Write the way back before anything live is touched

One short file, `brain/releases/<YYYY-MM-DD>.md`, written and shown to the person before the release. It holds:
- the live commit now (`git rev-parse origin/<live>`) and how to put it back: the product's own rollback, a revert pull request, or a redeploy of that commit;
- for each database change: its undo, or «cannot be undone» with what that means for real users;
- who can do each step, and where.

If any step has no way back, say so plainly, and go on only on a yes the person gives after reading it.

## 4. The database first, where the product's path allows it

- A database change goes to live before the code that needs it, when its new definitions are safe for the code already running there. Otherwise it goes in the same sitting, in the order the product's path gives.
- Use only the product's own command for the live database, with the person's word.
- You never hold the live database's address or password: the person or the product's release workflow does.

## 5. The release itself

Follow the product's path step by step, on the person's yes at the step that touches live. Where the path is a pull request from the test branch to the live branch:
- open it with the list of section 2 and the way back of section 3 in its body;
- the person merges it.
- Only open it yourself when the person asked for that in their words. Even then, never merge it.

## 6. Look at the live site, then hand the person their list

1. **Without signing in,** look at the live site:
   - its home page and the public pages the release touched, at 1280 and 390;
   - its version line, if the product shows one, which must name the released commit;
   - `/brain` must answer «Not found» there.
2. Say what you saw, and what you could not see.
3. **Hand the person their list:** what only they can look at, because it needs a real sign-in, a real payment or a real user's view. For each line: where to go, as which role, and what they should see.
4. Write the result into `brain/releases/<YYYY-MM-DD>.md`: done, seen, not seen.
5. **Bring the map up to date,** by a record's pull request into the test branch (`github.md`, 3.5 C; `map.md`): the stage `released` in the `order.json` of every order that went live, and the pictures of every screen taken again (`pages.md`, 5.7).

## 7. If something is wrong on live

Say it at once, in one line, with what you saw. Then offer the way back of section 3 as the first choice, and act only on the person's yes.
