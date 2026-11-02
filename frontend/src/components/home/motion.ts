import { useEffect, useState, type RefObject } from "react"
import { flushSync } from "react-dom"

const QUERY = "(prefers-reduced-motion: reduce)"

export const prefersReducedMotion = () => typeof window !== "undefined" && window.matchMedia(QUERY).matches

export const useReducedMotion = () => {
  const [reduced, setReduced] = useState(prefersReducedMotion)
  useEffect(() => {
    const media = window.matchMedia(QUERY)
    const onChange = () => setReduced(media.matches)
    media.addEventListener("change", onChange)
    return () => media.removeEventListener("change", onChange)
  }, [])
  return reduced
}

export const useInView = (ref: RefObject<Element | null>, { threshold = 0.35, once = false }: { threshold?: number; once?: boolean } = {}) => {
  const [inView, setInView] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === "undefined") {
      setInView(true)
      return
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        setInView(entry.isIntersecting)
        if (entry.isIntersecting && once) observer.disconnect()
      },
      { threshold },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [ref, threshold, once])
  return inView
}

export const withTransition = (update: () => void) => {
  const doc = document as Document & { startViewTransition?: (callback: () => void) => unknown }
  if (!doc.startViewTransition || prefersReducedMotion()) update()
  else doc.startViewTransition(() => flushSync(update))
}

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

export const scrollToSection = (id: string) => {
  const target = document.getElementById(id)
  if (!target) return
  const start = window.scrollY
  const end = Math.max(0, target.getBoundingClientRect().top + start - 12)
  const distance = end - start
  const finish = () => {
    window.history.replaceState(null, "", `#${id}`)
    target.setAttribute("tabindex", "-1")
    target.focus({ preventScroll: true })
    const heading = target.querySelector("h2")
    if (heading && !prefersReducedMotion()) {
      heading.classList.remove("section-arrive")
      void (heading as HTMLElement).offsetWidth
      heading.classList.add("section-arrive")
    }
  }
  if (prefersReducedMotion() || Math.abs(distance) < 2) {
    window.scrollTo(0, end)
    finish()
    return
  }
  const duration = Math.min(1200, 450 + Math.abs(distance) * 0.18)
  const began = performance.now()
  let cancelled = false
  const cancel = () => (cancelled = true)
  window.addEventListener("wheel", cancel, { once: true, passive: true })
  window.addEventListener("touchstart", cancel, { once: true, passive: true })
  const step = (now: number) => {
    if (cancelled) return
    const t = Math.min(1, (now - began) / duration)
    window.scrollTo(0, start + distance * easeInOutCubic(t))
    if (t < 1) requestAnimationFrame(step)
    else {
      window.removeEventListener("wheel", cancel)
      window.removeEventListener("touchstart", cancel)
      finish()
    }
  }
  requestAnimationFrame(step)
}
