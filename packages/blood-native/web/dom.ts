import { color, css } from './css'
import { pictureName, pictureSources } from './pictures'

type Props = Record<string, any>
type Send = (handle: unknown, type: string, event: Props) => void

interface Family {
  tag: number
  view: string
  handle: unknown
  element: HTMLElement | SVGElement | null
  inner: HTMLElement | null
  shown: Node | null
  style: Props
  count: number
}

interface Node {
  family: Family
  props: Props
  children: Node[]
}

export interface Shape {
  top: number
  bottom: number
}

export const BOX = 'box:'

const owner = new WeakMap<Element, Node>()
const BAR = 44
const LARGE = 52
const PRESS_KEYS = ['Enter', ' ']

const SVG_NS = 'http://www.w3.org/2000/svg'
const SVG_SHAPES: Record<string, string> = {
  RNSVGGroup: 'g',
  RNSVGPath: 'path',
  RNSVGCircle: 'circle',
  RNSVGRect: 'rect',
  RNSVGLine: 'line',
}
const MEET_OR_SLICE = ['meet', 'slice', 'none']
const FILL_RULES = ['evenodd', 'nonzero']
const LINE_CAPS = ['butt', 'round', 'square']
const LINE_JOINS = ['miter', 'round', 'bevel']
const SVG_ATTRS: Record<string, string> = {
  d: 'd',
  cx: 'cx',
  cy: 'cy',
  r: 'r',
  x: 'x',
  y: 'y',
  width: 'width',
  height: 'height',
  rx: 'rx',
  ry: 'ry',
  x1: 'x1',
  y1: 'y1',
  x2: 'x2',
  y2: 'y2',
  opacity: 'opacity',
  fillOpacity: 'fill-opacity',
  strokeOpacity: 'stroke-opacity',
  strokeWidth: 'stroke-width',
  strokeMiterlimit: 'stroke-miterlimit',
}

const PURPOSES: Record<string, string> = {
  username: 'username',
  password: 'current-password',
  newPassword: 'new-password',
  emailAddress: 'email',
  oneTimeCode: 'one-time-code',
}

const KEYBOARDS: Record<string, string> = {
  'email-address': 'email',
  'number-pad': 'numeric',
  'decimal-pad': 'decimal',
  'phone-pad': 'tel',
  url: 'url',
  'web-search': 'search',
}

export class DomFabric {
  private send: Send = () => {}
  private animation: Props | null = null
  private readonly held = new Map<number, Node>()
  private keyed: { node: Node; key: string } | null = null
  private quiet = true

  constructor(
    private readonly root: HTMLElement,
    private readonly shape: Shape,
    private pictures?: { files: string[]; version: number },
  ) {
    const touch = (type: string) => (event: PointerEvent) => this.touch(type, event)
    root.addEventListener('pointerdown', touch('topTouchStart'))
    addEventListener('pointermove', touch('topTouchMove'))
    addEventListener('pointerup', touch('topTouchEnd'))
    addEventListener('pointercancel', touch('topTouchCancel'))
    addEventListener('resize', () => this.measure())
    root.addEventListener('keydown', (event) => this.key(event))
    addEventListener('keyup', (event) => {
      if (event.key === this.keyed?.key) this.touchKeyed('topTouchEnd')
    })
    root.addEventListener('focusout', () => this.touchKeyed('topTouchCancel'))
  }

  refreshPictures(files: string[], version: number): void {
    if (this.pictures?.version === version && files.length === this.pictures.files.length && files.every((name, at) => name === this.pictures?.files[at])) return
    this.pictures = { files, version }
    for (const element of this.root.querySelectorAll<HTMLElement>('*')) {
      const node = owner.get(element)
      if (!node) continue
      if (node.family.view === 'Image' && pictureName(node.props.source) !== undefined) this.paint(node, element, true)
      if (node.family.view !== 'RNSTabsHostIOS') continue
      node.children.forEach(({ props }, at) => {
        if (pictureName(props.source) === undefined) return
        const icon = element.lastElementChild?.children[at]?.firstElementChild as HTMLElement | null
        if (icon) icon.style.maskImage = pictureSet(this.pictureSource(props.source))
      })
    }
  }

  private pictureSource(source: Props[]): Props[] {
    const name = pictureName(source)
    return name !== undefined && this.pictures ? pictureSources(name, this.pictures.files, this.pictures.version) : source
  }

  registerEventHandler(send: Send): void {
    this.send = send
  }

  createNode(tag: number, view: string, _root: number, props: Props, handle: unknown): Node {
    return {
      family: { tag, view, handle, element: null, inner: null, shown: null, style: {}, count: 0 },
      props: merge({}, props),
      children: [],
    }
  }

  cloneNodeWithNewProps(node: Node, props: Props): Node {
    return { family: node.family, props: merge(node.props, props), children: node.children }
  }

  cloneNodeWithNewChildren(node: Node, children: Node[]): Node {
    return { family: node.family, props: node.props, children: [...children] }
  }

  cloneNodeWithNewChildrenAndProps(node: Node, children: Node[], props: Props): Node {
    return { family: node.family, props: merge(node.props, props), children: [...children] }
  }

  appendChild(parent: Node, child: Node): void {
    parent.children.push(child)
  }

  createChildSet(): Node[] {
    return []
  }

  appendChildToSet(set: Node[], child: Node): void {
    set.push(child)
  }

  completeRoot(_root: number, set: Node[]): void {
    const animation = this.animation
    this.animation = null
    const before = animation ? this.places() : null
    this.arrange(this.root, set.map((node) => this.show(node)))
    if (before) this.move(before, animation!)
    if (this.quiet) {
      this.quiet = false
      this.measure()
    }
  }

  configureNextLayoutAnimation(config: Props, done: () => void): void {
    this.animation = config
    setTimeout(done, config.duration)
  }

  getBoundingClientRect(node: Node): [number, number, number, number] {
    const rect = node.family.element!.getBoundingClientRect()
    const from = this.root.getBoundingClientRect()
    const zoom = this.zoom()
    return [(rect.x - from.x) / zoom, (rect.y - from.y) / zoom, rect.width / zoom, rect.height / zoom]
  }

  dispatchCommand(node: Node, name: string, args: any[]): void {
    const element = node.family.element as any
    if (!element) return
    if (name === 'focus') setTimeout(() => element.focus({ preventScroll: true }), 0)
    else if (name === 'blur') element.blur()
    else if (name === 'setTextAndSelection') {
      if (args[0] >= node.family.count && args[1] !== null) element.value = args[1]
    } else if (name === 'setValue') element.checked = args[0]
    else if (name === 'scrollTo') element.scrollTo({ left: args[0], top: args[1], behavior: args[2] ? 'smooth' : 'instant' })
  }

  private show(node: Node): Element {
    const { family } = node
    if (family.shown === node) return family.element!
    const element = (family.element ??= this.make(node))
    owner.set(element, node)
    const row = node.props.maintainVisibleContentPosition ? firstRow(element) : undefined
    const from = row ? below(element, row) : 0
    if (family.shown?.props !== node.props) this.paint(node, element)
    if (family.view === 'RawText') element.textContent = node.props.text ?? ''
    else if (family.view === 'RNSScreen') this.screen(node, element as HTMLElement)
    else if (family.view === 'RNSScreenStackHeaderConfig') this.header(node, element as HTMLElement)
    else this.arrange(family.inner ?? element, node.children.map((child) => this.show(child)), family.view)
    if (family.view === 'RNSTabsHostIOS') this.tabs(node, element as HTMLElement)
    if (family.view === 'RNSScreenStack') node.children.forEach((child, at) => ((child.family.element as HTMLElement).inert = at < node.children.length - 1))
    const moved = row?.isConnected ? below(element, row) - from : 0
    if (moved) element.scrollTop += moved / this.zoom()
    family.shown = node
    return element
  }

  private arrange(parent: Element, wanted: Element[], view = ''): void {
    const keep = new Set<Element>(wanted)
    for (const child of [...parent.children]) {
      if (keep.has(child) || (child as HTMLElement).dataset?.leaving) continue
      if (view === 'RNSScreenStack') this.slide(child as HTMLElement, false)
      else child.remove()
    }
    let at = parent.firstElementChild
    for (const child of wanted) {
      while (at && (at as HTMLElement).dataset?.leaving) at = at.nextElementSibling
      if (child === at) {
        at = at.nextElementSibling
        continue
      }
      const fresh = !child.isConnected
      parent.insertBefore(child, at)
      if (fresh && view === 'RNSScreenStack' && !this.quiet && parent.children.length > 1) this.slide(child as HTMLElement, true)
    }
  }

  private slide(screen: HTMLElement, enter: boolean): void {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      if (!enter) screen.remove()
      return
    }
    const sheet = screen.dataset.sheet === '1'
    const away = sheet ? 'translateY(100%)' : 'translateX(100%)'
    const under = screen.previousElementSibling as HTMLElement | null
    const timing = { duration: sheet ? 420 : 380, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'backwards' as const }
    const frames = [{ transform: away }, { transform: 'none' }]
    if (!enter) screen.dataset.leaving = '1'
    const run = screen.animate(enter ? frames : frames.reverse(), { ...timing, fill: enter ? 'backwards' : 'forwards' })
    if (!enter) run.finished.finally(() => screen.remove())
    if (under && !sheet) {
      const shift = [{ transform: 'none' }, { transform: 'translateX(-28%)' }]
      under.animate(enter ? shift : shift.reverse(), timing)
    }
  }

  private make(node: Node): HTMLElement | SVGElement {
    const { family, props } = node
    const make = (name: string, kind: string): HTMLElement => {
      const element = document.createElement(name)
      element.className = `bn-${kind}`
      return element
    }
    if (family.view === 'RNSVGSvgView' || family.view === 'RNSVGSvgViewAndroid') {
      const element = document.createElementNS(SVG_NS, 'svg')
      element.setAttribute('class', 'bn-svg')
      element.setAttribute('fill', 'none')
      return element
    }
    if (family.view in SVG_SHAPES) return document.createElementNS(SVG_NS, SVG_SHAPES[family.view])
    switch (family.view) {
      case 'Paragraph':
        return make('div', 'text')
      case 'VirtualText':
        return make('span', 'span')
      case 'RawText':
        return make('span', 'raw')
      case 'Image': {
        const image = make('img', 'image') as HTMLImageElement
        image.alt = ''
        image.draggable = false
        return image
      }
      case 'ActivityIndicatorView':
        return make('div', 'spinner')
      case 'ScrollView': {
        const element = make('div', props.horizontal ? 'strip' : 'scroll')
        element.addEventListener('scroll', () => this.scrolled(family, element), { passive: true })
        element.addEventListener('scrollend', () => this.snap(family.shown!.props, element))
        return element
      }
      case 'TextInput': {
        const element = make(props.multiline ? 'textarea' : 'input', 'input') as HTMLInputElement
        element.value = props.text ?? ''
        if (props.autoFocus) setTimeout(() => element.focus(), 400)
        const say = (type: string, event: Props) => this.send(family.handle, type, event)
        element.addEventListener('input', () => say('topChange', { text: element.value, eventCount: ++family.count }))
        element.addEventListener('focus', () => say('topFocus', { eventCount: family.count }))
        element.addEventListener('blur', () => say('topBlur', { eventCount: family.count }))
        element.addEventListener('keydown', (event) => {
          if (event.key !== 'Enter' || family.shown?.props.multiline) return
          event.preventDefault()
          say('topSubmitEditing', { text: element.value, eventCount: family.count })
          if (family.shown?.props.submitBehavior === 'blurAndSubmit') element.blur()
        })
        return element
      }
      case 'Switch': {
        const element = make('input', 'switch') as HTMLInputElement
        element.type = 'checkbox'
        element.addEventListener('change', () => this.send(family.handle, 'topChange', { value: element.checked }))
        return element
      }
      case 'RNSTabsHostIOS': {
        const element = make('div', 'tabs')
        family.inner = make('div', 'pages')
        element.append(family.inner, make('nav', 'bar'))
        return element
      }
      case 'RNSTabsScreenIOS':
        return make('div', 'tab')
      default:
        if (family.view.startsWith(BOX)) {
          const box = make('div', 'view')
          box.dataset.name = family.view.slice(BOX.length)
          return box
        }
        return make('div', family.view === 'RNSScreen' ? 'screen' : family.view === 'RNSScreenStack' ? 'stack' : 'view')
    }
  }

  private paint(node: Node, element: HTMLElement | SVGElement, refresh = false): void {
    const { family, props } = node
    say(element, 'data-testid', props.testID)
    if (family.view in SVG_SHAPES) {
      paintShape(element as SVGElement, props)
      return
    }
    const next = css(props, family.view === 'Paragraph')
    if (family.view === 'RNSVGSvgView' || family.view === 'RNSVGSvgViewAndroid') {
      if (props.vbWidth !== undefined && props.vbHeight !== undefined) {
        element.setAttribute('viewBox', `${props.minX ?? 0} ${props.minY ?? 0} ${props.vbWidth} ${props.vbHeight}`)
      }
      const fit = props.meetOrSlice ?? 0
      element.setAttribute('preserveAspectRatio', fit === 2 ? 'none' : `${props.align ?? 'xMidYMid'} ${MEET_OR_SLICE[fit] ?? 'meet'}`)
    } else if (family.view === 'Image') {
      const fit = props.resizeMode ?? 'cover'
      const source = this.pictureSource(props.source)
      const uri = source?.[0]?.uri
      const tinted = props.tintColor !== undefined
      const shown = family.shown?.props
      const previous = this.pictureSource(shown?.source)
      const srcset = fit === 'center' || tinted ? '' : sharper(source)
      const previousSet = shown?.resizeMode === 'center' || shown?.tintColor !== undefined ? '' : sharper(previous)
      if (refresh || uri !== previous?.[0]?.uri || tinted !== (shown?.tintColor !== undefined) || srcset !== previousSet) {
        say(element, 'srcset', srcset)
        say(element, 'src', tinted ? undefined : uri)
      }
      next.objectFit = fit === 'center' ? 'scale-down' : fit === 'stretch' ? 'fill' : fit
      if (tinted && source) {
        next.backgroundColor = color(props.tintColor)
        next.maskImage = pictureSet(source)
        next.maskSize = fit === 'stretch' ? '100% 100%' : fit === 'center' ? 'auto' : fit
        next.maskPosition = 'center'
        next.maskRepeat = 'no-repeat'
      }
    } else if (family.view === 'TextInput') {
      const input = element as HTMLInputElement
      input.placeholder = props.placeholder ?? ''
      input.readOnly = props.editable === false
      if (props.maxLength) input.maxLength = props.maxLength
      else input.removeAttribute('maxlength')
      if (!props.multiline) input.type = props.secureTextEntry ? 'password' : 'text'
      input.inputMode = KEYBOARDS[props.keyboardType] ?? 'text'
      say(input, 'autocomplete', PURPOSES[props.textContentType])
      input.enterKeyHint = props.returnKeyType === 'default' ? '' : (props.returnKeyType ?? '')
      input.autocapitalize = props.autoCapitalize ?? ''
      input.setAttribute('autocorrect', props.autoCorrect === false ? 'off' : 'on')
      input.spellcheck = props.autoCorrect !== false
      if (props.placeholderTextColor !== undefined) next['--hint'] = color(props.placeholderTextColor)
      if (props.selectionColor !== undefined) next.caretColor = color(props.selectionColor)
    } else if (family.view === 'Switch') {
      ;(element as HTMLInputElement).checked = !!props.value
      if (props.onTintColor !== undefined) next['--on'] = color(props.onTintColor)
    } else if (family.view === 'ActivityIndicatorView') {
      if (props.color !== undefined) next.color = color(props.color)
    } else if (family.view === 'ScrollView') {
      delete next.overflow
      element.classList.toggle('bn-bare', props.showsVerticalScrollIndicator === false || props.showsHorizontalScrollIndicator === false)
    }
    say(element, 'data-press-area', props.hitSlop ? String(props.hitSlop) : undefined)
    if (props.hitSlop) next['--press-area'] = `${-props.hitSlop}px`
    const role = props.accessibilityRole
    say(element, 'role', role === 'header' ? 'heading' : role)
    if (pressable(props)) element.tabIndex = 0
    else element.removeAttribute('tabindex')
    say(element, 'aria-label', props.accessibilityLabel)
    say(element, 'aria-description', props.accessibilityHint)
    say(element, 'aria-checked', props.accessibilityState?.checked?.toString())
    for (const key of Object.keys(family.style)) if (!(key in next)) put(element, key, '')
    for (const [key, value] of Object.entries(next)) if (family.style[key] !== value) put(element, key, value)
    family.style = next
  }

  private screen(node: Node, element: HTMLElement): void {
    const config = node.children.find((child) => child.family.view === 'RNSScreenStackHeaderConfig')
    const sheet = node.props.stackPresentation === 'formSheet'
    const half = sheet && node.props.sheetAllowedDetents?.[0] < 1
    element.dataset.sheet = sheet ? '1' : ''
    const bar = config && !config.props.hidden
    const large = bar && config.props.largeTitle
    if (sheet) {
      put(element, 'top', half ? '50%' : `${this.shape.top + 8}px`)
      put(element, 'borderRadius', '28px 28px 0 0')
      put(element, 'overflow', 'hidden')
    } else {
      put(element, 'paddingTop', bar && !large ? `${this.shape.top + BAR}px` : '')
    }
    this.arrange(element, node.children.map((child) => this.show(child)))
    const scroll = large ? (element.querySelector('.bn-scroll') as HTMLElement | null) : null
    if (scroll) scroll.style.setProperty('--under', `${this.shape.top + BAR + LARGE}px`)
  }

  private header(node: Node, element: HTMLElement): void {
    const { props } = node
    element.className = `bn-header${props.largeTitle ? ' bn-large' : ''}`
    element.style.cssText = `height:${this.shape.top + BAR}px;padding-top:${this.shape.top}px;display:${props.hidden ? 'none' : 'flex'}`
    if (props.backgroundColor !== undefined) element.style.background = color(props.backgroundColor)
    const title = document.createElement('div')
    title.className = 'bn-title'
    title.textContent = props.title ?? ''
    if (props.title) {
      title.setAttribute('role', 'heading')
      title.setAttribute('aria-level', '1')
    }
    if (props.titleColor !== undefined) title.style.color = color(props.titleColor)
    const back = document.createElement('button')
    back.className = 'bn-back'
    back.setAttribute('aria-label', 'Back')
    if (props.color !== undefined) back.style.color = color(props.color)
    back.onclick = () => {
      const screen = owner.get(element.parentElement!)
      if (screen) this.send(screen.family.handle, 'topDismissed', { dismissCount: 1 })
    }
    const parts = node.children.map((child) => {
      const part = this.show(child)
      part.className = `bn-part bn-${child.props.type}`
      return part
    })
    const big = document.createElement('div')
    big.className = 'bn-big'
    big.setAttribute('aria-hidden', 'true')
    big.textContent = props.title ?? ''
    if (props.largeTitleColor !== undefined) big.style.color = color(props.largeTitleColor)
    element.replaceChildren(back, title, ...parts, big)
  }

  private tabs(node: Node, element: HTMLElement): void {
    const { navStateRequest, tabBarTintColor, colorScheme } = node.props
    const bar = element.lastElementChild as HTMLElement
    const fill = node.children[0].props.standardAppearance?.tabBarBackgroundColor
    put(bar, '--tint', tabBarTintColor === undefined ? '' : color(tabBarTintColor))
    put(bar, 'colorScheme', colorScheme === 'light' || colorScheme === 'dark' ? colorScheme : '')
    put(bar, 'background', fill === undefined ? '' : color(fill))
    while (bar.children.length > node.children.length) bar.lastElementChild!.remove()
    node.children.forEach(({ family, props }, at) => {
      const open = props.screenKey === navStateRequest.selectedScreenKey
      ;(family.element as HTMLElement).inert = !open
      const button = (bar.children[at] ?? bar.appendChild(document.createElement('button'))) as HTMLElement
      button.replaceChildren(...tabParts({ ...props, source: this.pictureSource(props.source) }))
      say(button, 'aria-current', open ? 'page' : undefined)
      button.onclick = () => this.send(node.family.handle, 'topTabSelected', { selectedScreenKey: props.screenKey, provenance: ++node.family.count, actionOrigin: 'user' })
    })
  }

  private scrolled(family: Family, element: HTMLElement): void {
    const screen = element.closest('.bn-screen') as HTMLElement | null
    if (screen) screen.classList.toggle('bn-scrolled', element.scrollTop > 36)
    if (screen) screen.style.setProperty('--slide', `${-element.scrollTop}px`)
    const [held] = this.held.values()
    if (held) {
      this.held.clear()
      this.send(held.family.handle, 'topTouchCancel', { pageX: 0, pageY: 0 })
    }
    this.send(family.handle, 'topScroll', {
      contentOffset: { x: element.scrollLeft, y: element.scrollTop },
      layoutMeasurement: { width: element.clientWidth, height: element.clientHeight },
      contentSize: { width: element.scrollWidth, height: element.scrollHeight },
    })
  }

  private snap(props: Props, element: HTMLElement): void {
    const across = !!props.horizontal
    const page = across ? element.clientWidth : element.clientHeight
    const step = props.pagingEnabled ? page : props.snapToInterval
    if (!step) return
    const at = across ? element.scrollLeft : element.scrollTop
    const end = (across ? element.scrollWidth : element.scrollHeight) - page
    const rest = Math.min(Math.round(at / step) * step, end)
    if (at < end - 1 && Math.abs(rest - at) > 1) element.scrollTo({ [across ? 'left' : 'top']: rest, behavior: 'smooth' })
  }

  private touch(type: string, event: PointerEvent): void {
    if (type === 'topTouchStart') {
      let at = event.target as Element | null
      while (at && !owner.has(at)) at = at.parentElement
      const touched = at && owner.get(at)
      if (touched) this.held.set(event.pointerId, touched)
    }
    const node = this.held.get(event.pointerId)
    if (!node) return
    if (type === 'topTouchEnd') this.held.delete(event.pointerId)
    if (type === 'topTouchCancel') this.held.clear()
    const from = this.root.getBoundingClientRect()
    const zoom = this.zoom()
    const pageX = (event.clientX - from.x) / zoom
    const pageY = (event.clientY - from.y) / zoom
    this.touched(node, type, pageX, pageY, event.pointerId)
  }

  private key(event: KeyboardEvent): void {
    const node = owner.get(event.target as Element)
    if (!node || !pressable(node.props) || !PRESS_KEYS.includes(event.key)) return
    event.preventDefault()
    if (event.repeat || this.keyed || this.held.size) return
    this.keyed = { node, key: event.key }
    this.touchKeyed('topTouchStart')
  }

  private touchKeyed(type: string): void {
    if (!this.keyed) return
    const { node } = this.keyed
    if (type !== 'topTouchStart') this.keyed = null
    const [x, y, width, height] = this.getBoundingClientRect(node)
    this.touched(node, type, x + width / 2, y + height / 2)
  }

  private touched(node: Node, type: string, pageX: number, pageY: number, identifier = 0): void {
    const touches = [...this.held.keys()].map((finger) => ({ identifier: finger }))
    this.send(node.family.handle, type, { pageX, pageY, identifier, touches, changedTouches: [{ pageX, pageY, identifier }] })
  }

  private measure(): void {
    const node = owner.get(this.root.firstElementChild!)
    if (!node) return
    this.send(node.family.handle, 'topInsetsChange', {
      insets: { top: this.shape.top, right: 0, bottom: this.shape.bottom, left: 0 },
      frame: { x: 0, y: 0, width: this.root.offsetWidth, height: this.root.offsetHeight },
    })
  }

  private zoom(): number {
    const style = this.root.ownerDocument?.defaultView?.getComputedStyle(this.root)
    let width = style ? parseFloat(style.width) : 0
    if (style && style.boxSizing !== 'border-box') {
      for (const value of [style.paddingLeft, style.paddingRight, style.borderLeftWidth, style.borderRightWidth]) {
        width += parseFloat(value) || 0
      }
    }
    width ||= this.root.offsetWidth
    return width > 0 ? this.root.getBoundingClientRect().width / width || 1 : 1
  }

  private places(): Map<Element, DOMRect> {
    const map = new Map<Element, DOMRect>()
    for (const element of this.root.querySelectorAll('.bn-view, .bn-text, .bn-image, .bn-svg')) map.set(element, element.getBoundingClientRect())
    return map
  }

  private move(before: Map<Element, DOMRect>, config: Props): void {
    const easing = config.update.type === 'spring' ? 'cubic-bezier(0.3, 1.5, 0.5, 1)' : 'ease-in-out'
    const shifted = new Map<Element, [number, number]>()
    const zoom = this.zoom()
    for (const [element, now] of this.places()) {
      const old = before.get(element)
      if (!old) {
        if (config.create && before.has(element.parentElement!)) element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: config.duration })
        continue
      }
      const [px, py] = shifted.get(element.parentElement!) ?? [0, 0]
      const x = (old.x - now.x) / zoom
      const y = (old.y - now.y) / zoom
      shifted.set(element, [x, y])
      if (Math.abs(x - px) < 0.5 && Math.abs(y - py) < 0.5) continue
      element.animate([{ translate: `${x - px}px ${y - py}px` }, { translate: '0px 0px' }], { duration: config.duration, easing })
    }
  }
}

const below = (scroll: Element, row: Element): number => row.getBoundingClientRect().top - scroll.getBoundingClientRect().top

const firstRow = (scroll: Element): Element | undefined =>
  [...(scroll.lastElementChild?.children ?? [])].find((row) => row.getBoundingClientRect().bottom > scroll.getBoundingClientRect().top)

const pressable = (props: Props): boolean => props.accessible === true && props.collapsable === false

function sharper(sources: Props[] = []): string {
  return sources.length < 2 ? '' : sources.map(({ uri, scale }) => `${uri.replace(/\s/g, '%20')} ${scale}x`).join(', ')
}

function cssString(value: string): string {
  return value.replace(/["\\\n\r\f]/g, char => char === '"' || char === '\\' ? '\\' + char : '\\' + char.charCodeAt(0).toString(16) + ' ')
}

function pictureSet(sources: Props[]): string {
  return `image-set(${sources.map(({ uri, scale }) => `url("${cssString(uri)}") ${scale ?? 1}x`).join(', ')})`
}

function tabParts({ source, title, badgeValue }: Props): HTMLElement[] {
  const part = (name: string, text = ''): HTMLElement => {
    const element = document.createElement(name)
    element.textContent = text
    return element
  }
  const parts = [part('span', title)]
  if (source) {
    const picture = part('i')
    picture.style.maskImage = pictureSet(source)
    parts.unshift(picture)
  }
  if (badgeValue) parts.push(part('b', badgeValue))
  return parts
}

function merge(before: Props, change: Props): Props {
  const out = { ...before }
  for (const [key, value] of Object.entries(change)) {
    if (value === undefined) continue
    if (value === null) delete out[key]
    else out[key] = value
  }
  return out
}

function say(element: Element, name: string, value: string | undefined): void {
  if (value) element.setAttribute(name, value)
  else element.removeAttribute(name)
}

function put(element: HTMLElement | SVGElement, key: string, value: string): void {
  if (key.startsWith('--')) element.style.setProperty(key, value)
  else (element.style as any)[key] = value
}

function paintShape(element: SVGElement, props: Props): void {
  for (const [key, attr] of Object.entries(SVG_ATTRS)) {
    const value = props[key]
    if (value === undefined || value === null) element.removeAttribute(attr)
    else element.setAttribute(attr, String(value))
  }
  setEnumAttr(element, 'fill-rule', props.fillRule, FILL_RULES)
  setEnumAttr(element, 'stroke-linecap', props.strokeLinecap, LINE_CAPS)
  setEnumAttr(element, 'stroke-linejoin', props.strokeLinejoin, LINE_JOINS)
  setBrushAttr(element, 'fill', props.fill)
  setBrushAttr(element, 'stroke', props.stroke)
}

function setEnumAttr(element: SVGElement, attr: string, value: number | undefined, table: string[]): void {
  if (value === undefined || value === null) element.removeAttribute(attr)
  else element.setAttribute(attr, table[value] ?? table[0])
}

function setBrushAttr(element: SVGElement, attr: string, brush: Props | undefined): void {
  if (!brush) element.removeAttribute(attr)
  else if (brush.type === 2) element.setAttribute(attr, 'currentColor')
  else if (brush.type === 0 && brush.payload === 0) element.setAttribute(attr, 'none')
  else if (brush.type === 0) element.setAttribute(attr, color(brush.payload))
}
