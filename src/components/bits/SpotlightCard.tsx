// Adapted from DavidHDev/react-bits · SpotlightCard (MIT + Commons Clause)
// 改动（Youju Agent · 0.3.0）：删去 JS hex 调色板（THEMES）与噪点颗粒（grain 不渲染，grain={0}）；
// 颜色全部改为消费调用方传入的设计 Token（如 var(--color-accent-base)），
// 表面 / 边框 / 阴影 / 圆角通过 --spotlight-card-* 变量由调用方样式覆盖；
// 指针追踪用 rAF 插值，prefers-reduced-motion / (pointer: coarse) / ambient=false 时不挂任何监听；
// 光斑层 pointer-events:none，不拦截卡片内按钮的点击，也不参与键盘焦点顺序。
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { prefersCoarsePointer, prefersReducedMotion } from './env';
import './SpotlightCard.css';

export interface SpotlightCardProps {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  /** 任意 CSS 颜色或 Token 引用，如 var(--color-accent-base)。 */
  spotlightColor?: string;
  /** 光斑强度 0–1（建议 ≤ 0.14）。 */
  intensity?: number;
  /** 边框光晕强度 0–1（建议 ≤ 0.35）。 */
  borderGlow?: number;
  /** 0–1，越大越柔。 */
  softness?: number;
  /** 光斑半径（px）。 */
  size?: number;
  ambient?: boolean;
}

export default function SpotlightCard({
  children,
  className = '',
  style,
  spotlightColor = 'var(--color-accent-base)',
  intensity = 0.12,
  borderGlow = 0.3,
  softness = 0.8,
  size = 240,
  ambient = true,
}: SpotlightCardProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const lightRef = useRef<HTMLSpanElement>(null);
  const borderRef = useRef<HTMLSpanElement>(null);
  const glowRef = useRef(borderGlow);
  glowRef.current = borderGlow;

  useEffect(() => {
    const root = rootRef.current;
    const light = lightRef.current;
    const border = borderRef.current;
    if (!root || !light || !border) return undefined;
    if (!ambient || prefersReducedMotion() || prefersCoarsePointer()) {
      root.dataset.spotlight = 'off';
      return undefined;
    }
    let raf = 0;
    let last = 0;
    const cur = { x: 0, y: 0, o: 0 };
    const target = { x: 0, y: 0, o: 0 };
    const apply = () => {
      root.style.setProperty('--bit-spot-x', `${cur.x.toFixed(1)}px`);
      root.style.setProperty('--bit-spot-y', `${cur.y.toFixed(1)}px`);
      light.style.opacity = cur.o.toFixed(3);
      border.style.opacity = (cur.o * glowRef.current).toFixed(3);
    };
    const settle = () =>
      Math.abs(target.x - cur.x) < 0.3 && Math.abs(target.y - cur.y) < 0.3 && Math.abs(target.o - cur.o) < 0.004;
    const tick = (now: number) => {
      raf = 0;
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      const k = Math.min(1, dt * (7 + (1 - softness) * 9));
      cur.x += (target.x - cur.x) * k;
      cur.y += (target.y - cur.y) * k;
      cur.o += (target.o - cur.o) * k;
      if (settle()) {
        cur.x = target.x;
        cur.y = target.y;
        cur.o = target.o;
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
    const locate = (event: PointerEvent) => {
      const rect = root.getBoundingClientRect();
      target.x = event.clientX - rect.left;
      target.y = event.clientY - rect.top;
    };
    const onPointerEnter = (event: PointerEvent) => {
      if (cur.o < 0.01) {
        locate(event);
        cur.x = target.x;
        cur.y = target.y;
      }
      target.o = 1;
      wake();
    };
    const onPointerMove = (event: PointerEvent) => {
      locate(event);
      target.o = 1;
      wake();
    };
    const onPointerLeave = () => {
      target.o = 0;
      wake();
    };
    root.dataset.spotlight = 'on';
    root.addEventListener('pointerenter', onPointerEnter);
    root.addEventListener('pointermove', onPointerMove);
    root.addEventListener('pointerleave', onPointerLeave);
    return () => {
      cancelAnimationFrame(raf);
      root.removeEventListener('pointerenter', onPointerEnter);
      root.removeEventListener('pointermove', onPointerMove);
      root.removeEventListener('pointerleave', onPointerLeave);
      root.dataset.spotlight = 'off';
      root.style.removeProperty('--bit-spot-x');
      root.style.removeProperty('--bit-spot-y');
      light.style.opacity = '';
      border.style.opacity = '';
    };
  }, [ambient, softness]);

  const rootStyle = {
    ...style,
    '--bit-spot-color': spotlightColor,
    '--bit-spot-intensity': intensity,
    '--bit-spot-edge': borderGlow,
    '--bit-spot-size': `${size}px`,
  } as CSSProperties;

  return (
    <div
      ref={rootRef}
      className={`spotlight-card${className ? ` ${className}` : ''}`}
      style={rootStyle}
      data-bit-spotlight=""
      data-spotlight="off"
    >
      {children}
      <span ref={lightRef} className="spotlight-card__light" aria-hidden="true" />
      <span ref={borderRef} className="spotlight-card__border" aria-hidden="true" />
    </div>
  );
}
