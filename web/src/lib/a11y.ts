/**
 * Shuts everything except `keep` off from the keyboard and from screen readers, the way a modal
 * sheet or the phone menu needs it: every sibling along the way from each kept element up to
 * <body> gets the `inert` attribute, so Tab can't wander behind the sheet. Returns the function
 * that undoes exactly what this call changed.
 */
export function isolate(keep: Element[]): () => void {
  const path = new Set<Element>();
  for (const k of keep) for (let n: Element | null = k; n && n !== document.body; n = n.parentElement) path.add(n);
  const changed: HTMLElement[] = [];
  const visit = (parent: Element) => {
    for (const child of Array.from(parent.children)) {
      if (keep.includes(child)) continue;
      if (path.has(child)) {
        visit(child);
        continue;
      }
      if (child instanceof HTMLElement && !child.inert && !/^(SCRIPT|STYLE|LINK)$/.test(child.tagName)) {
        child.inert = true;
        changed.push(child);
      }
    }
  };
  visit(document.body);
  return () => changed.forEach((el) => (el.inert = false));
}
