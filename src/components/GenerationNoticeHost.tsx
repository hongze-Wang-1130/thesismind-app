import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { DISCLAIMER_PATH, GENERATED_LABEL_TEXT } from "@/components/GeneratedLabel";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useEmbed } from "@/lib/embed";
import { PARTNER_MODE } from "@/lib/embedMode";
import { installGenerationNotice } from "@/lib/generationNotice";

/** 全站一个「开始之前」（lib/generationNotice.ts）：每个账号第一次生成前弹一次，只需点一下。
 *
 *  三句话是评审定的写法（c-end-ux §五.3）：生成的只是写作参考、提交的内容由本人负责、不承诺任何检测结果；
 *  和免责声明页（/legal/disclaimer）是同一套说法，都没写成“一概免责”（民法典第 497 条）。
 *  营业执照下来后请律师过一遍最终文字；改了意思就把 GENERATION_NOTICE_VERSION 和服务端的版本一起往后改，所有人会再看到一次。
 *  “看完整免责声明”新标签页打开：这边正要生成的东西不丢。
 *
 *  白标嵌入 / 托管分站 / 前端部署包也装（2026-10-04 门户对账：免责声明全覆盖）：代理的客户不能看出背后是谁，所以那里只说“本站”，
 *  不出现平台的名字、域名；平台的法律页在代理站点里不开放（App.tsx 把 /legal 转走），代理填了服务条款就链到代理自己的。 */
export function GenerationNoticeHost() {
  const [open, setOpen] = useState(false);
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const { brand } = useEmbed();

  useEffect(() => {
    installGenerationNotice(
      () =>
        new Promise<boolean>((resolve) => {
          resolver.current?.(false);
          resolver.current = resolve;
          setOpen(true);
        }),
    );
    return () => {
      installGenerationNotice(null);
      resolver.current?.(false);
      resolver.current = null;
    };
  }, []);

  const answer = (ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setOpen(false);
  };

  const terms = PARTNER_MODE ? brand?.legal_url || "" : "";
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) answer(false);
      }}
      title="开始之前"
      size="md"
    >
      <div className="space-y-4">
        <ul className="space-y-2.5 text-sm leading-6">
          <li>
            {PARTNER_MODE
              ? "生成的内容只是写作参考，不代表本站的观点，请自己核对、修改后再用。"
              : "生成的内容只是写作参考，不代表本平台的观点，请自己核对、修改后再用。"}
          </li>
          <li>最终提交的内容和署名由你本人负责，请遵守学校的规定。</li>
          <li>我们不承诺任何查重、检测或评审结果。</li>
        </ul>
        <p className="text-xs text-muted-foreground">{`结果旁会标注“${GENERATED_LABEL_TEXT}”。`}</p>
        <div className="space-y-2.5">
          <Button className="w-full" onClick={() => answer(true)}>
            我知道了，开始
          </Button>
          {!PARTNER_MODE ? (
            <p className="text-center text-xs">
              <Link to={DISCLAIMER_PATH} target="_blank" rel="noopener" className="text-link underline-offset-4 hover:underline">
                看完整免责声明
              </Link>
            </p>
          ) : terms ? (
            <p className="text-center text-xs">
              <a href={terms} target="_blank" rel="noopener noreferrer" className="text-link underline-offset-4 hover:underline">
                看本站服务条款
              </a>
            </p>
          ) : null}
        </div>
      </div>
    </Dialog>
  );
}
