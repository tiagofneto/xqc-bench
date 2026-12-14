import { useLayoutEffect, useRef, useState } from 'react'
import { Headphones, Menu, X } from 'lucide-react'
import { models, clips, github, snapshot } from './site/data'
import { GithubMark, Wordmark } from './site/icons'
import Home from './site/home'
import ModelView from './site/model'
import { Library } from './site/library'
import Detail from './site/clip'
import { External } from './site/shared'
import { Challenge, continueOrStart } from './site/challenge'
import { isSeed } from './core/challenge'
import Methodology from './site/method'
import Pace from './site/pace'
import { positionPage, useVisit } from './site/navigation'
import './site/base.css'
import './site/player.css'
import './site/home.css'
import './site/clip.css'
import './site/library.css'
import './site/model.css'
import './site/challenge.css'
import './site/method.css'

const pages = [
  { id: '', label: 'Leaderboard' },
  { id: 'clips', label: 'Clips' },
  { id: 'methodology', label: 'Methodology' },
]

function Header({ active }: { active: string }) {
  const [open, setOpen] = useState(false)
  const header = useRef<HTMLElement>(null)
  const menu = useRef<HTMLButtonElement>(null)
  const nav = useRef<HTMLElement>(null)
  const isHere = (id: string) => (active === id ? 'page' : undefined)

  useLayoutEffect(() => {
    const row = nav.current!
    const current = row.querySelector<HTMLAnchorElement>('[aria-current]')
    if (!current) return
    const measure = () => {
      if (!current.offsetWidth) return
      row.style.setProperty('--tab-x', current.offsetLeft + 'px')
      row.style.setProperty('--tab-width', current.offsetWidth + 'px')
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(row)
    for (const link of row.querySelectorAll('a')) observer.observe(link)
    return () => observer.disconnect()
  }, [active, open])

  useLayoutEffect(() => {
    if (!open) return
    const collapse = () => setOpen(false)
    function outside(e: Event) {
      if (!header.current?.contains(e.target as Node)) collapse()
    }
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      collapse()
      menu.current?.focus()
    }
    const desktop = matchMedia('(min-width: 711px)')
    desktop.addEventListener('change', collapse)
    document.addEventListener('keydown', escape)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    window.addEventListener('hashchange', collapse)
    return () => {
      desktop.removeEventListener('change', collapse)
      document.removeEventListener('keydown', escape)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      window.removeEventListener('hashchange', collapse)
    }
  }, [open])

  return (
    <header className="top" ref={header}>
      <div
        className="wrap nav-row"
        onClick={(event) => {
          if ((event.target as Element).closest('a')) setOpen(false)
        }}
      >
        <Wordmark />
        <nav ref={nav} className={open ? 'visible' : ''} aria-label="Main" id="navigation">
          {pages.map((page) => (
            <a key={page.id} href={'#/' + page.id} aria-current={isHere(page.id)}>
              {page.label}
            </a>
          ))}
          <span className="nav-indicator" aria-hidden />
        </nav>
        <div className="nav-actions">
          <a className="button dark" href="#/challenge" aria-current={isHere('challenge')}>
            <Headphones size={16} aria-hidden /> Test yourself
          </a>
          <button
            ref={menu}
            type="button"
            className="menu square"
            aria-expanded={open}
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-controls="navigation"
            onClick={(event) => {
              if (!open && event.detail === 0)
                requestAnimationFrame(() => nav.current?.querySelector('a')?.focus())
              setOpen(!open)
            }}
          >
            {open ? <X size={21} /> : <Menu size={21} />}
          </button>
        </div>
      </div>
    </header>
  )
}

function Footer() {
  return (
    <footer className="foot">
      <div className="wrap">
        <div className="foot-brand">
          <Wordmark />
          <span className="subtle">
            Independent benchmark · {snapshot.predictions.length} transcripts
          </span>
        </div>
        <div className="foot-actions">
          <External href={github}>
            <GithubMark /> GitHub
          </External>
        </div>
      </div>
    </footer>
  )
}

export default function App() {
  const visit = useVisit()
  const [path, query] = visit.hash.replace(/^#\/?/, '').split('?')
  const params = new URLSearchParams(query)
  const [page, id] = path.split('/')
  const clip = path === 'clips/' + id ? clips.find((c) => c.id === id) : undefined
  const model = page === 'models' ? models.find((m) => m.id === path.slice(7)) : undefined
  const challenge = path === 'challenge/' + id && isSeed(id)
  const active = model ? '' : clip || path === 'speed' ? 'clips' : challenge ? 'challenge' : path
  const label =
    clip?.title ??
    model?.name ??
    (challenge
      ? 'Test yourself'
      : path === 'speed'
        ? 'Speed vs. errors'
        : pages.find((p) => p.id === path)?.label)

  useLayoutEffect(() => {
    if (path === 'challenge') {
      window.location.replace(continueOrStart())
      return
    }
    document.title = path && label ? label + ' — xQc Bench' : 'xQc Bench — Speech-to-text benchmark'
    positionPage(visit)
  }, [visit, path, label])

  return (
    <>
      <a
        className="skip"
        href="#main"
        onClick={(e) => {
          e.preventDefault()
          document.getElementById('main')?.focus()
        }}
      >
        Skip to content
      </a>
      <Header active={active} />
      <main id="main" tabIndex={-1} key={visit.key}>
        {path === '' && <Home params={params} />}
        {path === 'clips' && <Library params={params} />}
        {path === 'methodology' && <Methodology />}
        {path === 'speed' && <Pace params={params} />}
        {model && <ModelView model={model} params={params} />}
        {clip && <Detail clip={clip} params={params} />}
        {challenge && <Challenge seed={id} />}
        {!label && path !== 'challenge' && (
          <div className="wrap page">
            <div className="empty">
              <h1>Page unavailable</h1>
              <p>This link doesn’t point to a clip or model in this edition.</p>
              <a className="button primary" href="#/">
                View leaderboard
              </a>
            </div>
          </div>
        )}
      </main>
      <Footer />
    </>
  )
}
