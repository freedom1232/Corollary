// Adapted from DavidHDev/react-bits · Magnet (MIT + Commons Clause)
// 改动（Youju Agent · 0.3.0）：去掉全局 registry / 多元素仲裁与弹簧物理（改为 dt 无关的指数插值），
// 只保留「指针进入 padding 磁场 → 内层 translate3d 向指针偏移，上限 maxOffset」；
// disabled、prefers-reduced-motion 或 (pointer: coarse) 时不挂任何监听、不写 transform；
// 外层 wrapper 不加 tabIndex、不接管 pointer-events，键盘焦点顺序与点击命中完全沿用子元素。
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { prefersCoarsePointer, prefersReducedMotion } from './env';
import './Magnet.css';

export interface MagnetProps {
  children: ReactNode;
  className?: string;
  innerClassName?: string;
  style?: CSSProperties;
  /** 跟手比例：偏移 = 指针到中心的距离 × magnetStrength，再夹在 ±maxOffset。 */
  magnetStrength?: number;
  /** 最大位移（px）。 */
  maxOffset?: number;
  /** 磁场在元素外扩的像素。 */
  padding?: number;
  scale?: number;
  axis?: 'both' | 'x';
  disabled?: boolean;
  onActiveChange?: (active: boolean) => void;
}

export default function Magnet({
  children,
  className = '',
  innerClassName = '',
  style,
  magnetStrength = 0.25,
  maxOffset = 8,
  padding = 24,
  scale = 1,
  axis = 'both',
  disabled = false,
  onActiveChange,
}: MagnetProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef(onActiveChange);
  activeRef.current = onActiveChange;

  useEffect(() => {
    const root = rootRef.current;
    const inner = innerRef.current;
    if (!root || !inner) return undefined;
    const setActive = (next: boolean) => {
      root.dataset.magnet = next ? 'active' : 'idle';
      if (next) root.setAttribute('data-magnet-active', '');
      else root.removeAttribute('data-magnet-active');
    };
    if (disabled || prefersReducedMotion() || prefersCoarsePointer()) {
      inner.style.transform = '';
      setActive(false);
      return undefined;
    }
    let raf = 0;
    let last = 0;
    let engaged = false;
    const cur = { x: 0, y: 0 };
    const target = { x: 0, y: 0 };
    const clamp = (value: number) => Math.max(-maxOffset, Math.min(maxOffset, value));
    const apply = () => {
      const idle = Math.abs(cur.x) < 0.05 && Math.abs(cur.y) < 0.05;
      if (idle && !engaged) {
        inner.style.transform = '';
        return;
      }
      const scalePart = scale !== 1 ? ` scale(${engaged ? scale : 1})` : '';
      inner.style.transform = `translate3d(${cur.x.toFixed(2)}px, ${cur.y.toFixed(2)}px, 0)${scalePart}`;
    };
    const tick = (now: number) => {
      raf = 0;
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      const k = Math.min(1, dt * 14);
      cur.x += (target.x - cur.x) * k;
      cur.y += (target.y - cur.y) * k;
      if (Math.abs(target.x - cur.x) < 0.08 && Math.abs(target.y - cur.y) < 0.08) {
        cur.x = target.x;
        cur.y = target.y;
        apply();
        return;
      }
      apply();
      raf = requestAnimationFrame(tick);
    };
    const wake = () => {
      if (raf) return;
      last = performance.now() - 16;
      raf = requestAnimationFrame(tick);
    };
    const onPointerMove = (event: PointerEvent) => {
      const rect = root.getBoundingClientRect();
      const dx = event.clientX - (rect.left + rect.width / 2);
      const dy = event.clientY - (rect.top + rect.height / 2);
      const inside = Math.abs(dx) <= rect.width / 2 + padding && Math.abs(dy) <= rect.height / 2 + padding;
      target.x = inside ? clamp(dx * magnetStrength) : 0;
      target.y = inside && axis !== 'x' ? clamp(dy * magnetStrength) : 0;
      const next = inside && (Math.abs(target.x) > 0.5 || Math.abs(target.y) > 0.5);
      if (next !== engaged) {
        engaged = next;
        setActive(next);
        activeRef.current?.(next);
      }
      wake();
    };
    const release = () => {
      target.x = 0;
      target.y = 0;
      if (engaged) {
        engaged = false;
        setActive(false);
        activeRef.current?.(false);
      }
      wake();
    };
    setActive(false);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('blur', release);
    document.documentElement.addEventListener('pointerleave', release);
    window.addEventListener('scroll', release, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('blur', release);
      document.documentElement.removeEventListener('pointerleave', release);
      window.removeEventListener('scroll', release);
      inner.style.transform = '';
      setActive(false);
    };
  }, [disabled, magnetStrength, maxOffset, padding, scale, axis]);

  return (
    <div ref={rootRef} className={`magnet${className ? ` ${className}` : ''}`} style={style} data-bit-magnet="">
      <div ref={innerRef} className={`magnet__inner${innerClassName ? ` ${innerClassName}` : ''}`}>
        {children}
      </div>
    </div>
  );
}
