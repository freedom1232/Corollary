// Adapted from DavidHDev/react-bits · AnimatedList (MIT + Commons Clause)
// 改动（Youju Agent · 0.3.0）：删去 @hugeicons/* 图标集与内置 demo entries，列表内容完全由
// renderItem 提供（工作台沿用现有 InsightEntry）；去掉 listbox 选中态、选中环、键盘方向键导航、
// 指针选中、滚动渐隐与独立滚动容器（工作台列表跟页面一起滚，不抢滚动/吸顶）；
// 去掉 JS THEMES 调色板与卡片底色，只保留入场引擎：IntersectionObserver 入场 + 逐项错位 +
// slide / pop / fade 三种走位；prefers-reduced-motion 与打印直接渲染静态终态。
import { useEffect, useRef, useState, type Key, type ReactNode } from 'react';
import { prefersReducedMotion } from './env';
import './AnimatedList.css';

export type AnimatedListAnimation = 'slide' | 'pop' | 'fade' | 'none';
type State = 'in' | 'above' | 'below';

export interface AnimatedListProps<T> {
  items: T[];
  renderItem: (item: T, index: number) => ReactNode;
  getKey?: (item: T, index: number) => Key;
  animation?: AnimatedListAnimation;
  animateOnce?: boolean;
  /** 同批入场项之间的间隔（s）。 */
  stagger?: number;
  className?: string;
  itemClassName?: string;
}

export default function AnimatedList<T>({
  items,
  renderItem,
  getKey,
  animation = 'slide',
  animateOnce = true,
  stagger = 0.06,
  className = '',
  itemClassName = '',
}: AnimatedListProps<T>) {
  const listRef = useRef<HTMLDivElement>(null);
  const [staticMode] = useState(() => animation === 'none' || prefersReducedMotion());

  useEffect(() => {
    const root = listRef.current;
    if (!root) return undefined;
    const nodes = Array.from(root.querySelectorAll<HTMLElement>('[data-bit-item]'));
    if (!nodes.length) return undefined;
    if (animation === 'none' || prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
      for (const node of nodes) node.dataset.state = 'in';
      return undefined;
    }
    const seen = new WeakSet<Element>();
    const observer = new IntersectionObserver(
      (entries) => {
        let order = 0;
        for (const entry of entries) {
          const node = entry.target as HTMLElement;
          if (!entry.isIntersecting) {
            if (!animateOnce && seen.has(node)) {
              const viewportTop = entry.rootBounds?.top ?? 0;
              node.dataset.state = entry.boundingClientRect.top < viewportTop ? 'above' : 'below';
            }
            continue;
          }
          if (seen.has(node)) continue;
          seen.add(node);
          const delay = order++ * Math.max(0, stagger);
          node.style.transitionDelay = delay > 0 ? `${delay.toFixed(3)}s` : '0s';
          window.requestAnimationFrame(() => {
            node.dataset.state = 'in';
          });
          if (animateOnce) observer.unobserve(node);
        }
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.08 },
    );
    for (const node of nodes) {
      node.dataset.state = 'below';
      observer.observe(node);
    }
    return () => observer.disconnect();
  }, [items.length, animation, animateOnce, stagger]);

  return (
    <div
      ref={listRef}
      className={`bit-list${className ? ` ${className}` : ''}`}
      data-bit-list=""
      data-bit-animation={animation}
    >
      {items.map((item, index) => (
        <div
          key={getKey ? getKey(item, index) : index}
          className={`bit-list__item${itemClassName ? ` ${itemClassName}` : ''}`}
          data-bit-item=""
          data-state={staticMode ? 'in' : 'below'}
          data-index={index}
        >
          {renderItem(item, index)}
        </div>
      ))}
    </div>
  );
}
