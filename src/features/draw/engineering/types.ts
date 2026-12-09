/** 工程与仿真图（backend/engineering_figure_routes.py）前后端共用的形状。 */

/** 老的十二种各有手写表单；插件图型（按字段声明通用搭表单）的种类是服务端登记的任意小写英文，所以种类就是字符串 */
export type Kind = string;
export type Spec = Record<string, unknown>;
/** 示例：老图型给 id + label，插件图型给 name */
export type Example = { id?: string; label?: string; name?: string; spec: Spec };
/** 插件图型的字段声明（backend/eng_plugins.py 的模块说明）：前端照着搭表单，规格按 key 组织 */
export type FieldType = "number" | "text" | "select" | "bool" | "rows" | "group";
export type FieldDecl = {
  key: string;
  label: string;
  type: FieldType;
  unit?: string;
  default?: unknown;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  help?: string;
  required?: boolean;
  show_if?: { key: string; in: unknown[] };
  options?: { id: string; name: string }[];
  columns?: FieldDecl[];
  min_rows?: number;
  max_rows?: number;
  fields?: FieldDecl[];
};
export type KindItem = {
  id: Kind;
  name: string;
  short: string;
  summary: string;
  examples: Example[];
  /** 示例图的内容指纹：取示例图时带 ?v= */
  preview_v?: string;
  /** 专业组（catalog.groups 里的 id）和组内的小类 */
  group?: string;
  category?: string;
  /** 从「一键画图」带过来、没读出参数时说“要填哪些” */
  needs?: string;
  /** 插件图型：按 fields 通用搭表单 */
  generic?: boolean;
  fields?: FieldDecl[];
  formats?: string[];
};
export type SteelRow = { name: string; h: number; b: number; A: number; Ix: number; Wx: number; mass: number };
export type MaterialRow = { id: string; name: string; E: number; nu: number; rho: number; gamma: number };
export type Option = { id: string; name: string };
export type Catalog = {
  items: KindItem[];
  /** 专业组（按这个顺序摆）：只列有图型的 */
  groups?: Option[];
  sections: { i_beam: SteelRow[]; channel: SteelRow[]; materials: MaterialRow[]; sources: Record<string, string> };
  supports: Option[];
  directions: Option[];
  beam_types: Option[];
  plane_edges: Option[];
  plane_holes: Option[];
  thermal_bcs: Option[];
  meshes: Option[];
  colormaps: Option[];
  plc_brands?: Option[];
  plc_inputs?: Option[];
  plc_outputs?: Option[];
  mcu_chips?: Option[];
  mcu_roles?: Option[];
  mcu_parts?: { part: string; role: string }[];
  control_controllers?: Option[];
  control_tunings?: Option[];
  control_analyses?: Option[];
  control_loops?: Option[];
  control_bands?: Option[];
  sfc_numberings?: Option[];
  fluid_media?: Option[];
  fluid_actuators?: Option[];
  fluid_valves?: Option[];
  fluid_speeds?: Option[];
  drive_stages?: Option[];
  circuit_starts?: Option[];
  limits: Record<string, number>;
  formats: string[];
};
export type FigureOut = { id: string; title: string; image_base64: string; width: number; height: number; formats: string[] };
export type SummaryRow = { label: string; value: string; detail?: string };
export type ResultTable = { title: string; columns: string[]; rows: string[][] };
export type ComputeReply = {
  ok: boolean;
  kind: Kind;
  name: string;
  title: string;
  spec: Spec;
  figures: FigureOut[];
  summary: SummaryRow[];
  tables: ResultTable[];
  note: string;
  warnings: string[];
  ticket: string;
};

/** 表单里的一行（支座、荷载、结点……）：值一律按字符串存，交给服务端校正 */
export type RowValue = Record<string, string | boolean>;

export const str = (value: unknown): string => (value === null || value === undefined ? "" : String(value));
export const rows = (value: unknown): RowValue[] =>
  Array.isArray(value) ? (value as Record<string, unknown>[]).map((item) => Object.fromEntries(Object.entries(item ?? {}).map(([k, v]) => [k, typeof v === "boolean" ? v : str(v)]))) : [];
/** "6, 6, 6" / "6 6 6" / "6、6" → ["6","6","6"] */
export const splitList = (text: unknown): string[] =>
  str(text)
    .split(/[\s,，、;；]+/)
    .map((item) => item.trim())
    .filter(Boolean);
