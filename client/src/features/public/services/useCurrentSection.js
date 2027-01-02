import { useEffect, useRef, useState } from 'react'

// Tells which part of a long page is being read, so its topic can be marked in the list.
export function useCurrentSection(ids) {
  const [current, setCurrent] = useState(ids[0])
  const chosen = useRef(false)

  useEffect(() => {
    // The part crossing the upper part of the window is the one being read.
    // A clicked topic stays marked until the visitor moves the page, as the last parts can't reach the top.
    const release = () => {
      chosen.current = false
    }
    const moves = ['wheel', 'touchmove', 'keydown', 'pointerdown']
    const observer = new IntersectionObserver(
      (entries) => {
        const reading = entries.find((entry) => entry.isIntersecting)
        if (reading && !chosen.current) setCurrent(reading.target.id)
      },
      { rootMargin: '-22% 0px -70% 0px' },
    )
    ids.forEach((id) => {
      const section = document.getElementById(id)
      if (section) observer.observe(section)
    })
    moves.forEach((name) => window.addEventListener(name, release, { passive: true }))
    return () => {
      observer.disconnect()
      moves.forEach((name) => window.removeEventListener(name, release))
    }
  }, [ids])

  function choose(id) {
    chosen.current = true
    setCurrent(id)
  }

  return [current, choose]
}
