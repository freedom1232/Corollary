// Adapted from DavidHDev/react-bits · CountUp (MIT + Commons Clause)
// 改动（Youju Agent · 0.3.0）：移除 motion/react，用 requestAnimationFrame + 缓动 + IntersectionObserver
// 重写 count 模式（原 roll 数字轮模式未移植）；格式化支持 prefix / suffix / decimals / separator；
// 结束时写 data-countup-done="true"，并把终值写入 aria-label（内层动画文本 aria-hidden）；
// 时长上限 1.1s；prefers-reduced-motion 直接渲染终值；不含任何颜色值，字号/字距由调用方 Token 样式决定。
import { useEffect, useRef, useState, type CSSProperties } from 'react';

export type CountUpEasing = 'easeOut' | 'easeInOut' | 'linear' | 'expo';

export interface CountUpProps {
  to: number;
  from?: number;
  /** 秒；上限 1.1s。 */
  duration?: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  separator?: string;
  easing?: CountUpEasing;
  trigger?: 'view' | 'load';
  startWhen?: boolean;
  /** 开始计数的延迟（ms）。 */
  delay?: number;
  className?: string;
  style?: CSSProperties;
  onEnd?: () => void;
}

const MAX_DURATION = 1.1;

function ease(kind: CountUpEasing, t: number): number {
  switch (kind) {
    case 'linear':
      return t;
    case 'easeInOut':
      return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    case 'expo':
      return t === 1 ? 1 : 1 - 2 ** (-10 * t);
    case 'easeOut':
    default:
      return 1 - (1 - t) ** 3;
  }
}

function group(value: string, separator: string): string {
  const negative = value.startsWith('-');
  const digits = negative ? value.slice(1) : value;
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, separator);
  return negative ? `-${grouped}` : grouped;
}

export function formatCount(
  value: number,
  decimals: number,
  prefix: string,
  suffix: string,
  separator: string,
): string {
  const safe = Math.abs(value) < 1e-9 ? 0 : value;
  const fixed = safe.toFixed(Math.max(0, Math.min(6, decimals)));
  const [whole, fraction] = fixed.split('.');
  const body = `${group(whole, separator)}${fraction !== undefined ? `.${fraction}` : ''}`;
  return `${prefix}${body}${suffix}`;
}

export default function CountUp({
  to,
  from = 0,
  duration = 0.9,
  decimals = 0,
  prefix = '',
  suffix = '',
  separator = ',',
  easing = 'easeOut',
  trigger = 'view',
  startWhen = true,
  delay = 0,
  className = '',
  style,
  onEnd,
}: CountUpProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;
  const finalText = formatCount(to, decimals, prefix, suffix, separator);
  const [text, setText] = useState(() => formatCount(from, decimals, prefix, suffix, separator));
  const [done, setDone] = useState(false);

  useEffect(() => {
    let raf = 0;
    let cancelled = false;
    let observer: IntersectionObserver | null = null;
    const render = (value: number) => setText(formatCount(value, decimals, prefix, suffix, separator));
    const finish = () => {
      if (cancelled) return;
      render(to);
      setDone(true);
      onEndRef.current?.();
    };
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ms = Math.min(MAX_DURATION, Math.max(0, duration)) * 1000;
    if (reduced || ms <= 0) {
      finish();
      return undefined;
    }
    if (!startWhen) {
      setDone(false);
      render(from);
      return undefined;
    }
    const run = () => {
      if (cancelled) return;
      setDone(false);
      render(from);
      const startAt = performance.now() + Math.max(0, delay);
      const tick = (now: number) => {
        if (cancelled) return;
        const elapsed = now - startAt;
        if (elapsed < 0) {
          raf = requestAnimationFrame(tick);
          return;
        }
        const progress = Math.min(1, elapsed / ms);
        if (progress >= 1) {
          finish();
          return;
        }
        render(from + (to - from) * ease(easing, progress));
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };
    if (trigger === 'load' || typeof IntersectionObserver === 'undefined') {
      run();
    } else if (ref.current) {
      observer = new IntersectionObserver(
        (entries) => {
          if (!entries.some((entry) => entry.isIntersecting)) return;
          observer?.disconnect();
          run();
        },
        { threshold: 0 },
      );
      observer.observe(ref.current);
    } else {
      finish();
    }
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      observer?.disconnect();
    };
  }, [to, from, duration, decimals, prefix, suffix, separator, easing, trigger, startWhen, delay]);

  return (
    <span
      ref={ref}
      className={`bit-countup${className ? ` ${className}` : ''}`}
      style={style}
      data-bit-countup=""
      data-countup-done={done ? 'true' : 'false'}
      aria-label={finalText}
    >
      <span aria-hidden="true">{text}</span>
    </span>
  );
}
