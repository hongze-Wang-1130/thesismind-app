import { useEffect, useRef } from "react";

import { cn } from "@/lib/utils";

/** 首屏背后的动态背景：一道从产品卡片背后升起的地平线光弧（黑白灰的页面上只有这一道光带颜色）。
 *
 *  演变（用户逐版看过）：绕中心短划（照抄、没质感）→ 粒子拖尾（像雨丝）→ canvas 细线丝带（不高级、滚动卡）
 *  → WebGL 五色丝带（塑料质感）→ 暮光同色系丝带（2026-11-28 “一点也不高级”：三条彩带横穿整屏，抢标题、
 *  和黑白灰主题不搭）→ 现在这版。
 *
 *  现在：一个很大的圆只露出顶上一段弧，弧线是一条细亮线，上方是一层很薄的大气辉光，圆内迅速暗下去；
 *  颜色沿弧线从紫过渡到杏色，一小段高光沿弧线极慢地来回走，辉光有轻微的明暗起伏。画面大部分是留白，
 *  标题上方不放任何东西。
 *
 *  整块是一个片元着色器，没有 CSS 模糊、没有混合模式层（那两样是当年滚动卡的原因）：
 *  - 颗粒和抖动在着色器里加，淡的地方不出色阶；
 *  - 标题所在的椭圆里压淡，底部渐隐到透明，接下一屏不留分界线；
 *  - 鼠标左右移动时弧线跟着极轻微地偏；滚出视野或切到别的标签页时停帧；“减少动效”只画一帧；
 *    不支持 WebGL 的浏览器退回一张静态 CSS 渐变（index.css 的 .pf-static）。纯装饰，对读屏隐藏。 */

const VERTEX = `
attribute vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
`;

const FRAGMENT = `
precision highp float;
uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_mouse;
uniform float u_mouseOn;
uniform vec2 u_center;
uniform vec2 u_quiet;
uniform float u_horizon;
uniform float u_dark;
uniform vec3 u_a;
uniform vec3 u_b;
uniform vec3 u_core;
uniform float u_strength;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  vec2 uv = frag / u_res;
  float asp = u_res.x / u_res.y;
  float t = u_time;
  vec2 p = vec2((uv.x - 0.5) * asp, uv.y);

  float R = 2.6;
  vec2 c = vec2((u_mouse.x - 0.5) * 0.05 * u_mouseOn, u_horizon - R);
  vec2 q = p - c;
  float d = length(q) - R;
  float along = atan(q.x, q.y);
  float s = along * R;

  float lat = exp(-s * s * 1.5);
  float glintPos = 0.42 * sin(t * 0.09) + 0.1 * sin(t * 0.23 + 1.3);
  float glint = exp(-pow((s - glintPos) * 2.6, 2.0));
  float curtain = 0.72 + 0.28 * noise(vec2(s * 5.0 + t * 0.05, t * 0.11));
  curtain *= 0.85 + 0.15 * noise(vec2(s * 17.0 - t * 0.08, 3.0 + t * 0.06));

  float up = max(d, 0.0);
  float rim = exp(-abs(d) * 420.0);
  float bloom = exp(-abs(d) * 46.0);
  float atmo = exp(-up * 7.5) * curtain;
  float haze = exp(-up * 4.5);
  float inside = d < 0.0 ? exp(d * 30.0) : 1.0;

  float I = rim * (0.55 + 1.1 * glint) * lat
          + bloom * (0.28 + 0.5 * glint) * lat
          + atmo * 0.34 * lat
          + haze * 0.07 * exp(-s * s * 0.9);
  I *= inside;

  vec3 tint = mix(u_a, u_b, smoothstep(-0.55, 0.55, s + 0.12 * sin(t * 0.07)));
  float hot = clamp(rim * (0.6 + glint) + bloom * 0.35 * glint, 0.0, 1.0) * lat;
  vec3 col = mix(tint, u_core, hot * u_dark + hot * 0.25 * (1.0 - u_dark));

  vec2 qq = (uv - u_center) / u_quiet;
  float hush = smoothstep(0.5, 1.4, length(qq));
  float fade = smoothstep(0.0, 0.16, uv.y);
  float a = clamp(I, 0.0, 1.0) * (0.45 + 0.55 * hush) * fade * u_strength;
  float grain = hash(frag + fract(t * 7.0) * 100.0) - 0.5;
  // 颗粒 + 抖动：很淡的地方也不出一圈圈色阶
  a = clamp(a + grain * 0.03 * a + grain * 0.006 * step(0.002, a), 0.0, 1.0);
  gl_FragColor = vec4(col * a, a);
}
`;

type Tone = { a: string; b: string; core: string; strength: number };

/** 色调：弧线左端到右端的两个颜色（暮光：紫 → 杏），最亮处的颜色，整体浓淡；浅色、深色各一组。
 *  主题是黑白灰，颜色只在这道光上出现一点（10-15 用户要“首页的颜色加回来，不要完全黑白的”）。 */
export const SILK_TONES = {
  dusk: {
    light: { a: "#8d7be8", b: "#f0a37c", core: "#ffffff", strength: 0.8 },
    dark: { a: "#8f7bff", b: "#ffb089", core: "#ffffff", strength: 1.0 },
  },
} satisfies Record<string, { light: Tone; dark: Tone }>;

export type SilkToneName = keyof typeof SILK_TONES;

const DEFAULT_TONE: SilkToneName = "dusk";

function rgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function ParticleField({
  className,
  center = [0.5, 0.4],
  quiet = [0.32, 0.2],
  tone = DEFAULT_TONE,
  horizon,
  anchor,
}: {
  className?: string;
  /** 色调（见 SILK_TONES） */
  tone?: SilkToneName;
  /** 标题 / 卡片所在处（相对位置，y 从上往下）：这里的光压暗 */
  center?: [number, number];
  /** 压暗的椭圆半径（相对宽、高） */
  quiet?: [number, number];
  /** 弧线顶点的位置（相对高度，从上往下）；不给就落在 center 下面一点，正好从卡片背后升起来 */
  horizon?: number;
  /** 弧线从哪个元素背后升起（所在区块里的选择器）：量它的上沿当弧线顶点，窗口多宽、内容多高都对得上 */
  anchor?: string;
  /** 兼容旧调用（不再使用） */
  density?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [centerX, centerY] = center;
  const [quietX, quietY] = quiet;
  const toneName = tone;
  const horizonY = horizon ?? centerY + 0.12;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    // 画不了（没有 WebGL、着色器编不过、显卡把上下文收回去了）：藏起画布，换成一张静态渐变
    const fallback = () => {
      canvas.style.display = "none";
      canvas.parentElement?.classList.add("pf-static");
    };
    const gl = canvas.getContext("webgl", { premultipliedAlpha: true, antialias: false, alpha: true });
    if (!gl || gl.isContextLost()) {
      fallback();
      return;
    }
    const vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
    const program = gl.createProgram();
    if (!vs || !fs || !program) {
      fallback();
      return;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      fallback();
      return;
    }
    canvas.style.display = "";
    canvas.parentElement?.classList.remove("pf-static");
    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "a_pos");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    // 整块一次画满，不和底下混合；着色器直接输出预乘过的颜色
    gl.disable(gl.BLEND);
    const uniform = (name: string) => gl.getUniformLocation(program, name);
    const uRes = uniform("u_res");
    const uTime = uniform("u_time");
    const uA = uniform("u_a");
    const uB = uniform("u_b");
    const uCore = uniform("u_core");
    const uDark = uniform("u_dark");
    const uHorizon = uniform("u_horizon");
    const uStrength = uniform("u_strength");
    const uMouse = uniform("u_mouse");
    const uMouseOn = uniform("u_mouseOn");
    const uCenter = uniform("u_center");
    const uQuiet = uniform("u_quiet");

    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const isDark = () => document.documentElement.classList.contains("dark");
    // 弧线是一条细亮线，按屏幕像素算才不糊（上限 1.5 倍，高分屏不多算）；整块只有几十次指数运算，比丝带轻
    const SCALE = Math.min(window.devicePixelRatio || 1, 1.5);
    let width = 1;
    let height = 1;
    let horizonNow = horizonY;
    let raf = 0;
    let inView = true;
    let clock = Math.random() * 40;
    let last = performance.now();
    const mouse = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5, on: 0, target: 0 };

    const resize = () => {
      const box = canvas.getBoundingClientRect();
      width = Math.max(1, Math.round(box.width * SCALE));
      height = Math.max(1, Math.round(box.height * SCALE));
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
      // 弧线顶点落在指定元素上沿往下一点（从它背后升起）。用 offsetTop 一路加上去，不受入场动画的缩放影响
      const host = canvas.parentElement?.parentElement;
      const target = anchor && host ? host.querySelector(anchor) : null;
      if (target instanceof HTMLElement && host && box.height > 0) {
        let top = 0;
        let node: HTMLElement | null = target;
        while (node && node !== host) {
          top += node.offsetTop;
          node = node.offsetParent as HTMLElement | null;
        }
        horizonNow = (top + 24) / box.height;
      } else {
        horizonNow = horizonY;
      }
    };

    const render = (dt: number) => {
      clock += dt;
      const follow = 1 - Math.exp(-dt * 3);
      mouse.x += (mouse.tx - mouse.x) * follow;
      mouse.y += (mouse.ty - mouse.y) * follow;
      mouse.on += (mouse.target - mouse.on) * (1 - Math.exp(-dt * 2));
      mouse.target = Math.max(0, mouse.target - dt * 0.3);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(uRes, width, height);
      gl.uniform1f(uTime, clock);
      const dark = isDark();
      const palette = SILK_TONES[toneName][dark ? "dark" : "light"];
      gl.uniform3fv(uA, rgb(palette.a));
      gl.uniform3fv(uB, rgb(palette.b));
      gl.uniform3fv(uCore, rgb(palette.core));
      gl.uniform1f(uDark, dark ? 1 : 0);
      gl.uniform1f(uHorizon, 1 - horizonNow);
      gl.uniform1f(uStrength, palette.strength);
      gl.uniform2f(uMouse, mouse.x, mouse.y);
      gl.uniform1f(uMouseOn, mouse.on);
      // 着色器里 y 向上：页面上的相对位置要翻过来
      gl.uniform2f(uCenter, centerX, 1 - centerY);
      gl.uniform2f(uQuiet, quietX, quietY);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      render(dt);
      raf = window.requestAnimationFrame(frame);
    };
    const start = () => {
      if (reduce || raf || !inView || document.hidden) return;
      last = performance.now();
      raf = window.requestAnimationFrame(frame);
    };
    const stop = () => {
      if (raf) window.cancelAnimationFrame(raf);
      raf = 0;
    };

    resize();
    render(0);
    start();

    const onResize = () => {
      resize();
      render(0);
    };
    const onPointer = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      if (event.clientY < box.top || event.clientY > box.bottom) return;
      mouse.tx = (event.clientX - box.left) / Math.max(1, box.width);
      mouse.ty = 1 - (event.clientY - box.top) / Math.max(1, box.height);
      mouse.target = 1;
    };
    const onVisibility = () => (document.hidden ? stop() : start());
    const onLost = (event: Event) => {
      event.preventDefault();
      stop();
      fallback();
    };
    const observer = typeof IntersectionObserver === "function"
      ? new IntersectionObserver(([entry]) => {
          inView = Boolean(entry?.isIntersecting);
          if (inView) start();
          else stop();
        })
      : null;
    observer?.observe(canvas);
    // 区块高度变了（上面多出一条“继续上次”、字体载入）弧线位置要跟着重量
    const sizeWatch = typeof ResizeObserver === "function" ? new ResizeObserver(() => onResize()) : null;
    sizeWatch?.observe(canvas);
    const themeWatch = new MutationObserver(() => {
      if (!raf) render(0);
    });
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    window.addEventListener("resize", onResize);
    if (!reduce) window.addEventListener("pointermove", onPointer, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    canvas.addEventListener("webglcontextlost", onLost);
    return () => {
      stop();
      observer?.disconnect();
      sizeWatch?.disconnect();
      themeWatch.disconnect();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointer);
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("webglcontextlost", onLost);
      // 只释放这次建的东西，不收回上下文：开发模式下效果会对同一块画布再跑一遍，上下文收回了就再也拿不到
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [centerX, centerY, quietX, quietY, toneName, horizonY, anchor]);

  return (
    <div aria-hidden="true" data-slot="particle-field" className={cn("pointer-events-none absolute inset-0 -z-10", className)}>
      <canvas ref={ref} className="pf-canvas absolute inset-0 size-full" />
    </div>
  );
}
