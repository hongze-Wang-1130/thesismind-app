import { useMutation, useQuery } from "@tanstack/react-query";
import { ChevronDown, Download, PenTool, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { chipClass } from "@/lib/segmented";
import { readLocale } from "@/lib/locale";
import { GeneratedLabel } from "@/components/GeneratedLabel";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { InfoTip } from "@/components/ui/infotip";
import { Input } from "@/components/ui/input";
import { LongWait } from "@/components/ui/long-wait";
import { MoreMenu, type MoreMenuItem } from "@/components/ui/more-menu";
import { TextButton } from "@/components/ui/text-button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { PayTag } from "@/features/billing/PayTag";
import { postForFile, safeFilename, saveFile } from "@/features/diagrams/diagramApi";
import { takeHandoff } from "@/features/draw/figureHandoff";
import {
  FigureWorkbench, OptionChips, PreviewStage, StyleRow, WorkbenchAction, WorkbenchAsk, WorkbenchError, WorkbenchStyle, scrollToPreview,
} from "@/features/draw/workbench/FigureWorkbench";

/** E-R 图（数据库设计）：给建表脚本 → E-R 图（黑白教材画法）+ 表结构说明书（Word）。
 *
 *  2026-12-06 起和另外六类图同一张版（features/draw/workbench/FigureWorkbench.tsx）：
 *    左栏 ①「要画什么」粘 / 拖 / 上传建表 SQL，「用示例试一试」轮着换几个毕设常见题目的示例；
 *         ②「样式」一行一项：属性、字号、间距、主键（以前是收在小面板里的滑杆，现在和别的图一样是几选一）；
 *         ③「生成」（解析、排版不计次），下面固定「从空白画布开始」「用模板开始」；
 *    右栏 预览：没出图时是 E-R 图示例，出了图是你的图（服务端出的图，换范围 / 样式 / 名字自动重画）；图框上面一排切全局与各表，
 *         下面是下载 PNG、打包、Word、在画布里改；再往下「表结构文档」（三线表、缺的中文名就地填、自动补中文名）。
 *  以前页面里嵌着一块画布（改完再「保存到我的图」）；现在和其他几类图一样，要手改就「在画布里改」，存进「我的图」接着改。 */

type Column = { name: string; type: string; nullable: boolean; pk: boolean; unique: boolean; auto: boolean; default: string | null; comment: string; fk: { table: string; column: string } | null };
type Table = { name: string; comment: string; columns: Column[]; primary_key: string[]; foreign_keys: Array<{ columns: string[]; ref_table: string; ref_columns: string[] }> };
type Relationship = { name: string; from: string; to: string; from_card: string; to_card: string; via: string; attrs: string[]; inferred?: boolean };
type Names = Record<string, { comment?: string; columns?: Record<string, string> }>;
type Parsed = { tables: Table[]; relationships: Relationship[]; warnings: string[]; missing_names: Record<string, { comment: boolean; columns: string[] }>; preview_available: boolean };
type Sample = { id: string; name: string; tables: number };
type Style = { entity_font: number; attr_font: number; relation_font: number; attr_distance: number; pk_underline: boolean };

/** 字号三档：表名 / 属性 / 联系（标准档就是以前的默认值） */
const FONT_SIZES: Record<string, Pick<Style, "entity_font" | "attr_font" | "relation_font">> = {
  small: { entity_font: 15, attr_font: 12, relation_font: 13 },
  normal: { entity_font: 18, attr_font: 14, relation_font: 15 },
  large: { entity_font: 22, attr_font: 17, relation_font: 18 },
};
/** 属性离实体多远：三档 */
const SPACINGS: Record<string, number> = { tight: 0.8, normal: 1.0, loose: 1.4 };
const ER_SAMPLE = `/tools/diagram-kinds/preview/${encodeURIComponent("E-R 图")}?size=lg&style=mono`;

async function readTextFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file, "utf-8");
  });
}

/** 表结构文档：附录里三线表的写法，缺的中文名就地填（失焦时定下来，图跟着重画） */
function StructureDoc({ parsed, names, onName, onCommit }: {
  parsed: Parsed;
  names: Names;
  onName: (table: string, column: string | null, value: string) => void;
  onCommit: () => void;
}) {
  return (
    <div className="overflow-x-auto rounded-xl bg-white px-5 py-5 text-[#222] ring-1 ring-black/[0.06] sm:px-8" style={{ fontFamily: '"Times New Roman", "宋体", SimSun, serif' }}>
      <h3 className="text-center text-body-lg font-bold" style={{ fontFamily: '"黑体", SimHei, "Times New Roman", serif' }}>数据库表结构设计说明</h3>
      <p className="mt-3 text-body-sm leading-6" style={{ textIndent: "2em" }}>
        本数据库共设计 {parsed.tables.length} 张数据表：{parsed.tables.map((t) => (t.comment ? `${t.comment}（${t.name}）` : t.name)).join("、")}。各表字段的名称、数据类型、约束及含义如下所示；主键字段以下划线标出，外键在说明列注明其引用的表。
      </p>
      {parsed.tables.map((table, index) => {
        const missing = parsed.missing_names[table.name];
        return (
          <section key={table.name} className="mt-6">
            <div className="mb-1.5 flex flex-wrap items-center justify-center gap-1 text-body-sm font-bold">
              表 {index + 1}　{missing?.comment ? (
                <Input value={names[table.name]?.comment ?? ""} placeholder="表的中文名" className="h-7 w-28 text-xs font-normal" onChange={(event) => onName(table.name, null, event.target.value)} onBlur={onCommit} />
              ) : table.comment ? `${table.comment}（${table.name}）` : table.name}字段说明
            </div>
            <table className="w-full min-w-[520px] border-collapse text-xs" style={{ borderTop: "1.5px solid #000", borderBottom: "1.5px solid #000" }}>
              <thead>
                <tr style={{ borderBottom: "0.75px solid #000" }}>
                  {["序号", "字段名", "数据类型", "允许空", "主键", "默认值", "说明"].map((h) => <th key={h} className="px-2 py-1.5 text-center font-bold">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {table.columns.map((column, i) => (
                  <tr key={column.name}>
                    <td className="px-2 py-1 text-center">{i + 1}</td>
                    <td className={cn("px-2 py-1 text-center", column.pk && "underline")}>{column.name}</td>
                    <td className="px-2 py-1 text-center">{column.type || "—"}</td>
                    <td className="px-2 py-1 text-center">{column.nullable ? "是" : "否"}</td>
                    <td className="px-2 py-1 text-center">{column.pk ? "是" : "否"}</td>
                    <td className="px-2 py-1 text-center">{column.default === null || column.default === undefined ? "" : String(column.default).replace(/^'|'$/g, "")}</td>
                    <td className="px-2 py-1">
                      {column.comment ? (
                        <>{column.comment}{column.fk ? `；外键，引用 ${column.fk.table}` : ""}{column.auto ? "；自增" : ""}</>
                      ) : (
                        <Input value={names[table.name]?.columns?.[column.name] ?? ""} placeholder="填说明 / 中文名" className="h-7 text-xs" onChange={(event) => onName(table.name, column.name, event.target.value)} onBlur={onCommit} />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
      <p className="mt-4 text-2xs text-[#444]">注：「允许空」为“是”表示该字段可为 NULL；「主键」为“是”的字段即主键（字段名加下划线）；默认值为空表示未设置。</p>
    </div>
  );
}

export function ErDesignerTool() {
  const navigate = useNavigate();
  const fileInput = useRef<HTMLInputElement>(null);
  const [sql, setSql] = useState("");
  const [parsed, setParsed] = useState<Parsed | null>(null);
  // 这一次解析的是哪份脚本：输入框里改了脚本还没重新生成，图和下载都还按解析过的那份
  const [parsedSql, setParsedSql] = useState("");
  // 名字分两份：names 是输入框里的（每敲一个字都变，下载 Word / 打包用它）；applied 是失焦、补名时定下来的，图按它画
  const [names, setNames] = useState<Names>({});
  const [applied, setApplied] = useState<Names>({});
  const [scope, setScope] = useState("");
  const [attrs, setAttrs] = useState<"hide" | "show">("hide");
  const [fontSize, setFontSize] = useState("normal");
  const [spacing, setSpacing] = useState("normal");
  const [underline, setUnderline] = useState<"on" | "off">("on");
  const [dragging, setDragging] = useState(false);
  const [sampled, setSampled] = useState(false);
  const [sampleIndex, setSampleIndex] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const style: Style = { ...FONT_SIZES[fontSize], attr_distance: SPACINGS[spacing], pk_underline: underline === "on" };
  const hideAttrs = scope ? false : attrs === "hide";

  const samples = useQuery({ queryKey: ["er-samples"], queryFn: () => api.get<{ items: Sample[] }>("/tools/er-designer/samples"), staleTime: 60 * 60 * 1000 });

  const parse = useMutation({
    mutationFn: (payload: { sql: string; names: Names }) => api.post<Parsed>("/tools/er-designer/parse", payload),
    onSuccess: (reply, payload) => {
      setError("");
      setParsed(reply);
      setParsedSql(payload.sql);
      setNames(payload.names);
      setApplied(payload.names);
      setScope("");
      scrollToPreview();
    },
    onError: (caught: Error) => setError(caught.message || "脚本没读出来"),
  });

  // 右边的图：解析过的脚本 + 定下来的名字 + 范围 + 样式，任何一项变了就重画（本机排版，不计次）
  const body = { sql: parsedSql, names: applied, scope, style, hide_attrs: hideAttrs };
  const render = useQuery({
    queryKey: ["er-render", body],
    queryFn: () => api.post<{ title: string; image_base64: string }>("/tools/er-designer/render", body),
    enabled: Boolean(parsed && parsedSql),
    staleTime: 10 * 60 * 1000,
    placeholderData: (previous) => previous,
    retry: false,
  });

  // 从「画图」的“精细调整”带过来的建表脚本：直接解析
  useEffect(() => {
    const handoff = takeHandoff("er-designer");
    if (!handoff?.sql) return;
    setSql(handoff.sql);
    parse.mutate({ sql: handoff.sql, names: {} });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 进页面取一次
  }, []);

  const enrich = useMutation({
    // 补名要问系统、计次：只在点按钮时发
    mutationFn: () => api.post<{ names: Names }>("/tools/er-designer/enrich", { sql: parsedSql, names, lang: readLocale() }),
    onSuccess: (reply) => {
      const merged: Names = { ...names };
      for (const [table, entry] of Object.entries(reply.names)) {
        merged[table] = { comment: entry.comment ?? merged[table]?.comment, columns: { ...(merged[table]?.columns ?? {}), ...(entry.columns ?? {}) } };
      }
      setNames(merged);
      setApplied(merged);
      toast.success("中文名已补上", "不准的在「表结构文档」里改。");
    },
    onError: (caught: Error) => toast.error("补名失败", caught.message),
  });

  /** 用示例试一试：几个示例轮着换（不计次） */
  const loadSample = useMutation({
    mutationFn: (id: string) => api.get<{ sql: string }>(`/tools/er-designer/samples/${encodeURIComponent(id)}`),
    onSuccess: (sample) => {
      setSql(sample.sql);
      setSampled(true);
      parse.mutate({ sql: sample.sql, names: {} });
    },
    onError: (caught: Error) => toast.error("示例没取到", caught.message),
  });
  const sampleItems = samples.data?.items ?? [];
  const trySample = () => {
    if (!sampleItems.length) return;
    const item = sampleItems[sampleIndex % sampleItems.length];
    setSampleIndex((value) => value + 1);
    loadSample.mutate(item.id);
  };

  const takeFile = async (file: File) => {
    const text = await readTextFile(file);
    setSql(text);
    setSampled(false);
    parse.mutate({ sql: text, names: {} });
  };

  const setName = (table: string, column: string | null, value: string) => {
    setNames((prev) => {
      const entry = { ...(prev[table] ?? {}), columns: { ...(prev[table]?.columns ?? {}) } };
      if (column === null) entry.comment = value;
      else entry.columns![column] = value;
      return { ...prev, [table]: entry };
    });
  };
  const commitNames = () => {
    if (JSON.stringify(names) !== JSON.stringify(applied)) setApplied(names);
  };

  // 还缺名字的表：服务端解析时缺的，减去已经在输入框里填上的
  const missingCount = parsed
    ? Object.entries(parsed.missing_names).filter(([table, info]) => {
      const entry = names[table];
      if (info.comment && !entry?.comment?.trim()) return true;
      return info.columns.some((column) => !entry?.columns?.[column]?.trim());
    }).length
    : 0;

  const title = render.data?.title || (scope ? scope : "系统全局 E-R 图");
  const download = async (kind: "png" | "zip" | "docx") => {
    setBusy(kind);
    try {
      if (kind === "png") {
        // 当前这一张（全局或某张表）的原图：出口中间件按账号规则盖水印
        const { blob, filename } = await postForFile("/tools/er-designer/export", body);
        saveFile(filename || safeFilename(title, "png"), blob, "image/png");
      } else if (kind === "zip") {
        // 打包和 Word 都按解析过的那份脚本、输入框里最新的名字出（不计次）
        const { blob } = await postForFile("/tools/er-designer/package", { sql: parsedSql, names, hide_attrs: attrs === "hide", style });
        saveFile("er-diagrams.zip", blob, "application/zip");
      } else {
        const { blob } = await postForFile("/tools/er-designer/document", { sql: parsedSql, names });
        saveFile("表结构设计说明.docx", blob, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
      }
    } catch (caught) {
      toast.error("没下载下来", (caught as Error).message);
    } finally {
      setBusy("");
    }
  };
  /** 在画布里改：按当前这张图建一份图文档（进「我的图」），到工作台里接着改 */
  const toCanvas = async () => {
    setBusy("canvas");
    try {
      const doc = await api.post<{ id: string }>("/tools/er-designer/to-canvas", { ...body, names, title });
      navigate(`/diagrams/${encodeURIComponent(doc.id)}`);
    } catch (caught) {
      toast.error("没放进画布", (caught as Error).message);
      setBusy("");
    }
  };

  const image = parsed && render.data ? `data:image/png;base64,${render.data.image_base64}` : undefined;
  const inferred = parsed ? parsed.relationships.filter((item) => item.inferred).length : 0;
  const more: MoreMenuItem[] = [
    { key: "zip", label: "打包下载全部", hint: "全局 + 每张表 + Word", onSelect: () => void download("zip") },
    { key: "docx", label: "表结构 Word", onSelect: () => void download("docx") },
  ];
  const scopes = parsed ? [{ id: "", label: "全局" }, ...parsed.tables.map((table) => ({ id: table.name, label: applied[table.name]?.comment || table.comment || table.name }))] : [];

  return (
    <FigureWorkbench
      ask={(
        <WorkbenchAsk
          htmlFor="er-sql"
          hint="粘建表 SQL，或把 .sql 文件拖进来。"
          tip="MySQL / PostgreSQL / SQLite 的 CREATE TABLE 都认，Navicat、DataGrip 导出的 DDL 直接用。列上的 COMMENT 会当作图上和文档里的中文名；没写的可以让系统补。"
          onSample={sampleItems.length ? trySample : undefined}
          sampleLoading={loadSample.isPending}
          sampleDisabled={parse.isPending}
          sampled={sampled}
          tools={(
            <>
              <input
                ref={fileInput}
                type="file"
                accept=".sql,.txt,.ddl"
                className="hidden"
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  if (file) await takeFile(file);
                  event.target.value = "";
                }}
              />
              <TextButton onClick={() => fileInput.current?.click()}><Upload aria-hidden />上传 .sql</TextButton>
            </>
          )}
          meta={sql ? <span>{sql.split(/\bcreate\s+table\b/i).length - 1} 张表</span> : undefined}
          footer={<LongWait active={parse.isPending} art="chart" title="正在读表、排图" detail="读表和外键，排图、出文档。" />}
        >
          <div
            className={cn("rounded-xl ring-1 ring-inset transition-colors", dragging ? "bg-muted/60 ring-foreground/40" : "ring-transparent")}
            onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              const file = event.dataTransfer.files?.[0];
              if (file) void takeFile(file);
            }}
          >
            <Textarea
              id="er-sql"
              rows={8}
              value={sql}
              className="font-mono text-body-sm leading-6"
              placeholder={"CREATE TABLE users (\n  id INT PRIMARY KEY COMMENT '用户编号',\n  …"}
              onChange={(event) => {
                setSql(event.target.value);
                setSampled(false);
              }}
            />
          </div>
        </WorkbenchAsk>
      )}
      style={(
        <WorkbenchStyle tip="换哪一项右边的图都会马上重画，不计次。">
          <StyleRow label="属性" note={scope ? "单表图总是画出属性。" : undefined}>
            <OptionChips label="属性" disabled={Boolean(scope)} value={attrs} onChange={(id) => setAttrs(id as "hide" | "show")}
              options={[{ id: "hide", label: "只画实体与联系" }, { id: "show", label: "画出属性" }]} />
          </StyleRow>
          <StyleRow label="字号">
            <OptionChips label="字号" value={fontSize} onChange={setFontSize} options={[{ id: "small", label: "小" }, { id: "normal", label: "标准" }, { id: "large", label: "大" }]} />
          </StyleRow>
          <StyleRow label="间距" tip="属性椭圆离实体框多远。">
            <OptionChips label="间距" value={spacing} onChange={setSpacing} options={[{ id: "tight", label: "紧凑" }, { id: "normal", label: "标准" }, { id: "loose", label: "宽松" }]} />
          </StyleRow>
          <StyleRow label="主键">
            <OptionChips label="主键" value={underline} onChange={(id) => setUnderline(id as "on" | "off")} options={[{ id: "on", label: "加下划线" }, { id: "off", label: "不加" }]} />
          </StyleRow>
        </WorkbenchStyle>
      )}
      action={(
        <WorkbenchAction
          onClick={() => {
            setSampled(false);
            parse.mutate({ sql, names: {} });
          }}
          loading={parse.isPending}
          disabled={!sql.trim()}
          tip="读脚本、排版出图都不计次；只有「自动补中文名」要问系统，计一次。"
          error={error ? <WorkbenchError>{error}</WorkbenchError> : undefined}
          startKind="E-R 图"
        />
      )}
      preview={(
        <PreviewStage
          src={image}
          sample={ER_SAMPLE}
          alt={image ? title : "E-R 图示例"}
          loading={parse.isPending || (Boolean(parsed) && render.isLoading)}
          updating={render.isFetching && Boolean(image)}
          badge={parsed ? (
            <span className="flex items-center gap-2 text-caption text-muted-foreground">
              <span className="tabular-nums">{parsed.tables.length} 张表 · {parsed.relationships.length} 个联系</span>
              {enrich.isSuccess && <GeneratedLabel />}
            </span>
          ) : undefined}
          tabs={scopes.length > 2 ? (
            <div className="flex gap-1.5 overflow-x-auto pb-0.5" role="tablist" aria-label="看哪一张">
              {scopes.map((item) => (
                <button key={item.id || "_all"} type="button" role="tab" aria-selected={item.id === scope} onClick={() => setScope(item.id)}
                  className={chipClass({ active: item.id === scope, className: "min-h-7 shrink-0 text-caption" })}>
                  {item.label}
                </button>
              ))}
            </div>
          ) : undefined}
          caption={!parsed
            ? "示例；粘上你的建表脚本点「生成」，这里换成你的 E-R 图。"
            : render.isError
              ? "图暂时出不来，可以先「在画布里改」或下载 Word。"
              : inferred
                ? <span className="inline-flex items-center gap-1">含 {inferred} 个推断的联系<InfoTip text={parsed.warnings.join("；") || "脚本里没写外键，系统按字段命名推断了引用关系；孤立的表接到了中心实体上。请在图上核对，不对就在画布里改。"} /></span>
                : parsed.warnings.length ? parsed.warnings.join("；") : undefined}
          actions={parsed ? (
            <>
              <Button size="sm" variant="outline" className="press" loading={busy === "png"} disabled={busy !== "" || !image} onClick={() => void download("png")}>
                <Download />
                下载 PNG
              </Button>
              <MoreMenu items={more} label="更多下载" align="start" className="h-8 w-auto gap-1 rounded-xl px-3 text-body-sm data-[popup-open]:bg-accent">
                更多下载
                <ChevronDown className="size-3.5" />
              </MoreMenu>
              <Button size="sm" variant="outline" className="press" loading={busy === "canvas"} disabled={busy !== ""} onClick={() => void toCanvas()}>
                <PenTool />
                在画布里改
              </Button>
            </>
          ) : undefined}
        >
          {parsed && (
            <Disclosure label="表结构文档" openLabel="表结构文档">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant={missingCount ? "default" : "outline"} className="press" loading={enrich.isPending} disabled={!missingCount} onClick={() => enrich.mutate()}>
                    {missingCount ? `自动补中文名（${missingCount} 张表）` : "中文名已齐"}
                    {missingCount > 0 && <PayTag product="er-designer" />}
                  </Button>
                  <InfoTip text="附录三线表的写法：中文宋体、西文 Times New Roman、小五号居中，表题在表上方。说明来自脚本里的 COMMENT，没有的直接在下面填（也会用到图上）。下载的 Word 和这里一致。" />
                </div>
                <StructureDoc parsed={parsed} names={names} onName={setName} onCommit={commitNames} />
              </div>
            </Disclosure>
          )}
        </PreviewStage>
      )}
    />
  );
}
