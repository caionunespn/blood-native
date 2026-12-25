import type { StepSample } from '../src/profile'

export function timeline(samples: StepSample[], selected?: number) {
  const current = samples.find(sample => sample.step === selected) ?? samples.at(-1)
  const peak = Math.max(0.001, ...samples.map(sample => sample.engineMs + sample.hostMs))
  const rows = samples.map(s => ({
    step: s.step,
    engine: 100 * s.engineMs / peak,
    host: 100 * s.hostMs / peak,
    total: (s.engineMs + s.hostMs).toFixed(2),
  }))
  return { current, rows: rows.reverse() }
}

export function inspect(history: () => StepSample[], profile: (limit?: number) => void, generation: () => number) {
  const panel = document.createElement('aside')
  panel.id = 'bn-inspect'
  panel.setAttribute('aria-label', 'Blood Native inspector')
  panel.innerHTML = `
<style>
body:has(#bn-inspect) { grid-template-columns: 393px minmax(365px, 485px); justify-content: center; gap: 6vw; padding: 32px; height: auto; min-height: 100%; }
#bn-inspect { --engine: light-dark(#bb2349,#ff7390); --host: light-dark(#3668b1,#82b8ff); --rule: light-dark(#dfdce0,#433940); --dim: light-dark(#655d60,#bfb4ba); background: light-dark(#fff,#241f22); color: light-dark(#231b20,#fcf6fa); border: 1px solid var(--rule); border-radius: 16px; padding: 22px; width: 100%; font: 14px/1.45 system-ui; font-variant-numeric: tabular-nums; }
#bn-inspect header, #bn-inspect footer, #bn-inspect .legend { display:flex; align-items:center; gap:12px; flex-wrap:wrap; }
#bn-inspect h2 { margin:0 auto 0 0; font-size:21px; letter-spacing:-.6px; }
#bn-inspect button { font:inherit; cursor:pointer; border:1px solid var(--rule); border-radius:7px; padding:6px 10px; color:inherit; background:transparent; }
#bn-inspect button:hover, #bn-inspect button[aria-pressed=true] { background: light-dark(#f4eff2,#3c3036); }
#bn-inspect .legend { margin:24px 0 12px; font-weight:600; }
#bn-inspect .legend span::before { content:''; display:inline-block; width:9px; height:9px; margin-right:6px; border-radius:50%; background:var(--engine); }
#bn-inspect .legend span + span::before { background:var(--host); }
#bn-inspect small { color:var(--dim); margin-left:auto; font-size:13px; }
#bn-inspect .rows { height: clamp(192px, 37vh, 380px); overflow:auto; border-block:1px solid var(--rule); padding-block:6px; }
#bn-inspect .rows button { width:100%; display:grid; grid-template-columns:48px 1fr 76px; gap:6px; align-items:center; text-align:left; border:0; padding:8px; }
#bn-inspect button:focus-visible { outline:2px solid var(--host); outline-offset:-2px; }
#bn-inspect .rows b { display:flex; height:10px; border-radius:3px; overflow:hidden; }
#bn-inspect .rows i { background:var(--engine); }
#bn-inspect .rows i + i { background:var(--host); }
#bn-inspect .rows span { text-align:right; }
#bn-inspect h3 { margin:20px 0 6px; font-size:16px; }
#bn-inspect p { color:var(--dim); margin:6px 0 12px; }
#bn-inspect footer { gap:6px 16px; font-weight:600; overflow-wrap:anywhere; }
#bn-jump { display:none; }
@media (max-width: 920px) {
  body:has(#bn-inspect) { grid-template-columns:minmax(0, 485px); gap:36px; padding:24px 10px; }
}
@media (max-width: 500px) {
  body:has(#bn-inspect) { grid-template-rows:44px calc(100dvh - 44px) auto; gap:0; padding:0; }
  #bn-jump { display:block; width:100%; text-align:center; line-height:44px; font-size:15px; color:inherit; background:light-dark(#fff,#241f22); }
  #bn-inspect { min-height:100dvh; }
  #bn-inspect { padding:16px; border-radius:0; }
}
</style>
<header><h2>Render timeline</h2><button type="button">Pause</button><button type="button">Clear</button></header>
<div class="legend"><span>Engine</span><span>Host</span><small></small></div>
<div class="rows"></div>
<h3></h3><p></p><footer></footer>`
  const jump = document.createElement('a')
  jump.id = 'bn-jump'
  jump.href = '#bn-inspect'
  jump.textContent = 'Show render timeline ↓'
  jump.onclick = event => {
    event.preventDefault()
    panel.scrollIntoView()
    pause.focus({ preventScroll: true })
  }
  document.body.prepend(jump)
  document.body.append(panel)
  const [pause, clear] = Array.from(panel.querySelectorAll('button'))
  const list = panel.querySelector<HTMLElement>('.rows')!
  let frozen: StepSample[] | undefined
  let selected: number | undefined
  let last: StepSample | undefined
  let recorded = generation()

  const countLabel = (n: number, label: string) => n + ' ' + label + (n === 1 ? '' : 's')

  function draw(samples: StepSample[]) {
    recorded = generation()
    last = samples.at(-1)
    const { current, rows } = timeline(samples, selected)
    panel.querySelector('small')!.textContent = countLabel(rows.length, 'step')
    const offset = list.scrollTop
    while (list.childElementCount > rows.length) list.lastElementChild!.remove()
    for (const [index, row] of rows.entries()) {
      const button = (list.children[index] as HTMLButtonElement | undefined) ?? document.createElement('button')
      button.tabIndex = row.step === current?.step ? 0 : -1
      button.type = 'button'
      button.setAttribute('aria-pressed', String(row.step === current?.step))
      button.innerHTML = `#${row.step}<b><i style="width:${row.engine}%"></i><i style="width:${row.host}%"></i></b><span>${row.total} ms</span>`
      const drawn = recorded
      button.onclick = () => {
        if (drawn !== generation()) return
        frozen = samples
        selected = row.step
        pause.textContent = 'Resume'
        draw(samples)
        list.querySelector<HTMLElement>('[aria-pressed=true]')!.focus({ preventScroll: true })
      }
      if (!button.parentNode) list.append(button)
    }
    list.scrollTop = offset
    panel.querySelector('h3')!.textContent = current ? `Step ${current.step} · ${countLabel(current.operations, 'operation')} · ${countLabel(current.commits, 'commit')}` : 'No steps recorded'
    panel.querySelector('p')!.textContent = current ? `Engine ${current.engineMs.toFixed(2)} ms · Host ${current.hostMs.toFixed(2)} ms` : 'Interact with the app to see its render steps.'
    const footer = panel.querySelector('footer')!
    footer.replaceChildren()
    for (const [name, count] of Object.entries(current?.counts ?? {})) {
      const item = document.createElement('span')
      item.textContent = name + ' × ' + count
      footer.append(item)
    }
  }

  list.onkeydown = event => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    event.preventDefault()
    const active = document.activeElement
    const next = event.key === 'ArrowUp' ? active?.previousElementSibling : active?.nextElementSibling
    if (next instanceof HTMLButtonElement) next.focus()
  }
  pause.onclick = () => {
    frozen = frozen ? undefined : history()
    selected = undefined
    pause.textContent = frozen ? 'Resume' : 'Pause'
    draw(frozen ?? history())
  }
  clear.onclick = () => {
    profile(120)
    selected = frozen = undefined
    pause.textContent = 'Pause'
    draw([])
  }
  profile(120)
  draw([])
  window.setInterval(() => {
    if (document.hidden) return
    if (recorded !== generation()) {
      frozen = selected = undefined
      pause.textContent = 'Pause'
      draw(history())
      return
    }
    if (frozen || list.contains(document.activeElement)) return
    const samples = history()
    const next = samples.at(-1)
    if (next?.step !== last?.step || next?.engineMs !== last?.engineMs || next?.hostMs !== last?.hostMs) draw(samples)
  }, 250)
}
