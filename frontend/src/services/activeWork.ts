const EVENT = "taskboard:work-changed"

export const notifyWorkChanged = () => window.dispatchEvent(new Event(EVENT))

export const onWorkChanged = (listener: () => void) => {
  window.addEventListener(EVENT, listener)
  return () => window.removeEventListener(EVENT, listener)
}
