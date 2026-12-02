export function isCommandKey(event: KeyboardEvent, key: string): boolean {
  return event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey
    && !event.defaultPrevented && !event.isComposing && !event.repeat
    && event.key.toLowerCase() === key;
}
