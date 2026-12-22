// Adapted from DavidHDev/react-bits · RotatingText (MIT + Commons Clause)
// 改动（Youju Agent · 0.3.0）：移除 motion/react（AnimatePresence / useMotionValue），
// 改为 CSS keyframes 入场 + setInterval 轮播；去掉 flip / blur / scale / drop 与逐字错位，
// 只保留整句向上滑入；高亮底色改用 Token（--color-accent-soft / --color-accent-ink），
// 去掉原实现的默认紫色与亮度自算对比色；prefers-reduced-motion 只渲染第一条且不启动轮播。
import { useEffect, useState, type CSSProperties } from 'react';
import { prefersReducedMotion } from './env';
import './RotatingText.css';

export interface RotatingTextProps {
  texts: string[];
  /** 轮播间隔（ms）。 */
  rotationInterval?: number;
  highlight?: boolean;
  /** 覆盖高亮底色，传 Token 如 var(--color-accent-soft)。 */
  highlightColor?: string;
  /** 覆盖文字色，传 Token。 */
  textColor?: string;
  auto?: boolean;
  pauseOnHover?: boolean;
  effect?: 'slide' | 'fade';
  className?: string;
  style?: CSSProperties;
}

export default function RotatingText({
  texts,
  rotationInterval = 2800,
  highlight = false,
  highlightColor,
  textColor,
  auto = true,
  pauseOnHover = true,
  effect = 'slide',
  className = '',
  style,
}: RotatingTextProps) {
  const signature = texts.join('\n');
  const count = texts.length;
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const reduced = prefersReducedMotion();

  useEffect(() => {
    setIndex(0);
  }, [signature]);

  useEffect(() => {
    if (!auto || reduced || count < 2 || paused) return undefined;
    const timer = window.setInterval(
      () => setIndex((current) => (current + 1) % count),
      Math.max(600, rotationInterval),
    );
    return () => window.clearInterval(timer);
  }, [auto, count, paused, reduced, rotationInterval, signature]);

  const current = count > 0 ? texts[index % count] : '';
  const rootStyle = {
    ...style,
    ...(highlight && highlightColor ? { '--bit-rotate-bg': highlightColor } : {}),
    ...(textColor ? { '--bit-rotate-fg': textColor } : {}),
  } as CSSProperties;

  return (
    <span
      className={`bit-rotate${highlight ? ' bit-rotate--highlight' : ''}${className ? ` ${className}` : ''}`}
      style={rootStyle}
      data-bit-rotate=""
      data-bit-rotate-state={reduced ? 'static' : auto && !paused ? 'auto' : 'idle'}
      aria-label={current}
      onPointerEnter={pauseOnHover ? () => setPaused(true) : undefined}
      onPointerLeave={pauseOnHover ? () => setPaused(false) : undefined}
      onFocus={pauseOnHover ? () => setPaused(true) : undefined}
      onBlur={pauseOnHover ? () => setPaused(false) : undefined}
    >
      <span key={`${index}-${current}`} className="bit-rotate__text" data-effect={effect} aria-hidden="true">
        {current}
      </span>
    </span>
  );
}
