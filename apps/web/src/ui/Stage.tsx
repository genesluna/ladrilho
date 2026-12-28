import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { view } from '../scene/view.ts';

/** Vão livre do layout: a câmera enquadra o tabuleiro exatamente aqui. */
export function Stage({ children }: { children?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const measure = () => {
      const r = el.getBoundingClientRect();
      view.stage = { x: r.left, y: r.top, w: Math.max(40, r.width), h: Math.max(40, r.height) };
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => (ro.disconnect(), window.removeEventListener('resize', measure));
  }, []);
  return (
    <div className="stage" ref={ref}>
      {children}
    </div>
  );
}
