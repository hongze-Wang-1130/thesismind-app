/** 后端给什么，这里就写什么——形状以 backend/product_catalog.py 和 projects.py 为准。 */

export type ProductStatus = "live" | "beta" | "planned";

/** 高级版（和助手对话）这篇论文的权益（backend/commerce/advanced_access.access）。 */
export type AdvancedAccess = {
  open: boolean;
  unlocked: boolean;
  /** 一键全出的论文自带（后台开关） */
  included: boolean;
  /** 还没定价 / 0 元：暂时免费开放 */
  free: boolean;
  /** 没开通时的开通价 */
  price_yuan: string;
  balance_yuan?: string;
  enough_balance?: boolean;
  /** 会员这一期还能免费开几篇（> 0：开通卡主按钮是“用会员额度免费开通”） */
  member_unlocks_left?: number;
  /** 会员卡每期含几篇（0 = 不是带高级版次数的会员） */
  member_unlocks_per_period?: number;
};
/** per_use：按次收费、没有每日免费次数（答辩稿、答辩 PPT 的工具页），按 price_item 那一项报价，关着就免费 */
export type Billing = "per_kilo" | "flat" | "free_quota" | "per_use" | "manual" | "none";

/** 下拉里的一组（backend/product_catalog.py CATEGORIES 的 menu_groups）。lead=true 的组不写组名，整行突出摆在最上面 */
export type MenuGroup = { id: string; name: string; lead?: boolean };
/** 下拉最底下一行的站内入口（不是功能，比如绘图工具的「我的图」「模板」）；product 那项关着时不摆 */
export type MenuLink = { name: string; to: string; product?: string };

/** in_menu=false 的分类（「帮助与客服」）不进顶栏和「全部功能」——客服是"找人"，入口在右下角悬浮按钮、头像菜单、页脚。
 *  menu_groups / menu_links 是 2026-10-10 加的（下拉分组），老接口没有就当空列表。 */
export type Category = {
  id: string;
  name: string;
  summary: string;
  in_menu: boolean;
  /** 只在前端拼出来的工具总页分组上有（features/tools/toolGroups.ts）：写 / 查 / 算 / 画 / 改那一个字。
   *  服务端目录不下发这个字段，一级目录照旧（2026-12-04 方案 2） */
  verb?: string;
  menu_groups?: MenuGroup[];
  menu_links?: MenuLink[];
};

export type Product = {
  id: string;
  name: string;
  category: string;
  featured: boolean;
  status: ProductStatus;
  route: string;
  /** 除 route 外也算这个功能的页面，顶栏按它们判断当前在哪个分类 */
  routes?: string[];
  /** 从菜单点进来落在哪（顶栏、全部功能、页脚）；没有就是 route。一键生成是 /projects/new（第九十八批 H 起单独一页，以前是 /projects?new=1）：进来就新建，
   *  列表在右上角「我的论文」（用户 2026-10-10）。链接一律用 productEntry() 取 */
  entry?: string;
  billing: Billing;
  /** 没开放（status=planned）的功能服务端只给名字和地址：summary 是空串，billing 是 none */
  summary: string;
  /** 下拉里归哪一组（所在分类 menu_groups 里的 id）；空串或没有 = 不分组 */
  menu_group?: string;
  /** 菜单里功能名下面那一行短说明（≤14 字）；summary 太长，只给工具页、首页用。没开放的是空串 */
  blurb?: string;
  /** 每日免费次数；不按免费额度计费的功能是 null */
  daily_free_quota: number | null;
  /** 按次收费（per_use）的功能按哪一项收费项报价（和论文里那一步同一项，如 stage.ppt）；别的功能没有 */
  price_item?: string;
};

/** 菜单里这一项的链接：顶栏、全部功能（下拉和手机整页）、页脚、首页功能条都用它，入口才处处一致 */
export function productEntry(product: Product): string {
  return product.entry || product.route;
}

export type Catalog = { categories: Category[]; products: Product[] };

/** 顶栏下方的公告。前台只拿当前生效的这几个字段。 */
export type Announcement = { id: string; text: string; link_label: string; link_url: string };

export type StageStatus = "not_started" | "in_progress" | "done" | "error" | "skipped";

/** 论文任务（初稿那一单）给 C 端的五态，和 backend/jobs.py 的 _client_projection 一一对应：
 *  generating 生成中 / finalizing 正文写完、正在排版交付 / recovering 自动恢复中 / needs_action 停下了、要客户处理 / done 已完成。
 *  recovering 时任务的原始状态可能还是 error（失败 → 自动续跑之间那一下），界面按这里的五态摆，不当失败。 */
export type ClientState = "generating" | "finalizing" | "recovering" | "needs_action" | "done";

/** GET /theses/{id}：一单论文任务（backend/jobs.py _to_dict，接口去掉了服务器路径）。只列前台用到的字段。 */
export type ThesisJob = {
  id: string;
  status: string;
  progress: number;
  client_state: ClientState;
  client_message: string;
  /** 失败了、检查点还在：能从断点续跑（POST /theses/{id}/retry；扣不扣费由服务端结算） */
  resume_available: boolean;
  /** 能续跑时：继续生成要不要再付费、付多少（上一次的费用已经自动退回才要再付；要付的点了先弹确认框） */
  resume_charge?: ResumeCharge | null;
};

/** GET /theses/{id} 的 resume_charge（backend/main.py _resume_charge_view）：price_yuan 是元（字符串） */
export type ResumeCharge = { needs_charge: boolean; price_yuan: string; credits?: number };

export type Deliverable = {
  id: string;
  kind: string;
  ordinal: number;
  status: StageStatus;
  title: string;
  job_id: string;
  workflow_id: string;
  has_file: boolean;
  progress: number;
  message: string;
  /** 挂了任务的（初稿）才有：任务给 C 端的五态（见 ClientState）；不挂任务的是空串 */
  client_state?: ClientState | "";
  payload: Record<string, unknown>;
  created_at: string | null;
  finished_at: string | null;
  /** 短文档（任务书 / 开题 / 答辩稿 / PPT）的两个指针 */
  current_version_id?: string;
  final_version_id?: string;
};

/** 一份文档的一版。短文档每版一行；初稿线（初稿 + 各版修改稿）每版是一条交付记录。 */
export type DocVersion = {
  id: string;
  kind: string;
  version: number;
  /** generated 系统生成 / user_upload 学生上传 / revised 按意见修改 */
  source: string;
  source_label: string;
  actor: string;
  title: string;
  summary: string;
  filename: string;
  chars: number;
  has_file: boolean;
  /** 文件格式（docx / pptx / pdf）：按意见修改只能在 Word / PPT 原文件上改（P0-3） */
  file_ext?: string;
  created_at: string | null;
  current: boolean;
  final: boolean;
  migrated: boolean;
  based_on_id: string;
  /** 相对 /projects/{id}/ 的下载路径 */
  download: string;
  /** 短文档按意见改出来的一版：带那一轮改稿报告（全文 GET /stages/{kind}/versions/{id}/report） */
  has_report?: boolean;
  report_summary?: {
    items: number; done: number; partial: number; unchanged: number; failed: number; skipped: number;
    warnings: number; detailed: boolean;
  } | null;
};

export type StageVersions = {
  /** document 短文档 / thesis 初稿线 */
  line: "document" | "thesis" | "none";
  count: number;
  /** 新的在前 */
  items: DocVersion[];
  current: DocVersion | null;
  final: DocVersion | null;
  /** 初稿线：最近完成的那一版；pointer_set = 当前版被设成了别的版（撤回过） */
  latest_id?: string;
  pointer_set?: boolean;
};

export type UpstreamChange = {
  kind: string;
  name: string;
  version: number | null;
  final: boolean;
  version_id: string;
  deliverable_id: string;
  from_version: number | null;
  at: string | null;
  text: string;
};

/** 这一环已做出来的那一版读的上游，后来换了版。 */
export type UpstreamUpdate = {
  stale: boolean;
  changes: UpstreamChange[];
  version?: number;
  version_id?: string;
  deliverable_id?: string;
  /** revise 初稿线开一轮修改 / regenerate 重新生成一版 / wait 初稿还没生成完 */
  action: "revise" | "regenerate" | "wait";
  action_label: string;
  /** 整句说明（哪一环换成了哪一版、什么时间 + 这一环怎么办） */
  message: string;
  /** 只有"这一环怎么办"那半句，界面上变化另列 */
  note?: string;
  pending_round_id?: string;
};

export type Stage = {
  kind: string;
  name: string;
  summary: string;
  repeatable: boolean;
  available: boolean;
  blocked_by: string[];
  deliverables: Deliverable[];
  status: StageStatus;
  /** 单元详情里才有：各版与当前版 / 定稿 */
  versions?: StageVersions | null;
  /** 单元详情里才有："上游已更新"提示，没有就是 null */
  upstream_update?: UpstreamUpdate | null;
  /** 后台给这一环开了按次收费时：这位客户生成一次的价（预存代理的客户已乘倍率）；不收钱是 null */
  price?: { price_yuan: string; charge: boolean; item: string } | null;
  /** 计划里这一环是 have 已有 / need 需要 / skip 不需要（2026-10-16，老后端没有） */
  plan?: PlanState;
  /** 能不能用客户自己的文件顶上（任务书、开题、文献综述、初稿、修改） */
  uploadable?: boolean;
  /** 客户说“已有”、还没传 */
  awaiting_upload?: boolean;
  /** 挡着时的一句话：“请先完成：初稿”或“请先上传：初稿”或“请先定下题目……” */
  blocked_hint?: string;
  /** 挡着的是什么：title 先定题目 / upload 先上传 / complete 先完成前一步（2026-10-29） */
  blocked_action?: "title" | "upload" | "complete" | "";
  /** 题目改过、这一环现在用的那一份是按旧题目写的（只提示，不作废）；没有就是 null */
  title_change?: { was: string } | null;
  /** 专业 / 学校 / 格式模板改过、这一环现在用的那一份是按旧值做的（只提示，不作废；2026-10-29 体检 A8）。
   *  was / now 是给人看的写法（「会计学」、《某校本科论文模板》、通用格式） */
  settings_change?: SettingsChange[] | null;
};

export type SettingsChange = { field: "major" | "school" | "format_preset_id"; label: string; was: string; now: string };

export type PlanState = "have" | "need" | "skip";

/** 论文详情里的 plan：客户定过没有、每一环的状态 */
export type ProjectPlan = { chosen: boolean; stages: Record<string, PlanState>; source: string };

/** GET /projects/{id}/plan：弹窗用 */
export type PlanProblem = { kind: string; code: string; message: string };
export type PlanView = {
  chosen: boolean;
  stages: {
    kind: string; name: string; summary: string; state: PlanState; default: PlanState; uploadable: boolean;
    uploaded: boolean; status: StageStatus; note: string;
  }[];
  states: Record<string, PlanState>;
  labels: Record<PlanState, string>;
  lit_review: { required: boolean; reason: string; source: string };
  problems: PlanProblem[];
};

/** 单元时间线上的一条事件。at 是北京时间（+08:00）。 */
export type TimelineEvent = {
  id: number;
  stage: string;
  stage_name: string;
  /** generate / upload / feedback / revise / finalize / unfinalize / withdraw / template / plan / title / settings /
   *  order（初稿那一单下单）/ progress（那一单的生成过程） */
  type: string;
  type_label: string;
  version: number | null;
  summary: string;
  at: string | null;
  actor: "student" | "system" | string;
  actor_label: string;
  deliverable_id: string;
  version_id: string;
  has_file: boolean;
  detail: Record<string, unknown>;
};

export type MemoryItem = {
  slot: string;
  label: string;
  confirmed_by: string;
  source: string;
  revision: number;
  value: unknown;
  updated_at: string | null;
};

export type FinalVersion = { deliverable_id: string; title: string; kind: string };

/** 一键全出那条链停在哪一步、为什么（第九十八批 H，backend/quick_chain.py）。
 *  code：step_failed 这一步没生成成功 / price_changed 价格调整了 / insufficient_balance 余额不够 / references_exhausted 文献不够 /
 *  draft_failed 初稿那一单停下了 / draft_setup、draft_submit_failed 初稿的设置有问题 / stage_busy 排队的人多 / requires 前面的没做完 */
export type QuickBlock = {
  kind: string;
  code: string;
  message: string;
  price_yuan?: string;
  need_yuan?: string;
  at?: string;
  action?: string;
  topup?: { via: string; href: string; label: string } | null;
  /** code = upload_needed：等客户上传的那几步；can_skip = 能不能点“没有，直接做” */
  upload_kinds?: string[];
  can_skip?: boolean;
};

/** 论文详情里的 quick：一键全出的链。running 在跑 / blocked 停下等你处理 / paused 切到专业版了 / done 做完了 / stopped 论文删了 */
export type QuickChainView = {
  status: "running" | "blocked" | "paused" | "done" | "stopped";
  kinds: string[];
  current: string;
  block: QuickBlock | null;
  /** 确认过的每一步的价（null = 确认时这一步不收钱） */
  confirmed: Record<string, string | null>;
  total_yuan: string;
  /** 每一步额外的进度说明（初稿下单前：正在检索、核验参考文献…） */
  notes: Record<string, string>;
  word_count_range: string;
  template: { id: string; name: string; school: string } | null;
  forms: Record<string, { id: string; name: string } | null>;
  from_pro: boolean;
  estimate: string;
  started_at: string;
  finished_at: string;
  /** 付费前免费看过的大纲（「论文生成」第 2 步）：confirmed = 初稿照那份写；对不上没用上时 note 说为什么；没带大纲建的是 null */
  outline?: { confirmed: boolean; note: string } | null;
  /** 建链时这一套六格各是需要 / 已有 / 不需要（老链没有） */
  stages?: Record<string, PlanState> | null;
};

/** 论文详情里“问卷与数据”这一步的摘要（第九十九批，backend/questionnaire_project.summary）。
 *  status：off 不做问卷 / design 还没出问卷 / collect 问卷出好了、等你发放回收 / review 数据传上来了、待核对分析确认 /
 *  ready 数据已确认用于论文 / plan 先不等数据（问卷章写成调查方案） */
export type QuestionnaireSummary = {
  enabled: boolean;
  decided: boolean;
  status: "off" | "design" | "collect" | "review" | "ready" | "plan";
  next_step: string;
  design_status: "none" | "generating" | "ready" | "error";
  n_raw?: number | null;
  n_valid?: number | null;
  confirmed_at?: string | null;
  /** 初稿已经写好、问卷数据是后来才确认的（或换过数据）：给“按新数据修改”（backend/questionnaire_revision.thesis_update） */
  thesis_update?: QuestionnaireThesisUpdate | null;
};

/** 问卷数据比初稿线当前这一版新：kind=plan 当时没有数据、写的是调查方案；changed 换过数据。
 *  pending_round_id：已经按它列好、等确认的那一轮；running：上一轮修改还在进行 */
export type QuestionnaireThesisUpdate = {
  stale: boolean;
  action: "revise";
  action_label: string;
  kind: "plan" | "changed";
  version: number;
  n_valid?: number | null;
  pending_round_id: string;
  running: boolean;
  note: string;
  message: string;
};

/** PATCH /projects/{id} 改了题目时多带的一段：旧题目、新题目、初稿向导同步没有、向导里按旧题目的大纲 / 文献作废没有、
 *  哪几环现在用的那一份是按旧题目写的 */
export type TitleUpdate = {
  before: string;
  after: string;
  wizard_synced: boolean;
  outline_reset: boolean;
  references_reset: boolean;
  stale_stages: string[];
};

export type Project = {
  /** pro 专业版（分步做）/ quick 一键全出；老后端没有这个字段，按 pro */
  mode?: "pro" | "quick";
  quick?: QuickChainView | null;
  /** 这篇论文有没有整屏的对话页（/projects/<编号>/chat）：后台开关开着、且不是代理名下的客户才有；老后端没有这个字段，按没有 */
  chat_route?: boolean;
  /** 整屏对话页右边有没有成品区（双入口第 3 期的回退开关）；老后端没有，按没有 */
  chat_workbench?: boolean;
  /** 高级版（和助手对话）这篇能不能用：每篇开通；没定价 = 暂时免费开放。老后端没有，按能用 */
  advanced?: AdvancedAccess;
  /** 这篇是哪一版（backend/projects.edition_of）：不看生成方式——高级版论文点了「一键补全剩下的」（mode 变成 quick）仍是 advanced。
   *  老后端没有，按 mode 与 advanced.open 推 */
  edition?: "advanced" | "basic";
  /** 单元详情才有；列表里是 null */
  questionnaire?: QuestionnaireSummary | null;
  /** 一条交付记录都没有、也没定过计划时为 false：进页面先问“已经有什么、还需要什么” */
  onboarded?: boolean;
  /** 要做哪几环（已有 / 需要 / 不需要）；老后端没有 */
  plan?: ProjectPlan;
  /** 客户选的起点环节；之前的环节在 skipped_stages 里，界面不显示 */
  entry_stage?: string;
  skipped_stages?: string[];
  final_version?: FinalVersion | null;
  id: string;
  title: string;
  /** 还没题目（专业版可以先空着建）：页面顶上“先定题目”，要按题目写的几环挡着（2026-10-29） */
  title_missing?: boolean;
  /** 只在 PATCH 改了题目的回包里：这次改题目影响到哪些 */
  title_update?: TitleUpdate;
  school: string;
  major: string;
  status: string;
  format_preset_id: string;
  /** 任务书 / 开题报告各自选的学校表单（模板号，空 = 通用排版） */
  stage_templates?: Record<string, string>;
  created_at: string | null;
  updated_at: string | null;
  stages: Stage[];
  memory?: { items: MemoryItem[] };
};
