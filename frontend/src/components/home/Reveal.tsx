import { useRef } from "react"
import type React from "react"
import { cn } from "../ui"
import { useInView } from "./motion"

export const Reveal = ({ as: Tag = "div", delay = 0, className, children }: { as?: "div" | "li"; delay?: number; className?: string; children: React.ReactNode }) => {
  const ref = useRef<HTMLElement | null>(null)
  const shown = useInView(ref, { threshold: 0.15, once: true })
  return (
    <Tag
      ref={ref as React.Ref<never>}
      className={cn("transition-[opacity,transform] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]", shown ? "translate-y-0 opacity-100" : "translate-y-5 opacity-0", className)}
      style={{ transitionDelay: shown ? `${delay}ms` : "0ms" }}
    >
      {children}
    </Tag>
  )
}
