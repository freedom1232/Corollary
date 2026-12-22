// Adapted from DavidHDev/react-bits · ScrollReveal (MIT + Commons Clause)
// 改动（Youju Agent · 0.3.0）：保留 gsap + ScrollTrigger 编排（去掉 gsap.matchMedia 包装，改为按
// prefers-reduced-motion 直接渲染静态文本）；只移植 rise / fade 两种效果与 enter 模式，
// 去掉 flip / scale / scrub 与 rotation；highlightColor 不再使用硬编码颜色，
// 改为读取设计 Token（传入 CSS 变量名即可）；拆分片段保留原始空白，textContent 与原文一致；
// 打印时强制还原 transform / filter / opacity。
import { useLayoutEffect, useMemo, useRef, type CSSProperties, type ElementType } from 'react';
import { gsap, ScrollTrigger } from './gsap';
import { prefersReducedMotion } from './env';
import { splitPieces } from './split';
import './ScrollReveal.css';

export interface ScrollRevealProps {
  text: string;
  className?: string;
  as?: ElementType;
  splitBy?: 'words' | 'chars';
  effect?: 'rise' | 'fade';
  baseOpacity?: number;
  enableBlur?: boolean;
  blurStrength?: number;
  stagger?: number;
  duration?: number;
  /** ScrollTrigger start，默认 'top 85%'。 */
  start?: string;
  /** 设计 Token 名（如 '--color-accent-ink'）或任意 CSS 颜色；留空则不做颜色过渡。 */
  highlightColor?: string;
  ariaLabel?: string;
  style?: CSSProperties;
}

export default function ScrollReveal({
  text,
  className = '',
  as = 'p',
  splitBy = 'words',
  effect = 'rise',
  baseOpacity = 0.25,
  enableBlur = false,
  blurStrength = 4,
  stagger = 0.03,
  duration = 0.7,
  start = 'top 85%',
  highlightColor,
  ariaLabel,
  style,
}: ScrollRevealProps) {
  const rootRef = useRef<HTMLElement>(null);
  const reduced = useMemo(() => prefersReducedMotion(), []);
  const pieces = useMemo(
    () => splitPieces(text, splitBy === 'chars' ? 'chars' : 'words'),
    [text, splitBy],
  );

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el || reduced) return undefined;
    const nodes = Array.from(el.querySelectorAll<HTMLElement>('[data-bit-reveal-piece]'));
    if (!nodes.length) return undefined;

    const ctx = gsap.context(() => {
      const fromVars: gsap.TweenVars = {
        opacity: baseOpacity,
        ...(effect === 'rise' ? { y: 14 } : {}),
        ...(enableBlur ? { filter: `blur(${blurStrength}px)` } : {}),
      };
      const toVars: gsap.TweenVars = {
        opacity: 1,
        ...(effect === 'rise' ? { y: 0 } : {}),
        ...(enableBlur ? { filter: 'blur(0px)' } : {}),
        duration,
        ease: 'power2.out',
        stagger,
        scrollTrigger: { trigger: el, start, once: true },
      };
      gsap.fromTo(nodes, fromVars, toVars);

      const token = (highlightColor ?? '').trim();
      if (token) {
        const resolved = token.startsWith('--')
          ? getComputedStyle(document.documentElement).getPropertyValue(token).trim()
          : token;
        if (resolved) {
          const base = getComputedStyle(el).color;
          gsap.fromTo(
            nodes,
            { color: resolved },
            {
              color: base,
              duration: duration * 0.8,
              ease: 'power1.inOut',
              stagger,
              scrollTrigger: { trigger: el, start, once: true },
            },
          );
        }
      }
    }, el);

    return () => {
      ctx.revert();
      for (const trigger of ScrollTrigger.getAll()) {
        if (trigger.trigger === el) trigger.kill();
      }
    };
  }, [text, splitBy, effect, baseOpacity, enableBlur, blurStrength, stagger, duration, start, highlightColor, reduced, pieces.length]);

  const Tag = as as ElementType;

  if (reduced) {
    return (
      <Tag
        ref={rootRef}
        className={`bit-scroll-reveal${className ? ` ${className}` : ''}`}
        style={style}
        data-bit-scroll-reveal=""
        data-bit-state="static"
        aria-label={ariaLabel ?? text}
      >
        {text}
      </Tag>
    );
  }

  return (
    <Tag
      ref={rootRef}
      className={`bit-scroll-reveal${className ? ` ${className}` : ''}`}
      style={style}
      data-bit-scroll-reveal=""
      data-bit-state="animated"
      aria-label={ariaLabel ?? text}
    >
      {pieces.map((piece, index) => (
        <span
          key={`${index}-${piece}`}
          className="bit-scroll-reveal__piece"
          data-bit-reveal-piece=""
          aria-hidden="true"
        >
          {piece}
        </span>
      ))}
    </Tag>
  );
}
