import { useRef, useState, type ReactNode, type TouchEvent } from 'react';
import { Sheet } from 'konsta/react';
import { useTheme } from '../lib/platform';

/**
 * Bottom sheet with drag-to-dismiss (iOS style) on top of Konsta's Sheet.
 * The drag starts from the grabber, or from the content when it is scrolled to the top.
 */
export function SwipeSheet({
  opened,
  onClose,
  children,
  className = '',
}: {
  opened: boolean;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}) {
  const theme = useTheme();
  const [dy, setDy] = useState(0);
  const start = useRef<{ y: number; t: number } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  const onStart = (e: TouchEvent) => {
    if ((scroller.current?.scrollTop ?? 0) > 0) return;
    start.current = { y: e.touches[0].clientY, t: Date.now() };
  };
  const onMove = (e: TouchEvent) => {
    if (!start.current) return;
    const d = e.touches[0].clientY - start.current.y;
    if (d > 0) setDy(d);
  };
  const onEnd = () => {
    if (!start.current) return;
    const velocity = dy / Math.max(1, Date.now() - start.current.t);
    start.current = null;
    if (dy > 120 || velocity > 0.6) onClose();
    setDy(0);
  };

  return (
    <Sheet
      opened={opened}
      onBackdropClick={onClose}
      className={`pb-safe w-full ${theme === 'ios' ? 'rounded-t-[14px]' : 'rounded-t-[28px]'} ${className}`}
      style={dy ? { transform: `translateY(${dy}px)`, transition: 'none' } : undefined}
    >
      <div onTouchStart={onStart} onTouchMove={onMove} onTouchEnd={onEnd} onTouchCancel={onEnd}>
        <div className="chrome flex justify-center pt-2 pb-1">
          <span className="h-[5px] w-9 rounded-full bg-black/20 dark:bg-white/25" />
        </div>
        <div ref={scroller} className="max-h-[85vh] overflow-y-auto overscroll-contain">
          {children}
        </div>
      </div>
    </Sheet>
  );
}
