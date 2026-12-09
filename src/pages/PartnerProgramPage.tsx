import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, Code2, Globe, LayoutTemplate } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { BackLink } from "@/components/BackLink";
import { PageIntro } from "@/components/ui/page-intro";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { LoadError } from "@/components/ui/load-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import {
  PARTNER_STATUS_KEY,
  type PartnerApplication,
  type PartnerStatus,
  usePartnerStatus,
} from "@/features/agent-console/consoleApi";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { fmtBJ } from "@/lib/time";
import { cn } from "@/lib/utils";
import { chipClass } from "@/lib/segmented";

/** 成为代理（/partner，docs/agent_program.md §1）：三种接入各要做什么、钱怎么走、能拿到什么；登录后填申请、看审核结果。
 *  只在平台自己的站点上（代理的分站 / 嵌入里没有这一页，App.tsx 里判断）。 */

const INTRO = (
  <>
    <b>这是什么：</b>用你自己的品牌（名字、logo、颜色、客服）给你的客户提供写作服务，论文由平台生成、交付。
    <br />
    <b>怎么用：</b>在这页下面填一份申请，平台审核通过后，你的账号就能进「代理后台」：分站地址、客户、订单、钱包、开发对接都在那里。
    <br />
    <b>拿去干什么：</b>把分站链接发给客户，或者嵌进你自己的网站；你负责拉客户和服务，平台负责生成和交付。
  </>
);

const MODES = [
  {
    key: "site",
    icon: Globe,
    title: "托管分站",
    tag: "最推荐",
    body: "什么都不用部署：审核通过就有你自己的分站地址，页头、标题、颜色、客服都换成你的；以后还能用子域名，或者绑你自己的域名。",
    fit: "绝大多数代理",
  },
  {
    key: "embed",
    icon: LayoutTemplate,
    title: "嵌进自己的网站",
    tag: "",
    body: "已经有网站、想保留自己的账号体系：你的服务端调一个接口换一张一次性票据，把工作台嵌进页面，或者发给客户一个链接。",
    fit: "有网站、懂一点技术",
  },
  {
    key: "shell",
    icon: Code2,
    title: "自建前端",
    tag: "",
    body: "下载「前端部署包」（打包好的客户端，只改一个配置文件），放到你自己的服务器和备过案的域名上；也可以完全按开发者文档自己做。",
    fit: "有技术、要用自己服务器的",
  },
];

const GETS = [
  "自己的分站和品牌设置：名字、logo、主色、客服联系方式、出图水印",
  "代理后台：名下客户、订单、钱包与结算、站点、开发对接",
  "按你发放的开发者文档和前端部署包，自建前端也能很快上线",
  "生成、交付、参考文献查出处、格式排版都由平台负责",
];

function ModeCards() {
  return (
    <div className="grid gap-3 md:grid-cols-3">
      {MODES.map((mode, index) => {
        const Icon = mode.icon;
        return (
          <div
            key={mode.key}
            className="announce-in flex flex-col rounded-2xl border bg-card p-5 card-lift"
            style={{ animationDelay: `${index * 70}ms` }}
          >
            <div className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-lg bg-secondary">
                <Icon className="size-4" />
              </span>
              <p className="font-semibold">{mode.title}</p>
              {mode.tag && <Badge variant="success">{mode.tag}</Badge>}
            </div>
            <p className="mt-3 flex-1 text-sm leading-relaxed text-muted-foreground">{mode.body}</p>
            <p className="mt-3 text-xs text-muted-foreground">适合：{mode.fit}</p>
          </div>
        );
      })}
    </div>
  );
}

function MoneyFlows() {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <div className="rounded-2xl border bg-card p-5">
        <p className="font-semibold">分成模式（默认）</p>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          客户在平台充值付款，平台按完成的订单给你分成（比例审核时谈好），按月对账。你不用垫钱，也不用管收款。
        </p>
      </div>
      <div className="rounded-2xl border bg-card p-5">
        <p className="font-semibold">预存模式</p>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          你先往平台预存一笔，按自己的价格卖给客户（平台价 × 你的倍率），在代理后台给客户划余额。客户看到和付的都是你定的价。
        </p>
      </div>
    </div>
  );
}

type Draft = { name: string; contact: string; scale: string; modes: string[]; note: string };

function fromApplication(row: PartnerApplication | null): Draft {
  return {
    name: row?.name ?? "",
    contact: row?.contact ?? "",
    scale: row?.scale || "lt10",
    modes: row?.modes?.length ? row.modes : ["site"],
    note: row?.note ?? "",
  };
}

function ApplicationForm({ status }: { status: PartnerStatus }) {
  const client = useQueryClient();
  const [draft, setDraft] = useState<Draft>(() => fromApplication(status.application));
  const [error, setError] = useState("");
  useEffect(() => setDraft(fromApplication(status.application)), [status.application?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((prev) => ({ ...prev, [key]: value }));
  // 不走 useMutation：表单的错误就写在表单下面，不再另弹一个"没有成功"
  const [busy, setBusy] = useState(false);
  const toggleMode = (key: string) =>
    set("modes", draft.modes.includes(key) ? draft.modes.filter((item) => item !== key) : [...draft.modes, key]);
  const valid = draft.name.trim().length >= 2 && draft.contact.trim().length >= 5 && draft.modes.length > 0;

  async function submit() {
    setBusy(true);
    setError("");
    try {
      await api.post<{ application: PartnerApplication }>("/partner/application", draft);
      toast.success("申请已提交", "审核结果会显示在这一页。");
      await client.invalidateQueries({ queryKey: PARTNER_STATUS_KEY });
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (valid && !busy) void submit();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="partner-name">称呼 / 公司</Label>
          <Input id="partner-name" maxLength={40} placeholder="例如 张老师 / 某某教育" value={draft.name} onChange={(event) => set("name", event.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="partner-contact">联系方式</Label>
          <Input id="partner-contact" maxLength={40} placeholder="手机号或微信号" value={draft.contact} onChange={(event) => set("contact", event.target.value)} />
        </div>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">预计规模</p>
        <Segmented
          ariaLabel="预计规模"
          value={draft.scale}
          onChange={(value) => set("scale", value)}
          options={status.options.scales.map((item) => ({ value: item.value, label: item.label.replace("位客户", "") }))}
        />
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">想用哪种形态（可以多选）</p>
        <div className="flex flex-wrap gap-2">
          {status.options.modes.map((item) => {
            const on = draft.modes.includes(item.value);
            return (
              <button
                key={item.value}
                type="button"
                aria-pressed={on}
                onClick={() => toggleMode(item.value)}
                className={chipClass({ active: on, outlined: true, className: "min-h-9 text-sm" })}
              >
                <Check className={cn("size-3.5 transition-[opacity,transform] duration-200", on ? "scale-100 opacity-100" : "scale-75 opacity-0")} />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="partner-note">备注（选填）</Label>
        <Textarea id="partner-note" rows={3} maxLength={300} placeholder="你现在怎么接单、主要做哪些学校 / 专业、有什么想问的" value={draft.note} onChange={(event) => set("note", event.target.value)} />
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button type="submit" size="lg" className="w-full rounded-full sm:w-auto" loading={busy} disabled={!valid}>
        提交申请
      </Button>
    </form>
  );
}

function PendingCard({ application }: { application: PartnerApplication }) {
  const client = useQueryClient();
  const withdraw = useMutation({
    mutationFn: () => api.post("/partner/application/withdraw"),
    onSuccess: () => {
      toast.info("申请已撤回", "改好后可以重新提交。");
      client.invalidateQueries({ queryKey: PARTNER_STATUS_KEY });
    },
  });
  return (
    <div className="announce-in space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="warning">审核中</Badge>
        <span className="text-sm text-muted-foreground">提交于 {fmtBJ(application.created_at)}</span>
      </div>
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        <div><dt className="text-xs text-muted-foreground">称呼 / 公司</dt><dd>{application.name}</dd></div>
        <div><dt className="text-xs text-muted-foreground">联系方式</dt><dd>{application.contact}</dd></div>
        <div><dt className="text-xs text-muted-foreground">预计规模</dt><dd>{application.scale_label}</dd></div>
        <div><dt className="text-xs text-muted-foreground">想用的形态</dt><dd>{application.mode_labels.join("、")}</dd></div>
      </dl>
      <p className="text-sm text-muted-foreground">平台会尽快审核，有问题会按你留的联系方式联系你。想改内容可以先撤回再重新提交。</p>
      <Button variant="outline" size="sm" loading={withdraw.isPending} onClick={() => withdraw.mutate()}>
        撤回申请
      </Button>
    </div>
  );
}

function ApplySection() {
  const { signedIn } = useSession();
  const status = usePartnerStatus(signedIn);
  if (!signedIn) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">申请要先登录：审核通过后，就用这个账号进代理后台。</p>
        <Link to={`/login?next=${encodeURIComponent("/partner")}`} className={cn(buttonVariants({ size: "lg" }), "rounded-full")}>
          登录后申请
        </Link>
      </div>
    );
  }
  if (status.isLoading) return <Skeleton className="h-48" />;
  if (status.isError || !status.data) {
    return <LoadError title="申请状态暂时读不到" error={status.error} compact retrying={status.isFetching} onRetry={() => void status.refetch()} />;
  }
  const data = status.data;
  if (data.agent) {
    return (
      <div className="announce-in space-y-3">
        <p className="text-sm">
          你已经是代理「<span className="font-medium" data-no-convert>{data.agent.name}</span>」（编号 <span className="font-mono">{data.agent.code}</span>）的负责人。
        </p>
        <Link to="/agent" className={cn(buttonVariants({ size: "lg" }), "rounded-full")}>
          进入代理后台 <ArrowRight className="size-4" />
        </Link>
      </div>
    );
  }
  if (data.application?.status === "pending") return <PendingCard application={data.application} />;
  if (!data.can_apply) return <p className="text-sm text-muted-foreground">{data.message}</p>;
  return (
    <div className="space-y-5">
      {data.application?.status === "rejected" && (
        <div className="rounded-xl bg-destructive/10 px-4 py-3 text-sm">
          <p className="font-medium text-destructive">上一次申请没有通过</p>
          {data.application.reject_reason && <p className="mt-1 text-foreground/80">原因：{data.application.reject_reason}</p>}
          <p className="mt-1 text-muted-foreground">按原因改好后可以重新提交。</p>
        </div>
      )}
      <ApplicationForm status={data} />
    </div>
  );
}

/** 标题行右边的主操作（2026-12-04 系统整理第②期：申请区在两大段介绍后面，1366×768 下 y≈1190，一屏看不到）。
 *  按申请状态换说法：没登录先登录（登录完回到这一页）；已经是代理直接进代理后台；其余滚到下面的申请区（待审看进度、能申请就填表）。
 *  申请状态和下面申请区读的是同一个查询（usePartnerStatus），不多打一次接口。 */
function ApplyShortcut() {
  const { signedIn } = useSession();
  const status = usePartnerStatus(signedIn);
  const solid = cn(buttonVariants(), "press shrink-0 rounded-full px-5");
  if (!signedIn) {
    return (
      <Link to={`/login?next=${encodeURIComponent("/partner")}`} className={solid}>
        登录后申请
      </Link>
    );
  }
  if (status.data?.agent) {
    return (
      <Link to="/agent" className={solid}>
        进入代理后台 <ArrowRight className="size-4" />
      </Link>
    );
  }
  const pending = status.data?.application?.status === "pending";
  return (
    <Button
      className="press shrink-0 rounded-full px-5"
      variant={pending ? "outline" : "default"}
      onClick={() => {
        const target = document.getElementById("apply");
        target?.scrollIntoView({ behavior: "smooth", block: "start" });
        // 能填表时焦点落到第一个输入框（键盘用户不用再按十几下 Tab）
        document.getElementById("partner-name")?.focus({ preventScroll: true });
      }}
    >
      {pending ? "看申请进度" : "申请成为代理"}
    </Button>
  );
}

export function PartnerProgramPage() {
  const example = `${window.location.origin}/s/你的编号/`;
  return (
    <div className="space-y-10">
      <div>
        <BackLink title="成为代理" />
        <PageIntro pageKey="partner-program" title="成为代理" intro={INTRO}>
          <ApplyShortcut />
        </PageIntro>
      </div>

      <section className="announce-in rounded-3xl border px-5 py-8 sm:px-8 sm:py-10">
        <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">用你自己的品牌，提供写作服务</h2>
        <p className="mt-3 max-w-2xl text-body-lg leading-relaxed text-muted-foreground">
          论文由平台生成、交付，你只管拉客户、定价格、做服务。审核通过就有自己的分站
          （<span className="break-all font-mono text-foreground/80">{example}</span>）和代理后台。
        </p>
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">三种接入，随便选（可以同时用）</h2>
        <ModeCards />
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">钱怎么走</h2>
        <MoneyFlows />
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">你能拿到什么</h2>
        <ul className="grid gap-2 sm:grid-cols-2">
          {GETS.map((item) => (
            <li key={item} className="flex items-start gap-2 text-sm leading-relaxed">
              <Check className="mt-0.5 size-4 shrink-0 text-foreground/70" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="scroll-mt-20 space-y-4 rounded-2xl border bg-card p-5 sm:p-6" id="apply">
        <h2 className="text-lg font-semibold">申请</h2>
        <ApplySection />
      </section>
    </div>
  );
}
