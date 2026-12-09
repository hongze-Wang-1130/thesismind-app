import { Info } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { cn } from "@/lib/utils";

/** 这次聚焦是不是键盘带来的。鼠标、触屏点按钮给的焦点不算：以前焦点一来就弹提示，触屏上
 *  "获得焦点打开、紧跟着的点击又把它切回关"，第一下点了没反应，要点两下才看得到。
 *  弹窗打开时程序把焦点塞过来，也不该自己弹出来。老浏览器不认这个伪类时按键盘算。 */
function keyboardFocus(element: Element): boolean {
  try {
    return element.matches(":focus-visible");
  } catch {
    return true;
  }
}

/** 被动式说明：一个安静的 ⓘ，不把一段字摆在页面上。
 *
 *  用户看页面时想看到的是功能本身，不是使用说明；说明只在他真想知道"这是什么"时出现。
 *  三种用法各管各的：鼠标悬停就出、移开就收，点一下不会反而关掉；触屏点一下开，再点一下、点提示框或点别处收起；
 *  键盘 Tab 到它就出，回车切换，Esc 收起（在对话框里先收提示，再按一次才关对话框）。
 *  提示框渲染到 body 上、按触发点定位并卡在视口内——放在窄侧栏、可滚动区域里也不会被裁掉。 */
export function InfoTip({ text, className, buttonId }: { text: React.ReactNode; className?: string; buttonId?: string }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; above: boolean } | null>(null);
  const ref = useRef<HTMLButtonElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  // 这次点击是哪种指针按下的：鼠标的点击只负责"保持打开"（悬停时已经开了），触屏和键盘的点击才是开关
  const pressedBy = useRef("");
  const id = useId();
  const WIDTH = 272;

  useLayoutEffect(() => {
    if (!open || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const margin = 12;
    const left = Math.min(Math.max(rect.left + rect.width / 2 - WIDTH / 2, margin), window.innerWidth - WIDTH - margin);
    const above = rect.bottom + 140 > window.innerHeight && rect.top > 160;
    setPos({ top: above ? rect.top - 8 : rect.bottom + 8, left, above });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    // 点到按钮和提示框以外就收起：iOS 上点按钮不给焦点，靠失焦关不掉
    const outside = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && (ref.current?.contains(target) || tipRef.current?.contains(target))) return;
      setOpen(false);
    };
    // 鼠标悬停打开、焦点不在 ⓘ 上时也能用 Esc 收起
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <>
      <button
        ref={ref}
        id={buttonId}
        type="button"
        aria-label="说明"
        aria-describedby={open ? id : undefined}
        className={cn(
          "inline-flex items-center align-middle text-muted-foreground/70 transition-colors hover:text-foreground focus-visible:text-foreground focus-visible:outline-none",
          // ⓘ 只有 14px：热区往外扩成约 30px，触屏上约 44px（11-08 走查，手机上常常点不中）。字和图标不变大
          "relative after:absolute after:-inset-2 after:content-[''] pointer-coarse:after:-inset-[15px]",
          className,
        )}
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") setOpen(true);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") setOpen(false);
        }}
        onPointerDown={(event) => {
          pressedBy.current = event.pointerType;
        }}
        onFocus={(event) => {
          if (keyboardFocus(event.currentTarget)) setOpen(true);
        }}
        onBlur={() => setOpen(false)}
        onClick={() => {
          const by = pressedBy.current;
          pressedBy.current = "";
          if (by === "mouse") setOpen(true);
          else setOpen((value) => !value);
        }}
        onKeyDown={(event) => {
          // 提示开着时 Esc 只收提示，不让它冒到外面的对话框；已经收起时照常交给对话框
          if (event.key === "Escape" && open) {
            event.stopPropagation();
            setOpen(false);
          }
        }}
      >
        <Info className="size-3.5" strokeWidth={1.75} />
      </button>
      {open && pos && createPortal(
        <span
          ref={tipRef}
          role="tooltip"
          id={id}
          style={{ position: "fixed", top: pos.top, left: pos.left, width: WIDTH, transform: pos.above ? "translateY(-100%)" : undefined }}
          className="glass-panel announce-in z-[70] block rounded-xl p-3 text-left text-xs font-normal leading-relaxed text-foreground shadow-lg"
          // 按下时不抢焦点：否则 ⓘ 先失焦把提示框收掉，这一下点击就落到了下面的元素上（比如能切主模型的卡片）
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            // 提示框挂在 body 上，React 事件却仍沿组件树往上冒：放在可点击的卡片里时，点提示框不能算点了卡片
            event.stopPropagation();
            setOpen(false);
          }}
        >
          {text}
        </span>,
        document.body,
      )}
    </>
  );
}
