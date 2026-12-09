import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, ChevronRight } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";

import { MajorPicker } from "@/components/MajorPicker";
import { ActionError } from "@/components/ui/action-feedback";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { TextButton } from "@/components/ui/text-button";
import { toast } from "@/components/ui/toast";
import { UploadProgress } from "@/components/ui/upload-progress";
import { AccountHeader } from "@/features/account/AccountChrome";
import { initialOf, maskedAccount, type Profile, useProfile } from "@/features/account/accountApi";
import { api, apiUrl, readSession } from "@/lib/api";
import { EMBED_MODE } from "@/lib/embedMode";
import { useSession } from "@/lib/session";
import { useUploadProgress } from "@/lib/useUpload";
import { cn } from "@/lib/utils";
import { chipClass } from "@/lib/segmented";

/** 个人中心 →「个人资料」：昵称、头像、专业、学历层次。建论文单元时专业自动带入，配图、选题按专业来。
 *  学号、学校、导师这类个人信息不收（2026-10-01）。 */

const DEGREES = ["本科", "硕士", "博士", "专科"];

type Editable = Pick<Profile, "display_name" | "major" | "degree_level">;

function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={htmlFor} className="text-body-sm text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  );
}

function AvatarPicker({ profile, open, onOpenChange }: { profile?: Profile; open: boolean; onOpenChange: (open: boolean) => void }) {
  const client = useQueryClient();
  const { signIn } = useSession();
  const presets = useQuery({
    queryKey: ["avatar-presets"],
    queryFn: () => api.get<{ presets: { id: string; url: string }[] }>("/profile/avatar/presets"),
    enabled: open,
    staleTime: Infinity,
  });
  const afterAvatar = (saved: { avatar: string }) => {
    client.setQueryData(["profile"], (prev: Profile | undefined) => (prev ? { ...prev, avatar: saved.avatar } : prev));
    client.invalidateQueries({ queryKey: ["profile"] });
    // 顶栏的头像跟着换
    const me = readSession().user;
    if (me) signIn(readSession().token, { ...me, avatar: saved.avatar });
    onOpenChange(false);
    toast.success("头像已更新");
  };
  // 上传进度（2026-12 收拢，补上一批没接的头像上传）：传着的时候虚线框换成“文件名 · 已上传 x% · 取消”
  const progress = useUploadProgress();
  const upload = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return progress.track(file.name, (options) => api.upload<{ avatar: string }>("/profile/avatar", form, options));
    },
    onSuccess: afterAvatar,
  });
  const choose = useMutation({
    mutationFn: (id: string) => api.post<{ avatar: string }>("/profile/avatar/preset", { id }),
    onSuccess: afterAvatar,
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="换头像" description="PNG、JPG、WebP">
      <div className="grid grid-cols-4 gap-3 sm:grid-cols-6">
        {(presets.data?.presets ?? []).map((item) => (
          <button
            key={item.id}
            type="button"
            disabled={choose.isPending}
            onClick={() => choose.mutate(item.id)}
            className={cn(
              "rounded-full ring-offset-2 ring-offset-background transition-transform duration-200 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
              profile?.avatar === item.url && "ring-2 ring-primary",
            )}
            aria-label={`预置头像 ${item.id}`}
          >
            <img src={item.url} alt="" className="size-full rounded-full" />
          </button>
        ))}
        {presets.isLoading && Array.from({ length: 12 }).map((_, index) => <Skeleton key={index} className="aspect-square rounded-full" />)}
      </div>
      {progress.active ? (
        <div className="mt-5 rounded-xl border border-dashed px-4 py-3">
          <UploadProgress upload={progress} />
        </div>
      ) : (
        <label className="mt-5 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-3 text-sm text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground">
          上传自己的图片
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) upload.mutate(file);
              event.target.value = "";
            }}
          />
        </label>
      )}
      <ActionError error={upload.error} className="mt-3" />
    </Dialog>
  );
}

function ProfileForm() {
  const client = useQueryClient();
  const { signIn } = useSession();
  const profile = useProfile();
  const [draft, setDraft] = useState<Partial<Editable>>({});
  const [picking, setPicking] = useState(false);

  const current = { ...(profile.data ?? {}), ...draft } as Profile;
  const dirty = (Object.keys(draft) as (keyof Editable)[]).some((key) => draft[key] !== profile.data?.[key]);

  const save = useMutation({
    mutationFn: () => api.put<Profile>("/profile", draft),
    onSuccess: (saved) => {
      client.setQueryData(["profile"], saved);
      setDraft({});
      toast.success("资料已保存", "新建论文时会自动带入专业。");
      // 顶栏显示的昵称和头像跟着更新
      signIn(readSession().token, {
        id: saved.id,
        username: saved.username,
        display_name: saved.display_name,
        avatar: saved.avatar,
      });
    },
  });

  function set(key: keyof Editable, value: string) {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }

  if (profile.isLoading) return <Skeleton className="h-96 rounded-2xl" />;
  if (profile.isError) {
    return (
      <div className="rounded-2xl border px-6 py-10 text-center">
        <p className="text-body-lg font-medium">资料暂时读不到</p>
        <p className="mt-1 text-sm text-muted-foreground">{(profile.error as Error).message}</p>
        <Button variant="outline" className="mt-4 rounded-full" onClick={() => profile.refetch()}>
          再试一次
        </Button>
      </div>
    );
  }

  const account = maskedAccount(profile.data);
  // 上传的头像在 /api/v1/avatars/…（走后端），预置的在 /avatars/…（站点静态目录），都是站内相对路径
  const avatarSrc = current.avatar || "";

  return (
    <section className="rounded-2xl border bg-card p-5 sm:p-6">
      <div className="flex items-center gap-4">
        <button
          type="button"
          className="group relative shrink-0 rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          onClick={() => setPicking(true)}
          aria-label="换头像"
        >
          {avatarSrc ? (
            <img src={apiUrl(avatarSrc)} alt="头像" className="size-[4.5rem] rounded-full object-cover ring-1 ring-foreground/10" />
          ) : (
            <span className="flex size-[4.5rem] items-center justify-center rounded-full bg-secondary text-2xl font-semibold text-muted-foreground">
              {initialOf(current.display_name || "")}
            </span>
          )}
          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/45 text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100 motion-reduce:transition-none">
            <Camera className="size-5" />
          </span>
        </button>
        <div className="min-w-0">
          <p className="truncate text-body-lg font-medium" data-no-convert={current.display_name ? "" : undefined}>
            {current.display_name || "还没有昵称"}
          </p>
          <Button size="sm" variant="outline" className="press mt-2 rounded-full px-3.5" onClick={() => setPicking(true)}>
            <Camera />
            换头像
          </Button>
        </div>
      </div>
      <AvatarPicker profile={profile.data} open={picking} onOpenChange={setPicking} />

      <div className="mt-7 grid gap-5">
        <Field label="昵称" htmlFor="display_name">
          <Input
            id="display_name"
            value={current.display_name ?? ""}
            placeholder="顶栏上显示的名字"
            maxLength={64}
            onChange={(event) => set("display_name", event.target.value)}
          />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="专业" htmlFor="profile-major">
            {/* 专业只能从目录里选 */}
            <MajorPicker id="profile-major" value={current.major ?? ""} placeholder="输入几个字，从候选里选" onChange={(major) => set("major", major)} />
          </Field>
          <Field label="学历层次">
            <div className="flex flex-wrap gap-2">
              {DEGREES.map((item) => {
                const on = current.degree_level === item;
                return (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={on}
                    onClick={() => set("degree_level", on ? "" : item)}
                    // 选中是一抹灰 + 正文色（全站胶囊样子）；以前是黑底白字的实心胶囊
                    className={chipClass({ active: on, className: "h-9 px-4 text-sm" })}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </Field>
        </div>
        {account && (
          <Field label="登录账号">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-body-lg tabular-nums" data-no-convert>
                {account}
              </span>
              {!EMBED_MODE && (
                <Link to="/account/security" className="inline-flex items-center gap-0.5 text-body-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                  换绑手机或邮箱
                  <ChevronRight className="size-3.5" />
                </Link>
              )}
            </div>
          </Field>
        )}
      </div>

      {save.isError && <p className="mt-5 text-sm text-destructive">{(save.error as Error).message}</p>}
      <div className="mt-7 flex flex-wrap items-center gap-4 border-t border-border/60 pt-5">
        <Button className="press rounded-full px-6" loading={save.isPending} disabled={!dirty} onClick={() => save.mutate()}>
          {save.isSuccess && !dirty ? "已保存" : "保存资料"}
        </Button>
        {dirty && !save.isPending && <TextButton onClick={() => setDraft({})}>撤销修改</TextButton>}
      </div>
    </section>
  );
}

export function ProfilePage() {
  return (
    <>
      <AccountHeader title="个人资料" />
      <ProfileForm />
    </>
  );
}
