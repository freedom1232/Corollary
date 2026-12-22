// Adapted from DavidHDev/react-bits · BlurText (MIT + Commons Clause)
// 改动（Youju Agent · 0.3.0）：移除 motion/react，改为 CSS keyframes + IntersectionObserver 驱动；
// 只保留 blur / zoom 两种效果与 view / load 两种触发；时长、缓动走设计 Token；
// 不再渲染 sr-only 文本副本（根元素写 aria-label），片段保留原始空格，textContent 与原文逐字符一致；
// prefers-reduced-motion 与打印直接渲染静态终态（无模糊、无位移、无透明度变化）。
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ElementType } from 'react';
import { prefersReducedMotion } from './env';
import { splitPieces } from './split';
import './BlurText.css';

export type BlurTextEffect = 'blur' | 'zoom';

export interface BlurTextProps {
  text: string;
  className?: string;
  as?: ElementType;
  animateBy?: 'words' | 'characters';
  direction?: 'top' | 'bottom';
  effect?: BlurTextEffect;
  blur?: number;
  distance?: number;
  /** 每个片段之间的入场间隔（ms）。 */
  delay?: number;
  /** 单个片段的入场时长（s）。 */
  stepDuration?: number;
  threshold?: number;
  rootMargin?: string;
  trigger?: 'view' | 'load';
  ariaLabel?: string;
  style?: CSSProperties;
}

type Phase = 'pending' | 'playing' | 'done';

export default function BlurText({
  text,
  className = '',
  as = 'p',
  animateBy = 'words',
  direction = 'top',
  effect = 'blur',
  blur = 10,
  distance = 18,
  delay = 60,
  stepDuration = 0.55,
  threshold = 0.1,
  rootMargin = '0px 0px -8% 0px',
  trigger = 'view',
  ariaLabel,
  style,
}: BlurTextProps) {
  const rootRef = useRef<HTMLElement>(null);
  const pieces = useMemo(
    () => splitPieces(text, animateBy === 'characters' ? 'chars' : 'words'),
    [text, animateBy],
  );
  const [phase, setPhase] = useState<Phase>(() => {
    if (prefersReducedMotion()) return 'done';
    return trigger === 'load' ? 'playing' : 'pending';
  });

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return undefined;
    if (prefersReducedMotion()) {
      setPhase('done');
      return undefined;
    }
    if (trigger === 'load') {
      setPhase('playing');
      return undefined;
    }
    setPhase('pending');
    if (typeof IntersectionObserver === 'undefined') {
      setPhase('playing');
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        setPhase('playing');
      },
      { threshold, rootMargin },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [text, animateBy, trigger, threshold, rootMargin]);

  useEffect(() => {
    if (phase !== 'playing') return undefined;
    const total = Math.max(0, (pieces.length - 1) * delay + stepDuration * 1000) + 80;
    const timer = window.setTimeout(() => setPhase('done'), total);
    return () => window.clearTimeout(timer);
  }, [phase, pieces.length, delay, stepDuration]);

  const Tag = as as ElementType;
  const rootStyle = {
    ...style,
    '--bit-blur': `${blur}px`,
    '--bit-from': `${direction === 'top' ? -distance : distance}px`,
    '--bit-duration': `${Math.round(stepDuration * 1000)}ms`,
  } as CSSProperties;

  return (
    <Tag
      ref={rootRef}
      className={`bit-blur${className ? ` ${className}` : ''}`}
      style={rootStyle}
      data-bit-blur=""
      data-effect={effect}
      data-bit-state={phase}
      aria-label={ariaLabel ?? text}
    >
      {pieces.map((piece, index) => (
        <span
          key={`${index}-${piece}`}
          className="bit-blur__piece"
          style={{ animationDelay: `${index * delay}ms` }}
          aria-hidden="true"
        >
          {piece}
        </span>
      ))}
    </Tag>
  );
}
