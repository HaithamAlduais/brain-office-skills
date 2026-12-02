// The Office page in Hermes's desktop app: the same words as `hermes office status` and the dashboard's page, from
// GET /api/plugins/office/status (dashboard/plugin_api.py). Plain ESM, no JSX; it reads, never writes.
import { ROUTES_AREA, SIDEBAR_NAV_AREA } from '@hermes/plugin-sdk'
import { useEffect, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

const line = (text, key) => jsx('li', { children: text }, key)
const section = (title, items, empty) => jsxs('section', { style: { marginTop: 16 }, children: [
  jsx('h3', { style: { fontWeight: 600 }, children: title }),
  items.length ? jsx('ul', { children: items.map(line) }) : jsx('p', { style: { opacity: 0.7 }, children: empty })
] })

function officePage(ctx) {
  return function OfficePage() {
    const [st, setSt] = useState(null)
    const [err, setErr] = useState('')
    useEffect(() => {
      let live = true
      const load = () => ctx.rest('/status').then((s) => live && setSt(s)).catch((e) => live && setErr(String((e && e.message) || e)))
      load()
      const t = setInterval(load, 30000)
      return () => { live = false; clearInterval(t) }
    }, [])
    if (err) return jsx('p', { children: `The office's status is not read: ${err}` })
    if (!st) return jsx('p', { children: 'Reading the office…' })
    if (!st.set) return jsxs('div', { style: { padding: 24 }, children: [jsx('h2', { children: 'The office is not set up' }), jsx('p', { children: st.why })] })
    return jsxs('div', { style: { padding: 24 }, children: [
      jsx('h2', { style: { fontSize: 18, fontWeight: 600 }, children: `The office · ${st.repos.join(', ')}` }),
      jsx('p', { style: { opacity: 0.7 }, children: st.lastPass ? `Last pass of the dispatcher: ${st.lastPass.slice(0, 16).replace('T', ' ')} UTC` : 'The dispatcher has not run a pass yet.' }),
      section('The roles', st.roles.map((r) => `${r.role}: ${r.model}${r.vision ? ` (pictures: ${r.vision})` : ''} — ${r.proven ? 'proven' : r.why}`), ''),
      section('Running or waiting to start', st.running.map((t) => `${t.kind} of ${t.repo}${t.issue ? `#${t.issue}` : ""} (round ${t.round}): ${t.role}, ${t.status}`), 'Nothing runs now.'),
      st.notes?.length ? section('What waits, and what came of the last batch and clean', st.notes, '') : null,
      section('Waits for a person', st.waiting.map((w) => `${w.repo}#${w.issue} «${w.title}»: ${w.why}`), 'Nothing waits for a person.'),
      st.cannotRun.length ? section('The office cannot run all of it now', st.cannotRun, '') : null
    ] })
  }
}

export default {
  id: 'office',
  name: 'Office',
  register(ctx) {
    const Page = officePage(ctx)
    ctx.registerMany([
      { id: 'page', area: ROUTES_AREA, data: { path: '/office' }, render: () => jsx(Page, {}) },
      { id: 'nav', area: SIDEBAR_NAV_AREA, data: { path: '/office', label: 'Office', codicon: 'organization' } }
    ])
  }
}
