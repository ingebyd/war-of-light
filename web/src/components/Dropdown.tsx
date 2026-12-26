import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Check, ChevronDown, LockKeyhole, type LucideIcon } from 'lucide-react'

interface Option<T> {
  value: T
  label: string
  icon?: LucideIcon
  portrait?: string
  disabled?: boolean
}

export function Dropdown<T extends string>({
  label,
  value,
  options,
  onChange,
  compact = false,
}: {
  label: string
  value: T
  options: Option<T>[]
  onChange: (value: T) => void
  compact?: boolean
}) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState<number | null>(null)
  const selected = Math.max(
    0,
    options.findIndex((item) => item.value === value),
  )
  const open = active !== null
  // The top layer keeps the list above a dialog without being clipped or stretching it.
  useLayoutEffect(() => {
    const menu = list.current
    if (!open || !menu) return
    const bounds = trigger.current!.getBoundingClientRect()
    const gap = 8
    menu.style.minWidth = bounds.width + 'px'
    menu.showPopover()
    const below = window.innerHeight - bounds.bottom - gap * 2
    const over = bounds.top - gap * 2
    const above = below < Math.min(menu.offsetHeight, 280) && over > below
    menu.style.maxHeight = Math.min(280, above ? over : below) + 'px'
    menu.style.left = Math.max(gap, Math.min(bounds.left, window.innerWidth - menu.offsetWidth - gap)) + 'px'
    menu.style.top = (above ? bounds.top - gap - menu.offsetHeight : bounds.bottom + gap) + 'px'
    const close = (event: Event) => {
      if (event.target instanceof Node && menu.contains(event.target)) return
      setActive(null)
    }
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [open])
  useEffect(() => {
    if (active !== null) document.getElementById(id + '-' + active)?.scrollIntoView({ block: 'nearest' })
  }, [id, active])
  const current = options[selected]
  const enabled = options.flatMap((option, i) => (option.disabled ? [] : [i]))
  const Icon = current.icon
  function expand() {
    setActive(current.disabled ? enabled[0] : selected)
  }
  function choose(i: number) {
    if (!options[i]) return setActive(null)
    if (options[i].disabled) return
    onChange(options[i].value)
    setActive(null)
    trigger.current?.focus()
  }
  return (
    <div className="relative min-w-0">
      <button
        ref={trigger}
        type="button"
        role="combobox"
        disabled={!enabled.length}
        aria-label={label}
        aria-controls={open ? id : undefined}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-activedescendant={open ? id + '-' + active : undefined}
        className={
          compact
            ? 'row gap-2'
            : 'row gap-1.5 h-11 rounded-lg bg-[#0c141e] border px-2 w-full text-sm font-semibold hover:border-[#58718a] ' +
              (open ? 'border-cyan ring-2 ring-cyan/10' : 'border-edge')
        }
        onBlur={() => setActive(null)}
        onClick={(e) => {
          e.currentTarget.focus()
          open ? setActive(null) : expand()
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            if (open) e.preventDefault()
            setActive(null)
            return
          }
          if (!['Enter', ' ', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
          e.preventDefault()
          if (active === null) {
            expand()
            return
          }
          switch (e.key) {
            case 'Enter':
            case ' ':
              choose(active)
              break
            case 'Home':
              setActive(enabled[0])
              break
            case 'End':
              setActive(enabled[enabled.length - 1])
              break
            default:
              const step = e.key === 'ArrowDown' ? 1 : -1
              setActive(enabled[(enabled.indexOf(active) + step + enabled.length) % enabled.length])
          }
        }}
      >
        {current.portrait ? (
          <img src={current.portrait} alt="" className="size-6 rounded-md" />
        ) : (
          Icon && <Icon size={16} className="text-gold" />
        )}
        <span className="truncate">{current.label}</span>
        <ChevronDown
          size={15}
          className={'ml-auto transition-transform ' + (open ? 'rotate-180 text-cyan' : 'text-muted')}
        />
      </button>
      {open && (
        <div
          ref={list}
          id={id}
          popover="manual"
          role="listbox"
          aria-label={label}
          className="fixed inset-auto m-0 w-max max-w-[min(78vw,320px)] overflow-y-auto overscroll-contain rounded-xl border border-[#3c5268] bg-[#121e2c] shadow-xl shadow-black/50 p-1.5 text-sm font-semibold"
          onMouseDown={(e) => e.preventDefault()}
        >
          {options.map(({ value: key, label: text, icon: Glyph, portrait, disabled }, i) => (
            <div
              role="option"
              id={id + '-' + i}
              key={key}
              aria-selected={i === selected}
              aria-disabled={disabled}
              onClick={disabled ? undefined : () => choose(i)}
              onMouseEnter={disabled ? undefined : () => setActive(i)}
              className={
                'row gap-2 h-10 rounded-md px-2.5 ' +
                (disabled
                  ? 'cursor-not-allowed text-muted opacity-60'
                  : 'cursor-pointer ' +
                    (i === active ? 'bg-[#23384c] ' : '') +
                    (i === selected ? 'text-cyan' : 'text-ink'))
              }
            >
              {portrait ? (
                <img src={portrait} alt="" className="size-7 rounded-md" />
              ) : (
                Glyph && <Glyph size={16} className={i === selected ? 'text-cyan' : 'text-muted'} />
              )}
              <span className="truncate max-w-[56vw]">{text}</span>
              {disabled ? (
                <LockKeyhole size={14} aria-hidden className="ml-auto" />
              ) : (
                <Check size={15} className={'ml-auto ' + (i === selected ? '' : 'invisible')} />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
