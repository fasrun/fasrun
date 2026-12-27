import { useEffect, useState } from 'react';
import type { InvitationPreview } from '@fasrun/plugin-identity-common';
import { Button } from '@fasrun/ui';
import { memberStyles } from './member-styles.js';
export function InviteAcceptPage({ token }: { token: string }) {
  const [info, set] = useState<InvitationPreview>(),
    [result, done] = useState<{
      loginReady?: boolean;
      verificationRequired?: boolean;
      setupSent?: boolean;
      orgId?: string;
    }>(),
    [error, fail] = useState(''),
    [busy, working] = useState(false);
  const prefix = '/api/identity/v1/invitations/';
  useEffect(() => {
    const controller = new AbortController();
    void fetch(prefix + 'preview?token=' + encodeURIComponent(token), { signal: controller.signal, cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) throw Error();
        set((await r.json()) as InvitationPreview);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail('邀请无效，请联系邀请人重新发送。');
      });
    return () => controller.abort();
  }, [token]);
  async function accept(form: FormData) {
    working(true);
    fail('');
    try {
      const res = await fetch(prefix + 'accept', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          token,
          name: ((form.get('name') as string | null) ?? '').trim() || undefined,
          email: form.get('email') || undefined,
        }),
      });
      if (!res.ok) throw Error();
      done((await res.json()) as { orgId: string });
      if (location.pathname === '/invite/accept') history.replaceState(null, '', location.pathname);
    } catch {
      fail('无法接受邀请，请确认邮箱、企业域名和邀请有效期，或联系组织管理员。');
    } finally {
      working(false);
    }
  }
  return (
    <main className="mi invite">
      <style>{memberStyles}</style>
      <strong>Fasrun 帆驭</strong>
      {error && <p role="alert">{error}</p>}
      {result ? (
        result.verificationRequired ? (
          <h1>请前往邮箱完成验证</h1>
        ) : (
          <>
            <h1>已加入 {info?.organizationName}</h1>
            {result.setupSent && <p>已发送设密邮件，请先完成验证并设置密码。</p>}
            {result.loginReady === false ? (
              <p>成员档案已创建，请联系管理员完成 SSO 账号关联后登录。</p>
            ) : (
              <a href={'/auth/login?returnTo=' + encodeURIComponent('/?welcome=' + String(result.orgId))}>
                进入工作台启航向导 →
              </a>
            )}
          </>
        )
      ) : info ? (
        info.status !== 'pending' ? (
          <>
            <h1>邀请{info.status === 'revoked' ? '已撤销' : info.status === 'expired' ? '已过期' : '已使用'}</h1>
            <p>请联系邀请人重新发送邀请，或使用已有账号登录。</p>
            <a href="/auth/login">返回登录</a>
          </>
        ) : (
          <>
            <h1>邀请你加入 {info.organizationName}</h1>
            <div>
              {info.teamNames.join('、')} · {info.roleCode}
            </div>
            <small>
              {info.maskedEmail} · {info.loginMethods.join(' / ')} {info.allowedDomains.join('、')}
            </small>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void accept(new FormData(e.currentTarget));
              }}
            >
              <label>
                姓名
                <input name="name" maxLength={200} />
              </label>
              {!info.maskedEmail && (
                <label>
                  企业邮箱
                  <input name="email" type="email" required />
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
