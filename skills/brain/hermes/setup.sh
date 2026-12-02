#!/usr/bin/env bash
# The office in Hermes, set up on a Hermes home with Hermes's own commands:
#   · the board `office`;
#   · five roles, each a profile the board assigns tasks to: sketcher, eyes, builder, checker, founder — each with its
#     instructions (roles/preamble.md and roles/<role>.md, as the profile's SOUL.md), Hermes's own container (Docker)
#     as the place where its commands and files run, its settings pinned;
#   · each role's model from the settings (roles.<role>.model, and its endpoint), no memory kept between tasks, no
#     skill of its own making, no fallback to a model the settings do not name — then PROVEN with real calls;
#   · two more, the merger and the cleaner, each only once its entry in the settings names its hour (roles.<role>.at);
#   · the board's own settings: no planner of its own, one task at a time a role, only the office's roles started by it,
#     no review lane of its own (the office's checker is the reviewer).
# Run it twice: the second run changes nothing. `--undo` takes it all off again. When a new model comes: change the
# role's model in the settings, and run this again.
#
#   bash skills/brain/hermes/setup.sh [--hermes <its program>] [--image <a Docker image>] [--settings <~/.office/office.json>]
#                               [--dry-run] [--undo] [--force] [--no-prove]
#
# THE SIGN-IN. The roles run on the sign-ins and keys of the Hermes home's own profile. Hermes shares an OAuth sign-in
# between profiles by design (a named profile with no store of its own borrows the root's; a refresh is written back
# under the root's lock), and a profile with no entry of its own reads the root's key pool. So the profiles are made
# fresh, never cloned. This script never opens, copies or prints a sign-in store or a key: it only asks whether a
# store is THERE. A model's key is named in the settings (key_env), never written: the owner adds it to the home.
# THE KEYS. No GitHub key and no model key goes into any role's container: the dispatcher does every write to GitHub.
# The sketcher and the checker get, by name only, the test site's sign-in variables the settings name.
# It touches only what it made: a profile named like a role that it did not make is refused, never changed.
set -u
hermes=${HERMES:-hermes}
image=""
dry=0
undo=0
force=0
prove=1
settings_file="$HOME/.office/office.json"
while [ $# -gt 0 ]; do
  case "$1" in
    --hermes) hermes=${2:?--hermes needs a program}; shift 2 ;;
    --image) image=${2:?--image needs a Docker image}; shift 2 ;;
    --settings) settings_file=${2:?--settings needs a file}; shift 2 ;;
    --dry-run) dry=1; shift ;;
    --undo) undo=1; shift ;;
    --force) force=1; shift ;;
    --no-prove) prove=0; shift ;;
    -h|--help) sed -n '2,28p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "setup.sh: unknown argument: $1 (see --help)" >&2; exit 2 ;;
  esac
done
here=$(cd "$(dirname "$0")" && pwd)
roles="sketcher eyes builder checker founder"
daily="merger cleaner"   # each one of the office's roles only while the settings name its hour
tested="0.23.1"
board=office
mark=.office-role
home_dir=${HERMES_HOME:-$HOME/.hermes}
saved="$home_dir/.office-setup.json"
err=$(mktemp)
trap 'rm -f "$err"' EXIT
changed=0
kept=0

say() { printf '%s\n' "$*"; }
fail() { say "✗ $*"; exit 1; }
# a read of Hermes: its words on standard output, nothing changed
ask() { "$hermes" "$@" 2>"$err"; }
# a change made by Hermes's own command (printed, not run, with --dry-run); a failure ends the run, loudly
change() {
  changed=$((changed + 1))
  if [ $dry = 1 ]; then say "  would run: hermes $*"; return 0; fi
  "$hermes" "$@" >/dev/null 2>"$err" || fail "hermes $*: $(tail -n 3 "$err" | tr '\n' ' ' | cut -c1-300)"
  say "  done: hermes $*"
}
keep() { kept=$((kept + 1)); say "  kept: $*"; }
json_of() { ask -p "$1" config get "$2" --json | tr -d '\n'; }
# the same value. A wanted value that is JSON (true, false, null, a number, a list, an object) is compared as JSON only,
# so a «false» Hermes would keep as the text "false" never reads as done; any other is compared as text
same() {
  case "$2" in
    true|false|null|\[*|\{*|-[0-9]*|[0-9]*)
      node -e 'const c=(v)=>Array.isArray(v)?"["+v.map(c).join(",")+"]":v&&typeof v==="object"?"{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+c(v[k])).join(",")+"}":JSON.stringify(v);try{process.exit(c(JSON.parse(process.argv[1]))===c(JSON.parse(process.argv[2]))?0:1)}catch{process.exit(1)}' "$1" "$2" 2>/dev/null ;;
    *) [ "$1" = "\"$2\"" ] || [ "$1" = "$2" ] ;;
  esac
}
# a file of its own is never written through a link
nolink() { [ ! -L "$1" ] || fail "$1 is a link: not changed"; }
marked() { [ -f "$1/$mark" ] && [ ! -L "$1/$mark" ]; }
# what it made and what stood before, in $saved: the earlier values of the settings it changes (kept once, for --undo)
# and whether it made the board; written whole through a file of its own, never through a link
record() {     # <node code on s> <args…>
  [ $dry = 1 ] && return 0
  nolink "$saved"
  node -e 'const fs=require("fs");const [f,code,...a]=process.argv.slice(1);let s={};try{s=JSON.parse(fs.readFileSync(f,"utf8"))}catch(e){if(e.code!=="ENOENT")throw e}s.before??={};new Function("s","a",code)(s,a);const t=f+".new";try{fs.unlinkSync(t)}catch{}fs.writeFileSync(t,JSON.stringify(s,null,1)+"\n",{mode:0o600,flag:"wx"});fs.renameSync(t,f)' "$saved" "$@" || fail "$saved is not written"
}
remember() { record 'const [k,v]=a;if(!(k in s.before))s.before[k]=v===""?null:JSON.parse(v)' "$1" "$2"; }   # <key> <its value now, as JSON>
recorded() { [ -f "$saved" ] && node -e 'const s=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));process.exit(s[process.argv[2]]===true?0:1)' "$saved" "$1" 2>/dev/null; }
setting() {    # <profile> <key> <value> [pin] — set when it is not that value (or always once, pinned in a new profile), then read back
  local now
  now=$(json_of "$1" "$2")
  if [ "${4:-}" != pin ] && same "$now" "$3"; then keep "$1: $2 = $3"; return 0; fi
  [ "$1" = default ] && remember "$2" "$now"
  change -p "$1" config set "$2" "$3"
  [ $dry = 1 ] && return 0
  same "$(json_of "$1" "$2")" "$3" || fail "$1: $2 does not read back as $3 after its write"
}
soul_of() { cat "$here/roles/preamble.md"; printf '\n'; cat "$here/roles/$1.md"; }
# the dispatcher's two user units: a pass every two minutes, under flock, with the programs it calls on its PATH (a user
# unit has no login PATH); their first line marks them as this setup's own
unit_dir="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
unit_mark="# made by office/hermes setup: removed by its --undo"
unit_files() {   # <service file> <timer file>
  local path_dirs="" d
  for d in node git gh "$hermes"; do d=$(command -v "$d" 2>/dev/null) && path_dirs="$path_dirs${path_dirs:+:}$(dirname "$d")"; done
  printf '%s\n' "$unit_mark" "[Unit]" "Description=The office's dispatcher (office/hermes): one pass" "" "[Service]" "Type=oneshot" "KillMode=process" \
    "Environment=PATH=$path_dirs:/usr/bin:/bin" "Environment=HERMES_HOME=$home_dir" \
    "ExecStart=$(command -v flock) -n %h/.office/dispatch.flock $(command -v node) $here/dispatch.mjs --settings $settings_file" > "$1"
  printf '%s\n' "$unit_mark" "[Unit]" "Description=The office's dispatcher, every two minutes" "" "[Timer]" "OnBootSec=2min" "OnUnitActiveSec=2min" "" "[Install]" "WantedBy=timers.target" > "$2"
}
has_board() { ask kanban boards list | sed -E 's/^[[:space:]]*[●◆*]?[[:space:]]*//' | awk '{print $1}' | grep -qx "$board"; }
has_profile() { ask profile list | sed -E 's/^[[:space:]]*[◆●*]?[[:space:]]*//' | awk '{print $1}' | grep -qx "$1"; }

version=$(ask --version | head -n 1 | cut -c1-120)
say "The office in Hermes — ${version:-no answer from «$hermes»} · its home: $home_dir$([ $dry = 1 ] && echo ' · DRY RUN: nothing is written')$([ $undo = 1 ] && echo ' · UNDO')"
command -v "$hermes" >/dev/null 2>&1 || [ -x "$hermes" ] || { say "✗ no Hermes program «$hermes»: name it with --hermes"; exit 2; }
# ── undo: the profiles it made (the daily roles' too, on or off), the board, the settings as they were ──
if [ $undo = 1 ]; then
  # its record read first, whole: a record that does not read stops the undo before anything is changed
  pairs=""
  if [ -f "$saved" ]; then
    pairs=$(node -e 'const s=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));for(const[k,v]of Object.entries(s.before??{}))console.log(k+"\t"+(v===null?"":typeof v==="string"?v:JSON.stringify(v)))' "$saved") || fail "$saved is not read: nothing is taken off"
  fi
  # the dispatcher's timer first: no pass starts while the rest is taken off
  for u in timer service; do
    f="$unit_dir/office-dispatch.$u"
    if [ -f "$f" ] && [ ! -L "$f" ] && grep -qx "$unit_mark" "$f"; then
      changed=$((changed + 1))
      if [ $dry = 1 ]; then say "  would remove: $f$([ $u = timer ] && echo ' (after systemctl --user disable --now office-dispatch.timer)')"
      else
        if [ $u = timer ]; then systemctl --user disable --now office-dispatch.timer >/dev/null 2>"$err" || say "  ⚠ systemctl --user disable --now office-dispatch.timer: $(tail -n 1 "$err")"; fi
        rm -f "$f" || fail "$f is not removed"
        say "  done: removed $f"
      fi
    elif [ -e "$f" ]; then say "  left: $f, which this setup did not make"; fi
  done
  [ $dry = 1 ] || systemctl --user daemon-reload >/dev/null 2>&1 || true
  # a pass already running ends first (it holds the unit's flock): nothing is taken from under it
  if [ $dry = 0 ] && [ -e "$HOME/.office/dispatch.flock" ] && command -v flock >/dev/null 2>&1; then
    flock -w 600 "$HOME/.office/dispatch.flock" true || say "  ⚠ a pass of the dispatcher still runs after 10 minutes: going on"
  fi
  for r in $roles $daily; do
    p="$home_dir/profiles/$r"
    if marked "$p"; then change profile delete "$r" -y; elif [ -d "$p" ]; then say "  left: the profile $r, which this setup did not make"; fi
  done
  # the board only when this setup made it (its record says so)
  if recorded board; then
    if [ $dry = 1 ] && [ ! -e "$home_dir/kanban.db" ]; then :; elif has_board; then change kanban boards rm "$board"; fi
  elif [ -e "$home_dir/kanban.db" ] && has_board; then say "  left: the board $board, which this setup did not make"; fi
  while IFS=$'\t' read -r k v; do
    [ -n "$k" ] || continue
    if [ -z "$v" ]; then change -p default config unset "$k"; else change -p default config set "$k" "$v"; fi
  done <<< "$pairs"
  # the notes of a run stopped while it made a role go too: a note left behind would adopt a profile made later
  for note in "$home_dir"/.office-setup-making-*; do
    [ -e "$note" ] || [ -L "$note" ] || continue
    changed=$((changed + 1))
    if [ $dry = 1 ]; then say "  would remove: $note"; else rm -f "$note" && say "  done: removed $note"; fi
  done
  if [ -f "$saved" ]; then [ $dry = 1 ] || rm -f "$saved" || fail "$saved is not removed"; fi
  say "$([ $dry = 1 ] && echo "would change $changed" || echo "changed $changed") — the office is taken off this home"
  exit 0
fi

# (undo is above these: it needs neither the version this office was tried on nor settings that read; it takes off
# what its record and its marks name, whatever Hermes and the settings are now)
# the version matched whole: v0.23.1, never v0.23.10, v0.23.1-rc or v0.23.1+dev
if [[ ! $version =~ (^|[^0-9.])v${tested//./\\.}([^0-9.+-]|$) ]]; then
  if [ $force = 1 ]; then say "  ⚠ not the Hermes this office was tried on ($tested): going on, as --force says"
  else say "✗ this office was tried on Hermes $tested only, and this one says «$version»: try a new Hermes on a scratch copy first, then run this with --force"; exit 2; fi
fi
for f in preamble $roles $daily; do [ -f "$here/roles/$f.md" ] || { say "✗ roles/$f.md is missing beside setup.sh"; exit 2; }; done
have_settings=0
if [ -f "$settings_file" ]; then
  node "$here/models.mjs" keys --settings "$settings_file" > /dev/null 2>"$err" || { say "✗ the settings $settings_file: $(tail -n 1 "$err" | cut -c1-300)"; exit 2; }
  have_settings=1
  on=$(node -e 'import(process.argv[1]).then(({loadSettings,DAILY})=>console.log(DAILY.filter(r=>loadSettings(process.argv[2]).roles[r]).join(" ")))' "$here/settings.mjs" "$settings_file") || { say "✗ the settings $settings_file are not read"; exit 2; }
  roles="$roles${on:+ $on}"
fi

# ── the roles: refused when a profile of that name exists that this setup did not make ──
for r in $roles; do
  p="$home_dir/profiles/$r"
  if [ -d "$p" ] && ! marked "$p"; then
    note="$home_dir/.office-setup-making-$r"
    noted=$( [ -f "$note" ] && [ ! -L "$note" ] && grep -E '^[0-9a-f]{16}$' "$note" | head -n 1 )
    # this setup began it and was stopped before its mark: it is ours only when the profile's own record names the run's
    # id (setup gave it in the profile's description); a profile a person made, under that name, is theirs: refused
    # below, never adopted
    if [ -n "$noted" ] && [ -f "$p/profile.yaml" ] && [ ! -L "$p/profile.yaml" ] && grep -qF "office-setup $noted" "$p/profile.yaml"; then
      [ $dry = 1 ] || { nolink "$p/$mark"; printf '%s\n' "$r" > "$p/$mark" && rm -f "$home_dir/.office-setup-making-$r"; } || fail "$r: its mark is not written"
      say "  $r: begun by an earlier run of this setup and not marked: marked now"
    else
      say "✗ a profile named «$r» exists in $home_dir that this setup did not make: it is not changed. Remove or rename it, then run this again."
      exit 3
    fi
  fi
done

# ── what the office needs, looked at before anything is written: Docker, the home's sign-in, the gateway, lingering ──
say "0 · before anything is written"
problems=0
if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then say "  Docker answers here"
else problems=1; say "  ✗ Docker does not answer here: no role can run until it does (Docker Engine, or Docker Desktop with this WSL distro)"; fi
if [ -e "$home_dir/auth.json" ]; then say "  the home's own profile holds a sign-in store (asked by name only: it is never opened)"
else problems=1; say "  ✗ the home's own profile holds no sign-in store: sign in there first (hermes auth add …); the roles borrow it"; fi
if ask gateway status >/dev/null; then say "  Hermes's gateway answers (it starts the board's tasks)"
else problems=1; say "  ✗ Hermes's gateway does not answer («hermes gateway status»): no task of the board would start"; fi
for p in node git gh flock systemctl; do
  command -v "$p" >/dev/null 2>&1 || { problems=1; say "  ✗ no «$p» on this machine: the dispatcher needs it (install it, then run this again)"; }
done
case "$(loginctl show-user "$(id -un)" -p Linger 2>/dev/null)" in
  *=yes) say "  lingering is on (the dispatcher's timer runs while no one is signed in)" ;;
  *) problems=1; say "  ✗ lingering is off («loginctl enable-linger $(id -un)»): the dispatcher's timer would stop when no one is signed in" ;;
esac
# with the office's App, the office's user holds no gh login: the App needs none, and a person's
# login there would be in reach of the roles' tools. Asked by gh's own word and by the name of its file, never read out
if [ $have_settings = 1 ] && [ "$(node -e 'import(process.argv[1]).then(({loadSettings})=>console.log(loadSettings(process.argv[2]).officeApp?"app":""))' "$here/settings.mjs" "$settings_file" 2>/dev/null)" = app ]; then
  gh_hosts="${GH_CONFIG_DIR:-${XDG_CONFIG_HOME:-$HOME/.config}/gh}/hosts.yml"
  if { command -v gh >/dev/null 2>&1 && env -u GH_TOKEN -u GITHUB_TOKEN gh auth status --hostname github.com >/dev/null 2>&1; } || grep -qs '^github\.com:' "$gh_hosts"; then
    problems=1; say "  ✗ this user holds a gh login, and the office writes as its App: a person signs in under their own user, never the office's («gh auth logout»)"
  else say "  this user holds no gh login: the office writes as its App"; fi
fi
if [ $problems = 1 ]; then
  if [ $dry = 1 ]; then say "  (a dry run goes on, to show the rest)"; else say "✗ nothing is written: mend what is above, then run this again"; exit 1; fi
fi

say "1 · the board «$board»"
if [ $dry = 1 ]; then [ -e "$home_dir/kanban.db" ] || say "  would run: hermes kanban init"
else ask kanban init >/dev/null || fail "hermes kanban init: $(tail -n 2 "$err" | tr '\n' ' ')"; fi
if [ $dry = 1 ] && [ ! -e "$home_dir/kanban.db" ]; then changed=$((changed + 1)); say "  would run: hermes kanban boards create $board (no board list is read on a home with no kanban.db)"
elif has_board; then
  if recorded board; then keep "the board $board"
  else say "✗ a board named «$board» exists in $home_dir that this setup did not make: it is not taken over. Rename it, then run this again."; exit 3; fi
else
  change kanban boards create "$board" --name Office --description "The office: sketch, build, check — tasks made from GitHub issues by office/hermes/dispatch.mjs"
  record 's.board=true'
fi

say "2 · the board's own settings (on the home's own profile)"
say "  ⚠ Hermes reads these per home, not per board: they hold for every board of $home_dir (only the office's roles' tasks are started, one at a time a profile, no review lane)"
setting default kanban.auto_decompose false
setting default kanban.max_in_progress_per_profile 1
setting default kanban.dispatch_profiles "[\"${roles// /\",\"}\"]"
setting default kanban.review_dispatch false

# the test site's sign-in variables, by name, for the sketcher, the checker and the merger only (never a GitHub key, never a model's key)
secrets='[]'
[ $have_settings = 0 ] || secrets=$(node -e 'import(process.argv[1]).then(({loadSettings})=>{const s=loadSettings(process.argv[2]);const model=new Set(Object.values(s.endpoints).map(e=>e.key_env));console.log(JSON.stringify([...new Set(s.repos.flatMap(r=>r.testSecretsByName))].filter(x=>!/^(GH|GITHUB)_/.test(x)&&!model.has(x))))})' "$here/settings.mjs" "$settings_file") || fail "the settings $settings_file are not read"

say "3 · the roles"
for r in $roles; do
  p="$home_dir/profiles/$r"
  desc=$(sed -n '1s/^# *//p' "$here/roles/$r.md")
  pin=""
  if has_profile "$r"; then keep "the profile $r"
  else
    # fresh, never cloned: a clone copies the source's .env (its keys); a fresh profile borrows the root's sign-in
    # the run's id, in the note and in the profile's own record (its description): only that profile is ever adopted
    run_id=$(od -An -N8 -tx1 /dev/urandom | tr -d ' \n')
    [ $dry = 1 ] || { nolink "$home_dir/.office-setup-making-$r"; printf '%s\n' "$run_id" > "$home_dir/.office-setup-making-$r"; } || fail "$r: the note that this setup makes it is not written"
    # a create that fails takes its note with it: a note left behind would later adopt a profile a person made
    if [ $dry = 1 ]; then change profile create "$r" --no-alias --description "$desc. One of the office's roles (office/hermes${run_id:+, office-setup $run_id})."
    else
      changed=$((changed + 1))
      "$hermes" profile create "$r" --no-alias --description "$desc. One of the office's roles (office/hermes${run_id:+, office-setup $run_id})." >/dev/null 2>"$err" \
        || { rm -f "$home_dir/.office-setup-making-$r"; fail "hermes profile create $r: $(tail -n 3 "$err" | tr '\n' ' ' | cut -c1-300)"; }
      say "  done: hermes profile create $r --no-alias"
    fi
    pin=pin   # a profile made now: every setting below written into its own file, even one equal to Hermes's default
    if [ $dry = 0 ]; then
      [ -d "$p" ] || fail "$r: Hermes said it made the profile, and $p is not there"
      nolink "$p/$mark"
      printf '%s\n' "$r" > "$p/$mark" || fail "$r: its mark is not written"
      rm -f "$home_dir/.office-setup-making-$r"
    fi
  fi
  # its instructions: the preamble and the role's file, as the profile's SOUL.md — what stood there before is kept
  want=$(mktemp) || fail "no temporary file"
  soul_of "$r" > "$want" || fail "$r: its instructions are not read"
  if [ $dry = 0 ] && [ -L "$p/SOUL.md" ]; then rm -f "$want"; fail "$p/SOUL.md is a link: not changed"; fi
  if cmp -s "$want" "$p/SOUL.md"; then keep "$r: SOUL.md is roles/preamble.md and roles/$r.md"
  else
    changed=$((changed + 1))
    if [ $dry = 1 ]; then say "  would write: $p/SOUL.md from roles/preamble.md and roles/$r.md (what stands there kept beside it)"
    else
      keep_as=""
      if [ -f "$p/SOUL.md" ]; then
        if [ -e "$p/SOUL.md.before-office" ] || [ -L "$p/SOUL.md.before-office" ]; then keep_as="$p/SOUL.md.replaced-$(date -u +%Y%m%dT%H%M%SZ)"; else keep_as="$p/SOUL.md.before-office"; fi
        if [ -e "$keep_as" ] || [ -L "$keep_as" ]; then rm -f "$want"; fail "$keep_as is there already: not changed"; fi
        cp -p "$p/SOUL.md" "$keep_as" || { rm -f "$want"; fail "$r: the SOUL.md that stood there is not kept"; }
      fi
      t=$(mktemp "$p/.SOUL.XXXXXX") || { rm -f "$want"; fail "$r: no temporary file in its profile"; }
      { cp "$want" "$t" && mv -f "$t" "$p/SOUL.md"; } || { rm -f "$t" "$want"; fail "$r: SOUL.md is not written"; }
      cmp -s "$want" "$p/SOUL.md" || { rm -f "$want"; fail "$r: SOUL.md does not read back as written"; }
      say "  done: $r: SOUL.md is roles/preamble.md and roles/$r.md$([ -n "$keep_as" ] && echo " (what stood there kept as ${keep_as##*/})")"
    fi
  fi
  rm -f "$want"
  # where its commands and files run: Hermes's own container, its settings pinned
  setting "$r" terminal.backend docker $pin
  setting "$r" terminal.docker_mount_cwd_to_workspace true $pin
  setting "$r" terminal.docker_volumes '[]' $pin
  setting "$r" terminal.docker_extra_args '[]' $pin
  setting "$r" terminal.docker_env '{}' $pin
  setting "$r" terminal.docker_run_as_host_user true $pin
  setting "$r" terminal.docker_network true $pin
  case "$r" in sketcher|checker|merger) setting "$r" terminal.docker_forward_env "$secrets" $pin ;; *) setting "$r" terminal.docker_forward_env '[]' $pin ;; esac
  [ -z "$image" ] || setting "$r" terminal.docker_image "$image" $pin
  # its container's share of the machine (the machine also runs the owner's own services)
  setting "$r" terminal.container_cpu 1 $pin
  setting "$r" terminal.container_memory 5120 $pin
  # its model from the settings, and a fresh context every task: no memory kept, no search of earlier sessions, no skill
  # of its own, no fallback (the keys read whole first: a failed read stops the run)
  if [ $have_settings = 1 ]; then
    keys=$(node "$here/models.mjs" keys --settings "$settings_file") || fail "the model settings of $settings_file are not read"
    while IFS=$'\t' read -r who k v; do
      [ "$who" = "$r" ] && setting "$r" "$k" "$v" $pin
    done <<< "$keys"
  fi
  if [ $dry = 0 ]; then
    mcp=$(json_of "$r" mcp_servers)
    case "$mcp" in ''|null|'{}'|'[]') ;; *) fail "$r has MCP servers of its own: their tools would run outside its container. Remove them, then run this again." ;; esac
  fi
done
[ $have_settings = 1 ] || say "  ⚠ no settings at $settings_file: the roles keep the home's own model, and none is proven (the dispatcher starts no task for a role not proven)"

say "4 · the sign-in (by names only: no store is opened)"
if [ -e "$home_dir/auth.json" ]; then say "  the home's own profile holds a sign-in store: the roles borrow it (Hermes shares an OAuth sign-in between profiles, never copies it)"
else say "  ✗ the home's own profile holds no sign-in store (see 0)"; fi
for r in $roles; do
  if [ -e "$home_dir/profiles/$r/auth.json" ]; then say "  ✗ $r holds a sign-in store of its own: it does NOT borrow the home's. Not changed here; Hermes's own «hermes -p $r auth» manages it."
  else say "  $r: no store of its own — it borrows the home's"; fi
done
say "  the test site's sign-in variables passed by name to the sketcher and the checker (and the merger, when it is on): $secrets · no GitHub key and no model key goes into any container"

say "5 · the dispatcher's timer (a pass every two minutes, under flock)"
if [ $have_settings = 0 ]; then say "  not made: no settings"
else
  units_want=$(mktemp) || fail "no temporary file"
  unit_files "$units_want.service" "$units_want.timer"
  for u in service timer; do
    f="$unit_dir/office-dispatch.$u"
    if [ -L "$f" ]; then rm -f "$units_want".*; fail "$f is a link: not changed"; fi
    if [ -f "$f" ] && ! grep -qx "$unit_mark" "$f"; then rm -f "$units_want".*; say "✗ $f exists and this setup did not make it: it is not changed. Remove or rename it, then run this again."; exit 3; fi
    if cmp -s "$units_want.$u" "$f"; then keep "$f"
    else
      changed=$((changed + 1))
      if [ $dry = 1 ]; then say "  would write: $f"
      else
        mkdir -p "$unit_dir" || fail "$unit_dir is not made"
        t=$(mktemp "$unit_dir/.office-dispatch.XXXXXX") || fail "no temporary file in $unit_dir"
        { cp "$units_want.$u" "$t" && mv -f "$t" "$f"; } || { rm -f "$t"; fail "$f is not written"; }
        record 's.units=true'
        unit_new=1
        say "  done: $f"
      fi
    fi
  done
  rm -f "$units_want" "$units_want".*
  if [ $dry = 0 ] && [ "${unit_new:-0}" = 1 ]; then systemctl --user daemon-reload >/dev/null 2>"$err" || fail "systemctl --user daemon-reload: $(tail -n 2 "$err" | tr '\n' ' ')"; fi
  if [ "$(systemctl --user is-enabled office-dispatch.timer 2>/dev/null)" = enabled ] && [ "$(systemctl --user is-active office-dispatch.timer 2>/dev/null)" = active ]; then keep "the timer office-dispatch.timer, enabled and running"
  else
    changed=$((changed + 1))
    if [ $dry = 1 ]; then say "  would run: systemctl --user enable --now office-dispatch.timer"
    else systemctl --user enable --now office-dispatch.timer >/dev/null 2>"$err" || fail "systemctl --user enable --now office-dispatch.timer: $(tail -n 2 "$err" | tr '\n' ' ')"; say "  done: systemctl --user enable --now office-dispatch.timer"; fi
  fi
fi

say "6 · each role's model, proven with real calls: an answer; a command in its container; the machine's home out of its reach; a picture, for a role that needs one; no memory kept"
say "  (a role's commands run in Hermes's container; that its other tools cannot reach the machine's home is what the probe «host» shows, in model-check.json)"
unproven=0
if [ $dry = 1 ]; then say "  would run: node models.mjs prove (beside setup.sh) (real calls through each role's profile)"
elif [ $prove = 0 ]; then say "  not run (--no-prove): the dispatcher starts no task for a role not proven"
elif [ $have_settings = 0 ]; then say "  not run: no settings"; unproven=1
else node "$here/models.mjs" prove --settings "$settings_file" --hermes "$hermes" || unproven=1; fi

say "$([ $dry = 1 ] && echo "would change $changed" || echo "changed $changed"), kept $kept$([ $changed = 0 ] && [ $dry = 0 ] && [ $unproven = 0 ] && echo ' — nothing to do: the office is set up')"
[ $dry = 1 ] || [ $unproven = 0 ] || exit 5
