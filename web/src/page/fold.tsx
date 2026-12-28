import { useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';

interface FoldProps extends HTMLAttributes<HTMLDivElement> {
  /** Names the view inside. A new name moves to a new view, and none closes the fold. */
  view: string | undefined;
  /** How far in the view is. A deeper one comes from the end, a shallower one from the start. */
  depth: number;
  /** Keeps the height that the view has reached, for content that changes with every letter. */
  steady: boolean;
  children: ReactNode;
}

/** Opens to the height of its content and slides from one view to the next. Content that changes within a view does not move. */
export function Fold({ view, depth, steady, children, ...rest }: FoldProps) {
  const [now, setNow] = useState({ view, depth, way: 0 });
  const [gone, setGone] = useState<{ view: string; node: ReactNode }>();
  const last = useRef<ReactNode>(undefined);
  if (view !== now.view) {
    setNow({ view, depth, way: now.view === undefined || view === undefined ? 0 : Math.sign(depth - now.depth) || 1 });
    setGone(now.view === undefined ? undefined : { view: now.view, node: last.current });
  }
  useLayoutEffect(() => {
    last.current = children;
  });

  const frame = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const [outer, content] = [frame.current!, inner.current];
    const open = (moving: boolean) => {
      const reached = steady && !moving ? outer.offsetHeight : 0;
      const height = `${Math.max(content?.offsetHeight ?? 0, reached)}px`;
      if (outer.style.blockSize === height) return;
      outer.toggleAttribute('data-moving', moving);
      outer.style.blockSize = height;
    };
    open(true);
    if (!content) return;
    const observer = new ResizeObserver(() => open(false));
    observer.observe(content);
    return () => observer.disconnect();
  }, [view, steady]);

  return (
    <div className="fold" ref={frame}>
      {gone && (
        <div
          className="card"
          key={`${gone.view} gone`}
          data-gone
          data-way={now.way}
          inert
          onAnimationEnd={(event) => event.target === event.currentTarget && setGone(undefined)}
        >
          {gone.node}
        </div>
      )}
      {view !== undefined && (
        <div {...rest} className="card" key={view} ref={inner} data-way={now.way}>
          {children}
        </div>
      )}
    </div>
  );
}
