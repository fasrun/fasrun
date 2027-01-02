import { useEffect, useState } from 'react';
import type { InvitationPreview } from '@fasrun/plugin-identity-common';
import { PageHeader, FormError, Input, Button } from '@fasrun/ui';
import styles from './Members.module.css';
import { ROLE_LABELS_ZH } from './role-labels.js';
const methods: Record<string, string> = {
  email: '邮箱登录',
  SSO: '企业单点登录',
  feishu: '飞书登录',
  slack: 'Slack 登录',
};
async function responseError(response: Response, fallback: string) {
  const error = (await response.json().catch(() => null)) as { detail?: string; message?: string } | null;
  const text = error?.detail ?? error?.message;
  return Error(typeof text === 'string' && text ? text : fallback);
}
export function InviteAcceptPage({ token }: { token: string }) {
  const [info, set] = useState<InvitationPreview>(),
    [result, done] = useState<{
      loginReady?: boolean;
      verificationRequired?: boolean;
      setupSent?: boolean;
      setupEmailFailed?: boolean;
      orgId?: string;
    }>(),
    [error, fail] = useState(''),
    [busy, working] = useState(false);
  const prefix = '/api/identity/v1/invitations/';
  useEffect(() => {
    const controller = new AbortController();
    void fetch(prefix + 'preview?token=' + encodeURIComponent(token), { signal: controller.signal, cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) throw await responseError(r, '邀请无效，请联系邀请人重新发送。');
        set((await r.json()) as InvitationPreview);
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) fail(e instanceof Error ? e.message : '邀请无效，请联系邀请人重新发送。');
      });
    return () => controller.abort();
  }, [token]);
  async function accept(form: FormData) {
    const raw = form.get('name');
    const name = typeof raw === 'string' ? raw.trim() : '';
    if (!name) return fail('请输入您的真实姓名');
    working(true);
    fail('');
    try {
      const res = await fetch(prefix + 'accept', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          token,
          name,
          email: form.get('email') || undefined,
        }),
      });
      if (!res.ok) throw await responseError(res, '请核对邀请有效期和邮箱。');
      done((await res.json()) as { orgId: string });
      if (location.pathname === '/invite/accept') history.replaceState(null, '', location.pathname);
    } catch (e) {
      fail(e instanceof Error ? e.message : '无法接受邀请，请确认邮箱、企业域名和邀请有效期，或联系组织管理员。');
    } finally {
      working(false);
    }
  }
  const provider = info?.loginMethods.length === 1 ? info.loginMethods[0] : undefined;
  const hint = provider === 'feishu' || provider === 'slack' ? '&idp_hint=' + provider : '';
  return (
    <main className={'mi invite ' + styles['invite']}>
      <strong>Fasrun 帆驭</strong>
      {error && <FormError as="p">{error}</FormError>}
      {result ? (
        result.verificationRequired ? (
          <>
            <PageHeader.Title>请前往邮箱完成验证</PageHeader.Title>
            <p>请查收验证邮件，在 30 分钟内点击邮件中的链接完成加入。原邀请提前失效时，验证链接也将失效。</p>
          </>
        ) : (
          <>
            <PageHeader.Title>已加入 {info?.organizationName}</PageHeader.Title>
            {result.setupSent && <p>已发送设密邮件，请先完成验证并设置密码。</p>}
            {result.setupEmailFailed ? (
              <p>初始设密邮件发送失败，请使用企业 SSO 或联系管理员重置密码。</p>
            ) : result.loginReady === false ? (
              <p>成员档案已创建，请联系管理员完成 SSO 关联后登录。</p>
            ) : (
              <a href={'/auth/login?returnTo=' + encodeURIComponent('/?welcome=' + String(result.orgId)) + hint}>
                进入工作台启航向导 →
              </a>
            )}
          </>
        )
      ) : info ? (
        info.status !== 'pending' ? (
          <>
            <PageHeader.Title>
              邀请{info.status === 'revoked' ? '已撤销' : info.status === 'expired' ? '已过期' : '已使用'}
            </PageHeader.Title>
            <p>请联系邀请人重新发送邀请，或使用已有账号登录。</p>
            <a href={hint ? '/auth/login?' + hint.slice(1) : '/auth/login'}>返回登录</a>
          </>
        ) : (
          <>
            <PageHeader.Title>邀请你加入 {info.organizationName}</PageHeader.Title>
            <div>
              {[
                info.teamNames.join('、'),
                (info.roleCodes ?? [info.roleCode])
                  .map((role) => ROLE_LABELS_ZH[role as keyof typeof ROLE_LABELS_ZH] ?? role)
                  .join('、'),
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
            <small>
              {[
                info.maskedEmail,
                info.loginMethods.map((m) => methods[m] ?? m).join(' / '),
                info.allowedDomains.join('、'),
              ]
                .filter(Boolean)
                .join(' · ')}
            </small>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void accept(new FormData(e.currentTarget));
              }}
            >
              <label>
                姓名
                <Input name="name" maxLength={200} required placeholder="请输入您的真实姓名" />
              </label>
              {!info.maskedEmail && (
                <label>
                  企业邮箱
                  <Input name="email" type="email" required />
                </label>
              )}
              <Button variant="primary" type="submit" disabled={busy}>
                接受邀请
              </Button>
            </form>
          </>
        )
      ) : (
        !error && '正在核对邀请…'
      )}
    </main>
  );
}
