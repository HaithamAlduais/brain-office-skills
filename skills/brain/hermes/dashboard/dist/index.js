// The Office page in Hermes's dashboard: the office in plain words, from GET /api/plugins/office/status (a plain IIFE;
// React comes from Hermes's own SDK). It reads, never writes.
(function () {
  "use strict";
  const SDK = window.__HERMES_PLUGIN_SDK__;
  const { React } = SDK;
  const { useEffect, useState } = React;  // (React's own: the SDK's documented part)
  const C = SDK.components || {};
  const plain = (tag) => (props) => React.createElement(tag, props);
  const Card = C.Card || plain("section"), CardHeader = C.CardHeader || plain("header"), CardTitle = C.CardTitle || plain("h3"), CardContent = C.CardContent || plain("div"), Badge = C.Badge || plain("span");
  const h = React.createElement;

  function List({ title, items, empty }) {
    return h(Card, null, h(CardHeader, null, h(CardTitle, null, title)),
      h(CardContent, null, items.length ? h("ul", { className: "text-sm space-y-1" }, items.map((t, i) => h("li", { key: i }, t))) : h("p", { className: "text-sm text-muted-foreground" }, empty)));
  }

  function OfficePage() {
    const [st, setSt] = useState(null);
    const [err, setErr] = useState("");
    useEffect(() => {
      let live = true;
      const load = () => SDK.fetchJSON("/api/plugins/office/status").then((s) => live && setSt(s)).catch((e) => live && setErr(String(e && e.message || e)));
      load();
      const t = setInterval(load, 30000);
      return () => { live = false; clearInterval(t); };
    }, []);
    if (err) return h("p", { className: "text-sm" }, `The office's status is not read: ${err}`);
    if (!st) return h("p", { className: "text-sm text-muted-foreground" }, "Reading the office…");
    if (!st.set) return h(Card, null, h(CardHeader, null, h(CardTitle, null, "The office is not set up")), h(CardContent, null, h("p", { className: "text-sm" }, st.why)));
    return h("div", { className: "space-y-4" },
      h(Card, null,
        h(CardHeader, null, h(CardTitle, null, `The office · ${st.repos.join(", ")}`)),
        h(CardContent, null,
          h("p", { className: "text-sm text-muted-foreground" }, st.lastPass ? `Last pass of the dispatcher: ${st.lastPass.slice(0, 16).replace("T", " ")} UTC` : "The dispatcher has not run a pass yet."),
          h("table", { className: "text-sm mt-3 w-full" }, h("tbody", null, st.roles.map((r) =>
            h("tr", { key: r.role },
              h("td", { className: "pr-4 font-medium" }, r.role),
              h("td", { className: "pr-4" }, r.model + (r.vision ? ` (pictures: ${r.vision})` : "")),
              h("td", null, r.proven ? h(Badge, null, "proven") : h("span", { className: "text-destructive" }, r.why)))))))),
      h(List, { title: "Running or waiting to start", items: st.running.map((t) => `${t.kind} of ${t.repo}${t.issue ? `#${t.issue}` : ""} (round ${t.round}): ${t.role}, ${t.status}`), empty: "Nothing runs now." }),
      st.notes?.length ? h(List, { title: "What waits, and what came of the last batch and clean", items: st.notes, empty: "" }) : null,
      h(List, { title: "Waits for a person", items: st.waiting.map((w) => `${w.repo}#${w.issue} «${w.title}»: ${w.why}`), empty: "Nothing waits for a person." }),
      st.cannotRun.length ? h(List, { title: "The office cannot run all of it now", items: st.cannotRun, empty: "" }) : null);
  }

  window.__HERMES_PLUGINS__.register("office", OfficePage);
})();
