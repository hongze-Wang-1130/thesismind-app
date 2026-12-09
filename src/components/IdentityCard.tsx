import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, KeyRound, Mail, Smartphone } from "lucide-react";
import { useState } from "react";

import { api } from "@/lib/api";
import { PARTNER_MODE } from "@/lib/embedMode";
import { useSession } from "@/lib/session";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { TextButton } from "@/components/ui/text-button";
import { toast } from "@/components/ui/toast";
import { ProviderIcon } from "@/components/SocialLogin";
import { apiErrorCode } from "@/components/CaptchaDialog";
import { SmsCodeInput, plainPhone, useSmsCode } from "@/components/VerificationFields";
import { useSaveSmsReminders, useSmsPreferences } from "@/features/notify/smsPreferences";

/** 个人中心「账号安全」（2026-10-03 改版，照阿里云 / 腾讯云 / 京东 / GitHub 的安全设置）：一行一项——
 *  左边图标 + 项目名，中间现状，右边一个按钮；点按钮弹小窗一步步办（和图形验证弹窗同一套样式），不在页面里展开表单。
 *
 *  - 登录密码：已设置 → 修改（验旧密码）；第三方登录建的号没有密码 → 设置（先用已绑手机的短信码确认是本人，没绑手机先去绑）。
 *    改完本机换一枚新令牌接着用，别的设备要重新登录（POST /account/password，落库走 auth.set_password，发安全提醒）。
 *  - 手机号：打码显示；没绑 → 绑定；绑了没验证（早期用手机号注册、当年没验过码的）→ 去验证；验证过 → 更换（先验旧手机）。
 *    给自己的手机发码走 /account/phone/send-code、check-code（号码服务端按账号取，页面上只有打码号码）。
 *  - 邮箱：打码显示 → 绑定 / 更换。没有发信通道，不显示任何"验证"字样（接口里的 email_verified 照旧给）。
 *  - 接收短信提醒（2026-10-03，替掉原来的「消息通知」一页）：一个开关，见 SmsReminderRow。
 *  - 第三方账号：只列后台开了、配置齐的几家，每家一行：已绑定 → 解绑，没绑 → 绑定；管理员账号只显示一行灰字。
 *
 *  自成一体：外层不带标题（个人中心"账号与安全"那一页自己给），弹窗都收在这里。白标嵌入不渲染这一块（AccountPage 判断）；
 *  第三方账号只在平台自己的站点出现（代理分站不显示）。 */

type Identity = {
  phone: string;
  phone_bound: boolean;
  phone_verified: boolean;
  email: string;
  email_masked?: string;
  email_bound: boolean;
  email_verified: boolean;
  has_password?: boolean;
};

/** /account/oauth 的一家（字段和 lib/socialLogin.ts 的 LinkedProvider 一致；这里自己写一份，不跟着那边的家族名单走） */
type ProviderRow = {
  id: string;
  name: string;
  available: boolean;
  linked: boolean;
  display_name: string;
  linked_at: string | null;
  can_unlink: boolean;
  link_host: string;
  // on = 开放；preview = 只显示图标、即将开放（后台三态开关）
  status?: "on" | "preview" | "off";
};
type AccountOAuth = { providers: ProviderRow[]; unlink_hint: string; admin_note?: string };

type Panel = "password" | "phone" | "verify-phone" | "email";

export function IdentityCard() {
  const client = useQueryClient();
  const identity = useQuery({ queryKey: ["account-identity"], queryFn: () => api.get<Identity>("/account/identity") });
  const [panel, setPanel] = useState<Panel | null>(null);
  // 每打开一次弹窗换一个 key：里面的输入、倒计时、步骤都从头来
  const [round, setRound] = useState(0);
  const show = (next: Panel) => {
    setRound((n) => n + 1);
    setPanel(next);
  };
  const close = () => setPanel(null);
  const done = (message: string, description?: string) => {
    client.invalidateQueries({ queryKey: ["account-identity"] });
    client.invalidateQueries({ queryKey: ["profile"] });
    // 绑了手机以后，第三方账号可能就能解绑了（多了一种登录方式）；短信提醒看手机验没验证
    client.invalidateQueries({ queryKey: ["account-oauth"] });
    client.invalidateQueries({ queryKey: ["sms-preferences"] });
    setPanel(null);
    toast.success(message, description);
  };

  const data = identity.data;
  const hasPassword = data?.has_password !== false;
  return (
    <Card className="gap-0 overflow-hidden py-0" data-testid="account-security">
      <p className="border-b px-5 py-3.5 text-sm text-muted-foreground sm:px-6">手机号和邮箱都能用来登录；一个手机号或邮箱只能绑一个账号。</p>
      {identity.isLoading ? (
        <div className="space-y-3 px-5 py-5 sm:px-6">
          <Skeleton className="h-9" />
          <Skeleton className="h-9" />
          <Skeleton className="h-9" />
        </div>
      ) : !data ? (
        <div className="flex items-center justify-between gap-3 px-5 py-5 text-sm text-muted-foreground sm:px-6">
          账号信息没读出来
          <Button size="sm" variant="outline" onClick={() => identity.refetch()}>
            重试
          </Button>
        </div>
      ) : (
        <ul className="divide-y">
          <SettingRow
            icon={<KeyRound />}
            label="登录密码"
            testId="row-password"
            status={hasPassword ? "已设置" : "未设置"}
            action={
              <Button size="sm" variant="outline" onClick={() => show("password")}>
                {hasPassword ? "修改" : "设置"}
              </Button>
            }
          />
          <SettingRow
            icon={<Smartphone />}
            label="手机号"
            testId="row-phone"
            status={
              data.phone_bound ? (
                <span className="flex flex-wrap items-center gap-2">
                  <span className="tabular-nums text-foreground" data-no-convert>
                    {data.phone}
                  </span>
                  {!data.phone_verified && (
                    <Badge variant="warning">未验证</Badge>
                  )}
                </span>
              ) : (
                "未绑定"
              )
            }
            action={
              data.phone_bound && !data.phone_verified ? (
                <Button size="sm" variant="outline" onClick={() => show("verify-phone")}>
                  去验证
                </Button>
              ) : (
                <Button size="sm" variant="outline" onClick={() => show("phone")}>
                  {data.phone_bound ? "更换" : "绑定"}
                </Button>
              )
            }
          />
          <SettingRow
            icon={<Mail />}
            label="邮箱"
            testId="row-email"
            status={
              data.email_bound ? (
                <span className="break-all text-foreground" data-no-convert>
                  {data.email_masked || data.email}
                </span>
              ) : (
                "未绑定"
              )
            }
            action={
              <Button size="sm" variant="outline" onClick={() => show("email")}>
                {data.email_bound ? "更换" : "绑定"}
              </Button>
            }
          />
          {!PARTNER_MODE && <SmsReminderRow />}
          {!PARTNER_MODE && <ThirdPartyRows />}
        </ul>
      )}
      {data && (
        <>
          <PasswordDialog
            key={`password-${round}`}
            open={panel === "password"}
            onClose={close}
            identity={data}
            onDone={done}
            onBindPhone={() => show("phone")}
          />
          <PhoneDialog key={`phone-${round}`} open={panel === "phone"} onClose={close} identity={data} onDone={done} />
          <VerifyPhoneDialog
            key={`verify-${round}`}
            open={panel === "verify-phone"}
            onClose={close}
            identity={data}
            onDone={done}
            onChangeNumber={() => show("phone")}
          />
          <EmailDialog key={`email-${round}`} open={panel === "email"} onClose={close} identity={data} onDone={done} />
        </>
      )}
    </Card>
  );
}

/** 一行设置：桌面一行排开（名字 | 现状 | 按钮）；手机上名字一行，现状和按钮一行、按钮靠右。 */
function SettingRow({
  icon,
  label,
  status,
  action,
  testId,
}: {
  icon: React.ReactNode;
  label: React.ReactNode;
  status: React.ReactNode;
  action?: React.ReactNode;
  testId?: string;
}) {
  return (
    <li className="flex flex-col gap-1.5 px-5 py-3.5 sm:flex-row sm:items-center sm:gap-4 sm:px-6" data-testid={testId}>
      <div className="flex items-center gap-3 sm:w-36 sm:shrink-0">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground [&_svg]:size-4">
          {icon}
        </span>
        <span className="text-sm font-medium">{label}</span>
      </div>
      <div className="flex min-h-8 min-w-0 flex-1 items-center justify-between gap-3 pl-11 sm:pl-0">
        <div className="min-w-0 text-sm text-muted-foreground">{status}</div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
    </li>
  );
}

/** 「接收短信提醒」（2026-10-03 用户：逐类的提醒开关“客户没有必要选择这个”）：一个开关，论文进度、充值退款这几类一起开 / 关；
 *  改密码、换绑手机的安全提醒照发，一句话写明。只在提醒真发得出去时摆——现在生产用的阿里云短信认证只能发验证码
 *  （接口的 deliverable 是 false），摆出来就是一个拨了也收不到短信的开关。手机没绑 / 没验证的照样能设，提示一句现在收不到
 *  （上面手机号那一行就能去办）。拨的时候开关先停在新位置，失败了退回原位。 */
function SmsReminderRow() {
  const prefs = useSmsPreferences();
  const save = useSaveSmsReminders();
  const data = prefs.data;
  if (!data?.available || !data.deliverable) return null;
  const on = save.isPending && save.variables !== undefined ? save.variables : data.optional_enabled;
  const blocked = !data.phone_bound ? "还没有绑定手机，收不到短信。" : !data.phone_verified ? "手机号还没验证，暂时收不到短信。" : "";
  return (
    <SettingRow
      icon={<Bell />}
      label={<label htmlFor="sms-reminders">接收短信提醒</label>}
      testId="row-sms-reminders"
      status={
        <span className="block space-y-0.5">
          <span className="block">论文生成完成、充值到账时，发短信告诉你。</span>
          <span className="block text-xs">改密码、换绑手机的安全提醒始终发送。</span>
          {blocked && <span className="block text-xs text-warning-foreground dark:text-warning">{blocked}</span>}
        </span>
      }
      action={<Switch id="sms-reminders" checked={on} disabled={save.isPending} onCheckedChange={(next) => save.mutate(next)} />}
    />
  );
}

/** 「第三方账号」几行：用现有接口（/account/oauth 列表、/auth/oauth/{家}/link 绑定、DELETE /account/oauth/{家} 解绑）。 */
function ThirdPartyRows() {
  const client = useQueryClient();
  const query = useQuery({ queryKey: ["account-oauth"], queryFn: () => api.get<AccountOAuth>("/account/oauth") });
  const [confirm, setConfirm] = useState<ProviderRow | null>(null);
  const link = useMutation({
    mutationFn: (id: string) => api.post<{ authorize_url: string }>(`/auth/oauth/${encodeURIComponent(id)}/link`),
    // 整页跳去对方授权；回来落在 /oauth/callback#linked=…，那一页提示“已绑定”再回个人中心
    onSuccess: (reply) => window.location.assign(reply.authorize_url),
    onError: (error) => toast.error("没能跳去授权", (error as Error).message),
  });
  const unlink = useMutation({
    mutationFn: (id: string) => api.del<{ ok: boolean }>(`/account/oauth/${encodeURIComponent(id)}`),
    onSuccess: () => {
      const name = confirm?.name ?? "";
      setConfirm(null);
      client.invalidateQueries({ queryKey: ["account-oauth"] });
      toast.success(`已解绑${name}`, "之后不能再用它登录这个账号。");
    },
    onError: (error) => toast.error("解绑没成功", (error as Error).message),
  });
  const items = query.data?.providers ?? [];
  const adminNote = query.data?.admin_note ?? "";
  if (items.length === 0 && !adminNote) return null;
  const hint = query.data?.unlink_hint ?? "";
  return (
    <>
      <li className="bg-muted/30 px-5 py-2 text-xs font-medium text-muted-foreground sm:px-6">第三方账号</li>
      {adminNote && <li className="px-5 py-3.5 text-sm text-muted-foreground sm:px-6">管理员账号只能用密码登录</li>}
      {items.map((item) => (
        <SettingRow
          key={item.id}
          icon={<ProviderIcon provider={item.id} />}
          label={item.name}
          testId={`row-oauth-${item.id}`}
          status={
            item.linked ? (
              <span className="break-words">
                已绑定
                {item.display_name ? (
                  <>
                    {" · "}
                    <span className="text-foreground" data-no-convert>
                      {item.display_name}
                    </span>
                  </>
                ) : null}
              </span>
            ) : item.status === "preview" ? (
              "即将上线"
            ) : item.available && item.link_host ? (
              `请在 ${item.link_host} 登录后绑定`
            ) : (
              "未绑定"
            )
          }
          action={
            item.linked ? (
              <Button size="sm" variant="outline" onClick={() => setConfirm(item)}>
                解绑
              </Button>
            ) : item.available && !item.link_host && !adminNote ? (
              <Button size="sm" variant="outline" loading={link.isPending && link.variables === item.id} disabled={link.isPending} onClick={() => link.mutate(item.id)}>
                绑定
              </Button>
            ) : null
          }
        />
      ))}
      <Dialog
        open={Boolean(confirm)}
        onOpenChange={(open) => {
          if (!open) setConfirm(null);
        }}
        title={`解绑${confirm?.name ?? ""}？`}
        size="md"
      >
        {confirm && !confirm.can_unlink ? (
          <p className="text-sm text-muted-foreground">
            {confirm.name}是你现在唯一的登录方式，暂时不能解绑。{hint}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">解绑后不能再用{confirm?.name}登录这个账号；以后想用可以再绑。</p>
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirm(null)}>
            {confirm && !confirm.can_unlink ? "知道了" : "取消"}
          </Button>
          {confirm?.can_unlink && (
            <Button variant="destructive" loading={unlink.isPending} onClick={() => unlink.mutate(confirm.id)}>
              确认解绑
            </Button>
          )}
        </div>
      </Dialog>
    </>
  );
}

type DialogProps = { open: boolean; onClose: () => void; identity: Identity; onDone: (message: string, description?: string) => void };

/** 弹窗底部：一行红字（出错时）+ 主按钮。两步的弹窗（换绑手机）第二步给 onBack：「上一步」在主按钮左边。 */
function Footer({ error, busy, label, disabled, onBack }: { error: string; busy: boolean; label: string; disabled?: boolean; onBack?: () => void }) {
  return (
    <div className="space-y-3 pt-1">
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-3">
        {onBack && (
          <Button type="button" variant="outline" disabled={busy} onClick={onBack}>
            上一步
          </Button>
        )}
        <Button type="submit" className="min-w-0 flex-1" loading={busy} disabled={disabled}>
          {label}
        </Button>
      </div>
    </div>
  );
}

function PasswordDialog({ open, onClose, identity, onDone, onBindPhone }: DialogProps & { onBindPhone: () => void }) {
  const hasPassword = identity.has_password !== false;
  const { signIn, user } = useSession();
  const sms = useSmsCode({ phone: identity.phone, purpose: "sensitive", own: true });
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (hasPassword && !current) return setError("请填写当前密码");
    if (next.length < 8) return setError("新密码至少 8 位");
    if (next !== again) return setError("两次输入的新密码不一样");
    if (!hasPassword && code.length !== 6) return setError("先获取并填写 6 位手机验证码");
    setBusy(true);
    try {
      const body = hasPassword
        ? { old_password: current, new_password: next }
        : { new_password: next, verification_token: await sms.verify(code) };
      const reply = await api.post<{ token?: string }>("/account/password", body);
      // 改密码会让这个账号的全部登录失效：服务端当场给本机换了一枚新令牌，接着用它
      if (reply.token) signIn(reply.token, user);
      onDone(hasPassword ? "密码已修改" : "密码已设置", "其他设备上的登录已退出，需要用新密码重新登录。");
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const needPhone = !hasPassword && !identity.phone_bound;
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => !value && onClose()}
      title={hasPassword ? "修改登录密码" : "设置登录密码"}
      description={hasPassword ? "改完以后，其他设备上的登录会退出。" : undefined}
      size="md"
    >
      {needPhone ? (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">这个账号还没有密码，也没有绑定手机。设置密码前先绑定手机号，用来确认是你本人。</p>
          <Button className="w-full" onClick={onBindPhone}>
            去绑定手机
          </Button>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={submit}>
          {/* 浏览器的密码管理器认账号：放一个看不见的用户名框 */}
          <input type="text" autoComplete="username" className="hidden" tabIndex={-1} aria-hidden readOnly value={user?.username ?? ""} />
          {!hasPassword && <p className="text-sm text-muted-foreground">{`先给 ${identity.phone} 发一条验证码，确认是你本人。`}</p>}
          {hasPassword ? (
            <div className="space-y-2">
              <Label htmlFor="pw-current">当前密码</Label>
              <PasswordInput id="pw-current" autoComplete="current-password" value={current} onChange={(event) => setCurrent(event.target.value)} />
            </div>
          ) : (
            <SmsCodeInput sms={sms} code={code} onCode={setCode} id="pw-sms" />
          )}
          <div className="space-y-2">
            <Label htmlFor="pw-next">新密码</Label>
            <PasswordInput id="pw-next" autoComplete="new-password" placeholder="至少 8 位" value={next} onChange={(event) => setNext(event.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pw-again">再输一次新密码</Label>
            <PasswordInput id="pw-again" autoComplete="new-password" value={again} onChange={(event) => setAgain(event.target.value)} />
          </div>
          <Footer error={error} busy={busy} label={hasPassword ? "确认修改" : "确认设置"} />
        </form>
      )}
    </Dialog>
  );
}

function PhoneDialog({ open, onClose, identity, onDone }: DialogProps) {
  // 换绑：原来的手机验证过，就要先用它确认是本人（服务端的规矩：bind-phone 要 old_verification_token）
  const needOld = identity.phone_bound && identity.phone_verified;
  const [step, setStep] = useState<"old" | "new">(needOld ? "old" : "new");
  const own = useSmsCode({ phone: identity.phone, purpose: "sensitive", own: true });
  const [oldCode, setOldCode] = useState("");
  const [oldToken, setOldToken] = useState("");
  const [phone, setPhone] = useState("");
  const fresh = useSmsCode({ phone, purpose: "bind_phone" });
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function confirmOld(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    // 从第二步「上一步」回来的：原手机已经验过了（凭证还在），直接再往下走，不用再收一次验证码
    if (oldToken) {
      setStep("new");
      return;
    }
    if (oldCode.length !== 6) return setError("先获取并填写 6 位验证码");
    setBusy(true);
    try {
      setOldToken(await own.verify(oldCode));
      setStep("new");
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function bind(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    const number = plainPhone(phone);
    if (!/^1[3-9]\d{9}$/.test(number)) return setError("请填写 11 位手机号");
    if (code.length !== 6) return setError("先获取并填写 6 位验证码");
    setBusy(true);
    try {
      const token = await fresh.verify(code);
      await api.post("/account/bind-phone", { phone: number, verification_token: token, ...(oldToken ? { old_verification_token: oldToken } : {}) });
      onDone(identity.phone_bound ? "手机号已更换" : "手机号已绑定");
    } catch (caught) {
      // 原手机的验证凭证 10 分钟内有效、只能用一次：过期了回第一步重新取码（2026-10-29 体检 B10：以前点「上一步」又被
      // 原来那张过期凭证直接送回第二步，只能关掉弹窗重开）
      if (oldToken && apiErrorCode(caught) === "verification_required") {
        setOldToken("");
        setOldCode("");
        setStep("old");
        setError("原手机的验证已过期，请重新获取验证码");
      } else {
        setError((caught as Error).message);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => !value && onClose()}
      title={identity.phone_bound ? "更换手机号" : "绑定手机号"}
      description={needOld ? (step === "old" ? "第 1 步，共 2 步：确认是你本人" : "第 2 步，共 2 步：填写新手机号") : undefined}
      size="md"
    >
      {step === "old" ? (
        <form className="space-y-4" onSubmit={confirmOld}>
          <SmsCodeInput sms={own} code={oldCode} onCode={setOldCode} id="phone-old-code" label={`当前手机 ${identity.phone} 的验证码`} />
          <Footer error={error} busy={busy} label="下一步" />
        </form>
      ) : (
        <form className="space-y-4" onSubmit={bind}>
          <div className="space-y-2">
            <Label htmlFor="phone-new">{identity.phone_bound ? "新手机号" : "手机号"}</Label>
            <Input id="phone-new" inputMode="tel" autoComplete="tel" placeholder="请输入手机号" value={phone} onChange={(event) => setPhone(event.target.value)} />
          </div>
          <SmsCodeInput sms={fresh} code={code} onCode={setCode} id="phone-new-code" hint={fresh.phoneOk ? undefined : "先填好 11 位手机号再获取验证码"} />
          {/* 换绑是两步：第二步能回到第一步看看（原手机验过的不用再验） */}
          <Footer
            error={error}
            busy={busy}
            label="完成"
            onBack={needOld ? () => { setError(""); setStep("old"); } : undefined}
          />
        </form>
      )}
    </Dialog>
  );
}

function VerifyPhoneDialog({ open, onClose, identity, onDone, onChangeNumber }: DialogProps & { onChangeNumber: () => void }) {
  const sms = useSmsCode({ phone: identity.phone, purpose: "sensitive", own: true });
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (code.length !== 6) return setError("先获取并填写 6 位验证码");
    setBusy(true);
    try {
      await sms.verify(code);   // 服务端核对通过就把手机记成已验证
      onDone("手机号已验证", "之后账号安全提醒会发到这个号码。");
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => !value && onClose()}
      title="验证手机号"
      size="md"
    >
      <form className="space-y-4" onSubmit={submit}>
        <p className="text-sm text-muted-foreground">{`给 ${identity.phone} 发一条验证码，填对了就算验证过了。`}</p>
        <SmsCodeInput sms={sms} code={code} onCode={setCode} id="verify-code" />
        <Footer error={error} busy={busy} label="完成" />
        <p className="text-center text-xs text-muted-foreground">
          这个号码不用了？
          <TextButton className="ml-1" tone="default" onClick={onChangeNumber}>
            换一个号码
          </TextButton>
        </p>
      </form>
    </Dialog>
  );
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function EmailDialog({ open, onClose, identity, onDone }: DialogProps) {
  // 绑邮箱要用验证过的手机确认是本人（没有发信通道，不给邮箱发验证邮件）
  const needPhone = identity.phone_bound && identity.phone_verified;
  const sms = useSmsCode({ phone: identity.phone, purpose: "sensitive", own: true });
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    const value = email.trim().toLowerCase();
    if (!EMAIL_RE.test(value)) return setError("邮箱格式不对，请检查一下");
    if (needPhone && code.length !== 6) return setError("先获取并填写 6 位手机验证码");
    setBusy(true);
    try {
      const token = needPhone ? await sms.verify(code) : "";
      await api.post("/account/bind-email", { email: value, ...(token ? { verification_token: token } : {}) });
      onDone(identity.email_bound ? "邮箱已更换" : "邮箱已绑定", "以后也能用这个邮箱登录。");
    } catch (caught) {
      setError((caught as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(value) => !value && onClose()} title={identity.email_bound ? "更换邮箱" : "绑定邮箱"} size="md">
      <form className="space-y-4" onSubmit={submit}>
        <div className="space-y-2">
          <Label htmlFor="email-new">{identity.email_bound ? "新邮箱" : "邮箱"}</Label>
          <Input id="email-new" inputMode="email" autoComplete="email" placeholder="请输入邮箱" value={email} onChange={(event) => setEmail(event.target.value)} />
          {/* 2026-10-26 起服务端只收常用邮箱域名（个人邮箱、学校邮箱），别的回 400 email_domain_not_allowed，那句话在下面的错误行里 */}
          <p className="text-xs text-muted-foreground">请绑定常用邮箱（如 qq.com、163.com、outlook.com 或学校邮箱）</p>
        </div>
        {needPhone && (
          <SmsCodeInput sms={sms} code={code} onCode={setCode} id="email-sms" label={`手机 ${identity.phone} 的验证码`} hint="用手机确认是你本人" />
        )}
        <Footer error={error} busy={busy} label="确认" />
      </form>
    </Dialog>
  );
}
