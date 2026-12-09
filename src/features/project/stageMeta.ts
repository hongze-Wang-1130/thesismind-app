/** 论文里每一样（环节）叫什么、一句话是什么——门户只认这一份（2026-10-20 门户整理）。
 *
 *  以前散在 9 处：论文页、论文生成、一键全出结果页、计划弹窗、我的论文卡片、修改区、修改流程、修改记录筛选、学校表单，
 *  同一个 revision 有“修改 / 修改稿 / 全文 / 定稿 / 改论文”五种叫法，开题的说明有的写“综述与安排”、有的写“研究现状”。
 *  规矩：
 *  - 名字（STAGE_NAMES）和服务端 backend/projects.py 的 STAGES 一致；页面上有服务端给的 stage.name 时优先用它（stageName）。
 *  - 窄处（分段控件、“改出全文第 2 版”这种接版本号的说法）用短名（STAGE_SHORT）：初稿和修改是同一份全文，都叫“全文”。
 *  - 一句话（STAGE_HINTS）只说做出来是什么，不写要多久（10-15）；论文生成那一格下面的小字用更短的 STAGE_TAGS。
 *  - 版本里“学生最后交的那一版”统一叫“终版”；“定稿”不再拿来指版本，也不拿来指客户自己传的全文（那叫“全文”）。 */

export const STAGE_NAMES: Record<string, string> = {
  task_book: "任务书",
  proposal: "开题报告",
  lit_review: "文献综述",
  questionnaire: "问卷与数据",
  draft: "初稿",
  revision: "修改",
  defense_speech: "答辩稿",
  ppt: "答辩 PPT",
};

/** 短名：分段控件、“改出 xx 第 N 版” */
export const STAGE_SHORT: Record<string, string> = {
  task_book: "任务书",
  proposal: "开题",
  lit_review: "综述",
  questionnaire: "问卷",
  draft: "全文",
  revision: "全文",
  defense_speech: "答辩稿",
  ppt: "答辩 PPT",
};

/** 一句话：做出来是什么（一键全出结果页、计划弹窗） */
export const STAGE_HINTS: Record<string, string> = {
  task_book: "题目、研究内容和要求",
  proposal: "背景、研究现状、研究内容与进度安排",
  lit_review: "按主题归纳已有研究、写出研究述评；学校要求才需要",
  questionnaire: "出问卷；你在问卷星发放、回收，上传数据确认后接着写初稿",
  draft: "查文献、写全文、按学校格式排版",
  revision: "按老师的意见改出新的一版",
  defense_speech: "陈述稿和可能被问到的问题",
  ppt: "按正文和大纲做演示文稿",
};

/** 论文生成第 2 步那一格下面的小字（几个字） */
export const STAGE_TAGS: Record<string, string> = {
  task_book: "题目与要求",
  proposal: "现状与安排",
  lit_review: "单独交的综述",
  questionnaire: "出问卷、接数据",
  draft: "",
  defense_speech: "陈述与问答",
  ppt: "演示文稿",
};

/** 这一样叫什么：服务端给了名字用服务端的，没有按 STAGE_NAMES，再没有就是原样 */
export function stageName(kind: string, serverName?: string | null): string {
  return (serverName || "").trim() || STAGE_NAMES[kind] || kind;
}
