// Adapted from DavidHDev/react-bits · SplitText (MIT + Commons Clause)
// 改动（Youju Agent · 0.3.0）：保留 gsap + gsap/SplitText + gsap/ScrollTrigger 编排，去掉 @gsap/react
// （改用 useLayoutEffect + gsap.context 清理）；只保留 rise / fade / blur 三种效果与 view / load 触发；
// 去掉 loop、hoverEffect、accentColor、mask 与逐字弹性位移；根元素不隐藏（首屏即可见、可打印），
// prefers-reduced-motion 与打印直接是静态标题；卸载 / 文案变化时 revert 还原原始文本。
import { useLayoutEffect, useRef, type CSSProperties, type ElementType } from 'react';
import { gsap, GSAPSplitText, ScrollTrigger } from './gsap';
import { prefersReducedMotion } from './env';
import './SplitText.css';

export type SplitTextEffect = 'rise' | 'fade' | 'blur';

export interface SplitTextProps {
  text: string;
  className?: string;
  as?: 'h1' | 'h2' | 'h3' | 'span' | 'p' | 'div';
  splitType?: 'chars' | 'words' | 'lines';
  effect?: SplitTextEffect;
  /** 整体时长（s）。 */
  duration?: number;
  /** 相邻片段之间的间隔（ms）。 */
  delay?: number;
  staggerFrom?: 'start' | 'center' | 'end' | 'edges' | 'random';
  trigger?: 'view' | 'load';
  textAlign?: CSSProperties['textAlign'];
  threshold?: number;
  rootMargin?: string;
  ariaLabel?: string;
  onComplete?: () => void;
}

function lookFor(effect: SplitTextEffect, em: number): { from: gsap.TweenVars; to: gsap.TweenVars; ease: string } {
  switch (effect) {
    case 'fade':
      return { from: { opacity: 0 }, to: { opacity: 1 }, ease: 'power2.out' };
    case 'blur':
      return {
        from: { opacity: 0, filter: `blur(${Math.max(2, Math.round(em * 0.14))}px)` },
        to: { opacity: 1, filter: 'blur(0px)' },
        ease: 'power2.out',
      };
    case 'rise':
    default:
      return {
        from: { opacity: 0, y: Math.round(em * 0.6) },
        to: { opacity: 1, y: 0 },
        ease: 'power3.out',
      };
  }
}

export default function SplitText({
  text,
  className = '',
  as = 'h1',
  splitType = 'chars',
  effect = 'rise',
  duration = 0.9,
  delay = 45,
  staggerFrom = 'start',
  trigger = 'view',
  textAlign = 'left',
  threshold = 0.1,
  rootMargin = '-40px',
  ariaLabel,
  onComplete,
}: SplitTextProps) {
  const ref = useRef<HTMLElement>(null);
  const completeRef = useRef(onComplete);
  completeRef.current = onComplete;
  const doneRef = useRef('');

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !text) return undefined;
    const finish = () => {
      if (doneRef.current === text) return;
      doneRef.current = text;
      completeRef.current?.();
    };
    if (prefersReducedMotion()) {
      finish();
      return undefined;
    }

    let split: GSAPSplitText | null = null;
    let timeline: gsap.core.Timeline | null = null;
    const ctx = gsap.context(() => {
      const em = parseFloat(getComputedStyle(el).fontSize) || 16;
      const look = lookFor(effect, em);
      const startPct = (1 - threshold) * 100;
      const marginMatch = /^(-?\d+(?:\.\d+)?)(px|em|rem|%)?$/.exec(rootMargin);
      const marginValue = marginMatch ? parseFloat(marginMatch[1]) : 0;
      const marginUnit = marginMatch ? marginMatch[2] ?? 'px' : 'px';
      const sign =
        marginValue === 0
          ? ''
          : marginValue < 0
            ? `-=${Math.abs(marginValue)}${marginUnit}`
            : `+=${marginValue}${marginUnit}`;
      const start = `top ${startPct}%${sign}`;
      const unit = splitType.includes('chars') ? 'chars' : splitType.includes('words') ? 'words' : 'lines';

      split = new GSAPSplitText(el, {
        type: splitType,
        smartWrap: true,
        autoSplit: splitType === 'lines',
        linesClass: 'split-line',
        wordsClass: 'split-word',
        charsClass: 'split-char',
        reduceWhiteSpace: false,
        onSplit: (self: GSAPSplitText) => {
          const primary = self[unit];
          const pieces: Element[] = primary.length
            ? primary
            : self.chars.length
              ? self.chars
              : self.words.length
                ? self.words
                : self.lines;
          if (!pieces.length) return undefined;
          const order = gsap.utils.distribute({ each: delay / 1000, from: staggerFrom });
          timeline = gsap
            .timeline({
              scrollTrigger: trigger === 'load' ? undefined : { trigger: el, start, once: true },
              onComplete: finish,
            })
            .fromTo(
              pieces,
              { ...look.from, willChange: 'transform, opacity, filter' },
              { ...look.to, duration, ease: look.ease, stagger: order, immediateRender: true },
              0,
            )
            .set(pieces, { clearProps: 'transform,opacity,filter,willChange' });
          return timeline;
        },
      });
    }, el);

    return () => {
      timeline?.kill();
      ctx.revert();
      for (const trigger of ScrollTrigger.getAll()) {
        if (trigger.trigger === el) trigger.kill();
      }
      split?.revert();
    };
  }, [text, splitType, effect, duration, delay, staggerFrom, trigger, threshold, rootMargin]);

  const Tag = as as ElementType;

  return (
    <Tag
      key={text}
      ref={ref}
      className={`bit-split${className ? ` ${className}` : ''}`}
      style={{ textAlign }}
      data-bit-split=""
      data-split-effect={effect}
      aria-label={ariaLabel}
    >
      {text}
    </Tag>
  );
}
