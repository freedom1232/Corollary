// Adapted from DavidHDev/react-bits · GlassSurface (MIT + Commons Clause)
// 改动（Youju Agent · 0.3.0）：只移植 SVG 折射引擎（renderer 固定为 svg；webgl 与 mirror 两套引擎、
// 页面样式镜像（MutationObserver）、形状描摹（shape 图片）全部未移植，displace 参数仅为对齐原 API 保留）；
// 折射贴图由内联 data-URI SVG 按实测尺寸现场生成，不发任何外部请求（原实现的字体/图片外链均无）；
// 颜色 / 边框 / 阴影 / 圆角走设计 Token（替换原 light-dark()/rgba 配色，映射里的红/蓝/黑为
// feDisplacementMap 的通道编码而非界面颜色）；--glass-frost / --glass-saturation 可由调用方样式覆盖；
// 组件本身不做动画，prefers-reduced-motion 时由调用方回落到普通 .glass 卡片。
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ElementType, type ReactNode } from 'react';
import './GlassSurface.css';

export interface GlassSurfaceProps {
  children?: ReactNode;
  className?: string;
  contentClassName?: string;
  style?: CSSProperties;
  /** 画在 HTML 上的标签，默认 div；读数卡用 article。 */
  as?: 'div' | 'article' | 'section';
  ariaLabel?: string;
  /** 圆角（px）；留空则读取元素的计算圆角（Token）。 */
  borderRadius?: number;
  /** 边缘折射带宽度（元素短边的比例）。 */
  borderWidth?: number;
  /** 折射贴图中心的亮度（%）。 */
  brightness?: number;
  /** 折射贴图中心的覆盖率。 */
  opacity?: number;
  /** 中心折射贴图的高斯模糊半径（px），决定边缘到中心的过渡软硬。 */
  blur?: number;
  /** 原 GlassSurface 的 WebGL 镜面位移强度；本移植只保留入参，SVG 引擎不消费。 */
  displace?: number;
  /** 玻璃底色浓度（0–1），覆盖 --glass-frost。 */
  backgroundOpacity?: number;
  /** 玻璃饱和度，覆盖 --glass-saturation。 */
  saturation?: number;
  distortionScale?: number;
  redOffset?: number;
  greenOffset?: number;
  blueOffset?: number;
  xChannel?: 'R' | 'G' | 'B';
  yChannel?: 'R' | 'G' | 'B';
  mixBlendMode?: CSSProperties['mixBlendMode'];
}

interface MapInput {
  width: number;
  height: number;
  radius: number;
  borderWidth: number;
  brightness: number;
  opacity: number;
  blur: number;
  mixBlendMode: CSSProperties['mixBlendMode'];
  redGradId: string;
  blueGradId: string;
  softId: string;
}

function buildDisplacementMap({
  width,
  height,
  radius,
  borderWidth,
  brightness,
  opacity,
  blur,
  mixBlendMode,
  redGradId,
  blueGradId,
  softId,
}: MapInput): string {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const edge = Math.min(w, h) * (borderWidth * 0.5);
  const innerW = Math.max(0, w - edge * 2);
  const innerH = Math.max(0, h - edge * 2);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="${redGradId}" x1="100%" y1="0%" x2="0%" y2="0%"><stop offset="0%" stop-color="black" stop-opacity="0"/><stop offset="100%" stop-color="red"/></linearGradient><linearGradient id="${blueGradId}" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="black" stop-opacity="0"/><stop offset="100%" stop-color="blue"/></linearGradient><filter id="${softId}" filterUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${h}" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${blur}"/></filter></defs><rect x="0" y="0" width="${w}" height="${h}" fill="black"/><rect x="0" y="0" width="${w}" height="${h}" rx="${radius}" fill="url(#${redGradId})"/><rect x="0" y="0" width="${w}" height="${h}" rx="${radius}" fill="url(#${blueGradId})" style="mix-blend-mode:${mixBlendMode}"/><rect x="${edge}" y="${edge}" width="${innerW}" height="${innerH}" rx="${radius}" fill="hsl(0 0% ${brightness}% / ${opacity})" filter="url(#${softId})"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export default function GlassSurface({
  children,
  className = '',
  contentClassName = '',
  style,
  as = 'div',
  ariaLabel,
  borderRadius,
  borderWidth = 0.07,
  brightness = 50,
  opacity = 0.93,
  blur = 11,
  displace = 0,
  backgroundOpacity,
  saturation,
  distortionScale = -180,
  redOffset = 0,
  greenOffset = 10,
  blueOffset = 20,
  xChannel = 'R',
  yChannel = 'G',
  mixBlendMode = 'difference',
}: GlassSurfaceProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const filterId = `bit-glass-filter-${uid}`;
  const redGradId = `bit-glass-red-${uid}`;
  const blueGradId = `bit-glass-blue-${uid}`;
  const softId = `bit-glass-soft-${uid}`;
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 400, h: 200 });
  const [radius, setRadius] = useState(borderRadius ?? 4);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      if (w > 0 && h > 0) {
        setSize((previous) => (previous.w === w && previous.h === h ? previous : { w, h }));
      }
      if (borderRadius === undefined) {
        const next = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
        setRadius((previous) => (previous === next ? previous : next));
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [borderRadius]);

  const mapUrl = useMemo(
    () =>
      buildDisplacementMap({
        width: size.w,
        height: size.h,
        radius,
        borderWidth,
        brightness,
        opacity,
        blur,
        mixBlendMode,
        redGradId,
        blueGradId,
        softId,
      }),
    [size.w, size.h, radius, borderWidth, brightness, opacity, blur, mixBlendMode, redGradId, blueGradId, softId],
  );

  const containerStyle = {
    ...style,
    '--filter-id': `url(#${filterId})`,
    ...(backgroundOpacity !== undefined ? { '--glass-frost': String(backgroundOpacity) } : {}),
    ...(saturation !== undefined ? { '--glass-saturation': String(saturation) } : {}),
  } as CSSProperties;

  const Tag = as as ElementType;

  return (
    <Tag
      ref={containerRef}
      className={`bit-glass bit-glass--svg${className ? ` ${className}` : ''}`}
      style={containerStyle}
      data-bit-glass=""
      data-displace={displace}
      aria-label={ariaLabel}
      role={ariaLabel && as === 'div' ? 'group' : undefined}
    >
      <svg className="bit-glass__filter" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
        <defs>
          <filter id={filterId} colorInterpolationFilters="sRGB" x="0%" y="0%" width="100%" height="100%">
            <feImage href={mapUrl} x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="map" />
            <feDisplacementMap
              in="SourceGraphic"
              in2="map"
              scale={distortionScale + redOffset}
              xChannelSelector={xChannel}
              yChannelSelector={yChannel}
              result="dispRed"
            />
            <feColorMatrix
              in="dispRed"
              type="matrix"
              values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
              result="red"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="map"
              scale={distortionScale + greenOffset}
              xChannelSelector={xChannel}
              yChannelSelector={yChannel}
              result="dispGreen"
            />
            <feColorMatrix
              in="dispGreen"
              type="matrix"
              values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
              result="green"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="map"
              scale={distortionScale + blueOffset}
              xChannelSelector={xChannel}
              yChannelSelector={yChannel}
              result="dispBlue"
            />
            <feColorMatrix
              in="dispBlue"
              type="matrix"
              values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
              result="blue"
            />
            <feBlend in="red" in2="green" mode="screen" result="rg" />
            <feBlend in="rg" in2="blue" mode="screen" result="output" />
            <feGaussianBlur in="output" stdDeviation="0.7" />
          </filter>
        </defs>
      </svg>
      <span className="bit-glass__sheen" aria-hidden="true" />
      <span className="bit-glass__rim" aria-hidden="true" />
      <div className={`bit-glass__content${contentClassName ? ` ${contentClassName}` : ''}`}>{children}</div>
    </Tag>
  );
}
