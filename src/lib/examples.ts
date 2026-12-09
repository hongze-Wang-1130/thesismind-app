import { useState } from "react";

/** 输入框里的“例如……”（2026-10-20，用户：“我觉得你太侧重计算机类的内容了……你要做到各种专业平等”）。
 *
 *  以前占位字各页各写一个：初稿向导是“基于 SpringBoot 的社区养老服务管理系统设计与实现”、答辩稿是“校园二手书交易平台的设计与实现 /
 *  软件工程”、出题和大纲是“会计学 / 某公司财务风险”——别的专业打开看到的全是计算机或会计。现在全站从这一份里挑：按学科门类
 *  （哲学、经济学、法学、教育学、文学、历史学、理学、工学、农学、医学、管理学、艺术学）加高职专科各备一条，计算机只是其中之一；
 *  每次打开页面随机挑一条（同一页里题目、专业、方向用的是同一条，前后对得上）。题目照真实论文的写法，不用模板句式。
 *  要加例子就往这里加，别在页面里另写。 */
export type FieldExample = {
  /** 学科门类（或“高职专科”） */
  field: string;
  major: string;
  title: string;
  /** 出题时“研究兴趣 / 方向”那一栏怎么写 */
  direction: string;
  /** 列大纲 / 写全文时“具体要求”那一栏怎么写 */
  requirement: string;
};

export const FIELD_EXAMPLES: readonly FieldExample[] = [
  { field: "经济学", major: "金融学", title: "数字普惠金融对县域小微企业融资约束的影响研究",
    direction: "想研究数字金融怎么影响小企业贷款，最好能用公开的统计数据", requirement: "要有实证章节，用省级面板数据" },
  { field: "法学", major: "法学", title: "直播带货中虚假宣传的法律规制研究",
    direction: "想写直播电商里的消费者权益保护", requirement: "以《电子商务法》和《广告法》的相关条款为主线，配两三个真实判例" },
  { field: "教育学", major: "学前教育", title: "幼儿园户外自主游戏中教师介入策略研究",
    direction: "想做幼儿园户外游戏里老师怎么介入和指导", requirement: "要有观察记录和教师访谈" },
  { field: "文学", major: "汉语言文学", title: "汪曾祺小说中的日常书写研究",
    direction: "对汪曾祺的小说感兴趣，想从语言或题材切入", requirement: "以文本细读为主，不做问卷" },
  { field: "历史学", major: "历史学", title: "近代上海租界公共卫生管理研究（1898—1937）",
    direction: "想写近代城市的公共卫生，能找到档案和报刊资料的", requirement: "以档案和《申报》等报刊史料为主" },
  { field: "理学", major: "化学", title: "改性生物炭对水中四环素的吸附性能研究",
    direction: "想做和环境污染物吸附有关的实验", requirement: "要写清实验设计、表征方法和吸附动力学分析" },
  { field: "工学", major: "土木工程", title: "某框架—剪力墙结构办公楼抗震性能分析",
    direction: "想做高层结构的抗震分析，最好能用有限元软件算", requirement: "要有建模、荷载取值和计算结果分析" },
  { field: "工学", major: "计算机科学与技术", title: "基于卷积神经网络的农作物叶片病害识别研究",
    direction: "想做图像识别在农业上的应用", requirement: "要有数据集说明、几种方法的对比和实验结果" },
  { field: "农学", major: "农学", title: "不同施氮水平对冬小麦产量及品质的影响",
    direction: "想做施肥和作物产量方面的田间试验", requirement: "要有试验设计、测定指标和方差分析" },
  { field: "医学", major: "护理学", title: "延续性护理对 2 型糖尿病患者自我管理能力的影响",
    direction: "想做慢性病患者出院后的护理干预", requirement: "要有干预方案和前后对照的量表数据" },
  { field: "管理学", major: "会计学", title: "制造业上市公司财务风险预警研究",
    direction: "想做企业财务风险，最好能用上市公司公开的年报数据", requirement: "要有实证章节，研究对象是一组制造业上市公司" },
  { field: "艺术学", major: "视觉传达设计", title: "非遗竹编元素在文创产品设计中的应用研究",
    direction: "想把家乡的非遗手艺用到文创设计里", requirement: "要有设计调研、设计过程和成品展示" },
  { field: "文学", major: "新闻传播学", title: "短视频平台中乡村形象的建构研究",
    direction: "想研究抖音、快手上的乡村内容", requirement: "以内容分析为主，抽一批视频编码" },
  { field: "教育学", major: "应用心理学", title: "大学生手机依赖与睡眠质量的关系研究",
    direction: "想做和大学生手机使用有关的心理研究", requirement: "用量表做问卷调查，有相关与回归分析" },
  { field: "哲学", major: "哲学", title: "王阳明“知行合一”思想的当代教育意义",
    direction: "对宋明理学感兴趣，想联系现在的教育", requirement: "以原典解读为主" },
  { field: "高职专科", major: "机电一体化技术", title: "基于 PLC 的物料自动分拣装置控制系统设计",
    direction: "想做 PLC 控制方面的毕业设计", requirement: "要有 I/O 分配表、梯形图和调试过程" },
];

export function pickExample(): FieldExample {
  return FIELD_EXAMPLES[Math.floor(Math.random() * FIELD_EXAMPLES.length)];
}

/** 这一页用哪一条例子：打开时随机挑一条，之后不变（打字时占位字不跳） */
export function useFieldExample(): FieldExample {
  const [example] = useState(pickExample);
  return example;
}
