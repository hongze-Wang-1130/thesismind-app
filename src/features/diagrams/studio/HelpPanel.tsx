/** 绘图工作台左栏：帮助面板。 */

export function HelpPanel() {
  return (
    <div className="space-y-3 text-xs text-muted-foreground">
      <div>
        <div className="font-medium text-foreground">画布怎么用</div>
        <p>左侧形状库拖到画布；把鼠标放到形状上出现蓝色箭头，点箭头快速连线；双击空白处新建形状；Ctrl+Z 撤销。</p>
      </div>
      <div>
        <div className="font-medium text-foreground">放进文档</div>
        <p>导出 PNG（2 倍分辨率）或 SVG 插入 Word；图题写在图下方，如「图 3-1 系统总体架构图」。生成全文时系统也会自动调用这里的出图能力。</p>
      </div>
      <div>
        <div className="font-medium text-foreground">模板与共享</div>
        <p>「存为模板」只给自己用；勾了同意共享的，管理员审核后其他用户也能在模板库看到，作者显示昵称。</p>
      </div>
      <div>
        <div className="font-medium text-foreground">安全</div>
        <p>图存在你的账号里，只有你能看到；删除只是隐藏，找客服可以恢复。</p>
      </div>
    </div>
  );
}

// ---------- 存为模板 ----------
