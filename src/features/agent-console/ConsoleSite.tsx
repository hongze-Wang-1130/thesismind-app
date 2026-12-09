import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { BrandForm } from "@/features/agent-console/BrandForm";
import { CodeBlock, CopyLine, Section } from "@/features/agent-console/ConsoleParts";
import {
  type ConsoleAgent,
  type DnsInstructions,
  type DomainRow,
  SITE_KEY,
  useConsoleSite,
} from "@/features/agent-console/consoleApi";
import { api } from "@/lib/api";
import { LoadError } from "@/components/ui/load-error";
import { confirmAction } from "@/lib/confirm";
import { fmtBJMonthDayTime } from "@/lib/time";

/** 站点：分站地址（路径 / 子域名）、自有域名（填域名 → CNAME 说明 → 检测 DNS → 状态）、品牌、嵌入代码。 */

function DnsTable({ instructions, domain }: { instructions: DnsInstructions; domain: string }) {
  const labels = domain.split(".");
  const host = labels.length > 2 ? labels.slice(0, -2).join(".") : "@";
  return (
    <div className="space-y-3 text-sm">
      <p className="text-muted-foreground">到你买域名的地方（阿里云、腾讯云 DNS 等）给 <span className="font-mono text-foreground">{domain}</span> 加一条记录：</p>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-body-sm [&_td]:px-3 [&_td]:py-2 [&_th]:px-3 [&_th]:py-1.5 [&_th]:text-left [&_th]:text-xs [&_th]:font-medium [&_th]:text-muted-foreground">
          <thead className="bg-secondary">
            <tr>
              <th>记录类型</th>
              <th>主机记录</th>
              <th>记录值</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {instructions.cname.value && (
              <tr>
                <td>CNAME（推荐）</td>
                <td className="font-mono">{host === "@" ? "（根域名不能用 CNAME，用下面的 A 记录）" : host}</td>
                <td className="break-all font-mono">{instructions.cname.value}</td>
              </tr>
            )}
            {instructions.a.values.length > 0 && (
              <tr>
                <td>A</td>
                <td className="font-mono">{host}</td>
                <td className="break-all font-mono">{instructions.a.values.join("、")}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">加好以后点「检测」。DNS 生效一般几分钟，最长要几个小时；检测通过后平台会给这个域名签 https 证书。</p>
    </div>
  );
}

function DomainItem({ row, instructions, disabled }: { row: DomainRow; instructions: DnsInstructions; disabled: boolean }) {
  const client = useQueryClient();
  const [busy, setBusy] = useState<"" | "check" | "remove">("");
  const variant = row.status === "verified" ? (row.tls_ready ? "success" : "secondary") : "warning";

  async function check() {
    setBusy("check");
    try {
      const reply = await api.post<{ verified: boolean; domain: DomainRow }>(`/agent-console/domains/${encodeURIComponent(row.domain)}/check`);
      if (reply.verified) toast.success("解析通过了", "平台会尽快签好 https 证书，签好后状态变成“已生效”。");
      else toast.info("还没指过来", reply.domain.message);
      client.invalidateQueries({ queryKey: SITE_KEY });
    } catch (caught) {
      toast.error("检测没有成功", (caught as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function remove() {
    if (!(await confirmAction({ title: `不再使用 ${row.domain}？`, description: "客户用这个域名就打不开你的分站了。", confirmLabel: "不再使用", tone: "danger" }))) return;
    setBusy("remove");
    try {
      await api.del(`/agent-console/domains/${encodeURIComponent(row.domain)}`);
      client.invalidateQueries({ queryKey: SITE_KEY });
    } catch (caught) {
      toast.error("没有删掉", (caught as Error).message);
    } finally {
      setBusy("");
    }
  }

  return (
    <li className="announce-in space-y-2 py-3">
      {/* 域名按自己的长度占位（flex-auto，不是 flex-1）：一行放不下时状态和按钮整个换到下一行，域名不被从中间截断成两行 */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-auto break-all font-mono text-sm">{row.domain}</span>
        <Badge variant={variant}>{row.status_label}</Badge>
        <Button size="sm" variant="outline" loading={busy === "check"} disabled={disabled || busy !== ""} onClick={() => void check()}>
          检测
        </Button>
        <Button size="sm" variant="ghost" loading={busy === "remove"} disabled={disabled || busy !== ""} onClick={() => void remove()}>
          删除
        </Button>
      </div>
      {row.message && (
        <p className="text-xs text-muted-foreground">
          {row.checked_at ? `${fmtBJMonthDayTime(row.checked_at)} 检测：` : ""}
          {row.message}
        </p>
      )}
      {row.status !== "verified" && (
        <Disclosure label="怎么设置解析" defaultOpen={!row.checked_at}>
          <DnsTable instructions={instructions} domain={row.domain} />
        </Disclosure>
      )}
      {row.url && row.tls_ready && <CopyLine value={row.url} open />}
    </li>
  );
}

function Domains({ agent }: { agent: ConsoleAgent }) {
  const client = useQueryClient();
  const site = useConsoleSite();
  const [domain, setDomain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (site.isLoading) return <Skeleton className="h-32" />;
  if (site.isError || !site.data) return <LoadError title="分站设置读不到" error={site.error} compact retrying={site.isFetching} onRetry={() => void site.refetch()} />;
  const data = site.data;

  async function add() {
    setBusy(true);
    setError("");
    try {
      await api.post("/agent-console/domains", { domain: domain.trim() });
      setDomain("");
      client.invalidateQueries({ queryKey: SITE_KEY });
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault();
          if (domain.trim() && !busy) void add();
        }}
      >
        <Input placeholder="例如 lunwen.example.com" value={domain} onChange={(event) => setDomain(event.target.value)} disabled={agent.disabled} />
        <Button type="submit" loading={busy} disabled={agent.disabled || !domain.trim() || data.domains.length >= data.max_domains}>
          添加域名
        </Button>
      </form>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {data.domains.length === 0 ? (
        <p className="text-sm text-muted-foreground">还没有绑自有域名。用自己的域名要先在域名那边加一条解析记录（添加后会告诉你怎么加），最多 {data.max_domains} 个。</p>
      ) : (
        <ul className="divide-y">
          {data.domains.map((row) => (
            <DomainItem key={row.domain} row={row} instructions={data.instructions} disabled={agent.disabled} />
          ))}
        </ul>
      )}
    </div>
  );
}

function EmbedCodes({ agent }: { agent: ConsoleAgent }) {
  const site = useConsoleSite();
  const link = agent.site.path_url;
  const button = `<a href="${link}" target="_blank" rel="noopener" style="display:inline-block;padding:10px 20px;border-radius:999px;background:#111;color:#fff;text-decoration:none">在线写作</a>`;
  const server = site.data
    ? `# 你的服务端（代理密钥只放这里）：给这位客户换一张 ${site.data.embed.ticket_ttl_seconds} 秒、只能用一次的票据\ncurl -X POST "${site.data.embed.ticket_endpoint}" \\\n  -H "X-Agent-Key: 你的代理密钥" -H "Content-Type: application/json" -d '{}'\n# 返回 {"embed_url": "…"}：每次打开页面现换一张，放进下面的 iframe`
    : "";
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <p className="text-sm font-medium">放一个按钮，链到你的分站</p>
        <p className="text-xs text-muted-foreground">贴到你的网站、公众号文章或小程序 web-view 里都行，客户点开就是你的分站。</p>
        <CodeBlock code={button} />
      </div>
      {site.data && (
        <div className="space-y-2">
          <p className="text-sm font-medium">嵌进你自己的网站（客户用你的账号体系登录）</p>
          <p className="text-xs text-muted-foreground">
            要先在「开发对接」生成代理密钥，并把你的网站地址登记到“允许的来源域名”。客户每次打开页面，由你的服务端现换一张票据：
          </p>
          <CodeBlock code={server} label="复制命令" />
          <CodeBlock code={site.data.embed.iframe} label="复制 iframe" />
        </div>
      )}
    </div>
  );
}

export function ConsoleSite({ agent }: { agent: ConsoleAgent }) {
  const location = useLocation();
  const brandRef = useRef<HTMLDivElement>(null);
  // 概览上手清单的“设好品牌”链到 /agent/site#brand：单页应用里地址带 # 不会自己滚过去，这里滚一下
  useEffect(() => {
    if (location.hash === "#brand") brandRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [location.hash]);
  return (
    <div className="space-y-5">
      <Section
        title="分站地址"
        tip="客户打开这个地址，看到的是你的名字、logo 和颜色；在这里注册的客户都算你的。"
        action={agent.site_enabled ? <Badge variant="success">开通中</Badge> : <Badge variant="muted">已关闭</Badge>}
      >
        <div className="space-y-3">
          <CopyLine value={agent.site.path_url} open={agent.site_enabled} />
          {agent.site.subdomain_url && (
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">
                子域名分站{agent.site.subdomain_live ? "" : "（即将开通：开通后同样能用，不用你做任何事）"}
              </p>
              {agent.site.subdomain_live ? <CopyLine value={agent.site.subdomain_url} open /> : <p className="font-mono text-sm text-muted-foreground">{agent.site.subdomain_url}</p>}
            </div>
          )}
          {!agent.site_enabled && <p className="text-sm text-muted-foreground">分站被平台关闭了，客户暂时打不开；有疑问请联系平台客服。</p>}
        </div>
      </Section>

      {/* 品牌是上手第一步，排在自有域名前面 */}
      <div id="brand" ref={brandRef} className="scroll-mt-24">
        <Section title="品牌" tip="分站、嵌入页、自建前端的页头、标题栏、主色、客服和出图水印都用这一份；保存后下一次打开就生效。">
          <BrandForm disabled={agent.disabled} />
        </Section>
      </div>

      <Section
        title="自有域名"
        tip="想让客户用你自己的域名打开分站：先在这里添加域名，再按说明到域名服务商那里加一条 CNAME（或 A）记录，最后点检测。检测通过的域名自动加入你的来源域名。"
      >
        <Domains agent={agent} />
      </Section>

      <Section title="嵌入代码" tip="把分站挂到你已有的网站上：最简单是放一个链接按钮；要客户用你自己的账号登录，就用嵌入（需要代理密钥）。">
        <EmbedCodes agent={agent} />
      </Section>
    </div>
  );
}
