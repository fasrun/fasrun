import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { preferenceKey, storePreference } from './shell/language.js';
import { Button } from '@fasrun/ui';
import { CreateWorkPage, type CreateWorkFormValues, type CreateWorkPageProps } from '@fasrun/plugin-orchestration-web';
import type { PortalAuthSession } from '../auth.js';
import { portalApi, type TenantData } from './api/portal-api.js';

export type Draft = NonNullable<CreateWorkPageProps['seed']>;
const wizardKey = 'fasrun.work.wizard.v1';
export const quickKey = 'fasrun.work.quick.v1';
export function persistWizard(scope: string, draft?: Draft, key = wizardKey) {
  try {
    if (!draft) {
      sessionStorage.removeItem(key);
      return;
    }
    const state = draft.editorState;
    const ref = state?.reference;
    // Do not cache external summaries, links or writeback authorization in browser storage.
    const editorState = state && {
      ...state,
      reference: ref && { id: ref.id, kind: ref.kind, repo: ref.repo, label: '', title: '' },
    };
    sessionStorage.setItem(key, JSON.stringify({ scope, draft: { ...draft, editorState } }));
  } catch {
    /* In-memory drafts remain usable if storage is unavailable. */
  }
}
export function readWizard(scope: string, key = wizardKey): { scope: string; draft: Draft } | undefined {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null') as { scope: string; draft: Draft } | null;
    if (
      saved?.scope === scope &&
      typeof saved.draft?.title === 'string' &&
      typeof saved.draft.goal === 'string' &&
      typeof saved.draft.repo === 'string'
    )
      return saved;
  } catch {
    /* Ignore corrupt drafts. */
  }
  return undefined;
}
export function optionsFor(
  data: TenantData,
  session: PortalAuthSession,
): Pick<
  CreateWorkPageProps,
  | 'orgName'
  | 'defaultTeamId'
  | 'loadSpecs'
  | 'loadRequiredChecks'
  | 'loadOptions'
  | 'teams'
  | 'repos'
  | 'orgMaxAutonomyLevel'
  | 'processOptions'
> {
  return {
    orgName: session.orgName,
    defaultTeamId: session.teamId,
    loadOptions: portalApi.workCreateOptions,
    ...(data.permissions.has('work.view')
      ? { loadSpecs: portalApi.workSpecReferences, loadRequiredChecks: portalApi.workRequiredChecks }
      : {}),
    orgMaxAutonomyLevel: data.orgMaxAutonomyLevel ?? 'L2',
    teams: data.teams
      .filter((t) => data.repos.some((r) => r.teamId === t.teamId))
      .map((t) => ({ teamId: t.teamId, teamName: t.name })),
    repos: data.repos.map((r) => ({
      teamId: r.teamId,
      repo: r.repo,
      defaultProcessKey: r.defaultProcessTemplateId ?? '',
      defaultAutonomyLevel: r.autonomyLevel === 'L3' || r.autonomyLevel === 'L2' ? r.autonomyLevel : 'L1',
    })),
    processOptions: [
      { key: '', label: '自动匹配工作流' },
      ...data.processes.map((p) => ({ key: p.id, label: p.name })),
    ],
  };
}

export function createFromDraft(data: TenantData, values: CreateWorkFormValues, key: string) {
  const { teamId, repo, title, goal, workType, callMode, maxReplans, processTemplateKey, launch } = values;
  const target = data.repos.find((r) => r.repo === repo && r.teamId === teamId);
  if (!target || !data.permissions.has('work.create')) throw Error('仓库或发起权限已变更，请刷新页面。');
  return portalApi.create(
    {
      teamId,
      repo,
      projectId: target.id,
      title,
      goal,
      workType,
      callMode,
      maxReplans,
      launch,
      processTemplateId: processTemplateKey || null,
    },
    key,
  );
}

export function ComposerModal({ name, close, children }: { name: string; close: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement;
    panel.current?.focus();
    return () => {
      if (before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, []);
  return (
    <div
      className="fr-backdrop wc-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        className="wc-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={name}
        tabIndex={-1}
        ref={panel}
        onKeyDown={(e) => {
          if (
            e.nativeEvent.isComposing ||
            e.defaultPrevented ||
            (e.target as HTMLElement).closest('[role=dialog]') !== e.currentTarget
          )
            return;
          if (e.key === 'Escape') {
            e.stopPropagation();
            close();
          }
          if (e.key === 'Tab') {
            const items = Array.from(
              e.currentTarget.querySelectorAll<HTMLElement>(
                'button:enabled,input:enabled,textarea:enabled,select:enabled,a[href],[tabindex="0"]',
              ),
            ).filter((n) => !n.closest('[inert]') && n.getClientRects().length);
            if (e.shiftKey && (e.target === items[0] || e.target === e.currentTarget)) {
              e.preventDefault();
              items.at(-1)?.focus();
            } else if (!e.shiftKey && e.target === items.at(-1)) {
              e.preventDefault();
              items[0]?.focus();
            }
          }
        }}
      >
        {children}
      </div>
    </div>
  );
}

export function WizardLeaveDialog({
  resume,
  leave,
  quick = false,
}: {
  resume: () => void;
  leave: (keep: boolean) => void;
  quick?: boolean;
}) {
  const title = quick ? '离开快捷发起？' : '离开新建工作向导？';
  const compact = { height: 29, minHeight: 29, fontSize: 12, padding: '0 10px', borderRadius: 8 };
  return (
    <ComposerModal name={title} close={resume}>
      <section className="wc-leave" data-testid="shell-confirm">
        <h2>{title}</h2>
        <p>您有尚未提交的草稿内容，是否保留以便稍后继续？</p>
        <div>
          <Button variant="ghost" size="sm" style={compact} onClick={resume}>
            继续编辑
          </Button>
          <Button
            variant="ghost"
            size="sm"
            style={{
              ...compact,
              backgroundColor: 'color-mix(in srgb,var(--fasrun-color-danger-bg) 55%,var(--fasrun-bg-surface))',
              color: 'var(--fasrun-color-danger)',
            }}
            onClick={() => leave(false)}
          >
            放弃并离开
          </Button>
          <Button variant="primary" size="sm" style={compact} onClick={() => leave(true)}>
            保留草稿并离开
          </Button>
        </div>
      </section>
    </ComposerModal>
  );
}

export function saveWorkPreference(
  session: PortalAuthSession,
  teamId: string,
  repo: string,
  mode: CreateWorkFormValues['callMode'],
) {
  const base = preferenceKey(session) + '.quick.';
  storePreference(base + 'repo.' + teamId, repo);
  storePreference(base + 'callMode', mode);
}
export function quickPreferences(session: PortalAuthSession, data: TenantData): Draft {
  const base = preferenceKey(session) + '.quick.';
  const teamId = data.repos.some((r) => r.teamId === session.teamId) ? session.teamId : data.repos[0]?.teamId;
  try {
    const repo = localStorage.getItem(base + 'repo.' + teamId);
    return {
      ...(teamId && repo && data.repos.some((r) => r.teamId === teamId && r.repo === repo) ? { teamId, repo } : {}),
      callMode:
        localStorage.getItem(base + 'callMode') === 'personal_subscription' ? 'personal_subscription' : 'team_api',
    };
  } catch {
    return {};
  }
}

export function QuickComposer({
  session,
  seed,
  close,
  expand,
  created,
  connectRepo,
  remember,
}: {
  session: PortalAuthSession;
  seed: Draft | undefined;
  close: (draft?: Draft) => void;
  expand: (draft: Draft) => void;
  created: (id: string, stay: boolean) => void;
  connectRepo: () => void;
  remember?: (draft: Draft) => void;
}) {
  const [data, setData] = useState<TenantData>();
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [keepOpen, setKeepOpen] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const savePreference = useCallback(
    (teamId: string, repo: string, mode: CreateWorkFormValues['callMode']) =>
      saveWorkPreference(session, teamId, repo, mode),
    [session],
  );
  const [restored, setRestored] = useState(!!seed);
  const [initial, setInitial] = useState<Draft>(seed ?? {});
  const draft = useRef<Draft>(initial);
  const pending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    const controller = new AbortController();
    mounted.current = true;
    void portalApi
      .load(session, '/works/new', null, controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) {
          if (!seed) setInitial(quickPreferences(session, next));
          setData(next);
        }
      })
      .catch((err: Error) => {
        if (!controller.signal.aborted) setError(err.message);
      });
    return () => {
      mounted.current = false;
      controller.abort();
    };
  }, [session, retry, seed]);
  useEffect(() => {
    if (data) document.querySelector<HTMLInputElement>('.composer-quick #wc-title')?.focus();
  }, [data, key]);
  function cancel() {
    if (!busy) {
      if (dirty) setConfirm(true);
      else close();
    }
  }
  function reset(next: Draft) {
    draft.current = next;
    setInitial(next);
    setRestored(false);
    setDirty(false);
    setError('');
    setKey(crypto.randomUUID());
  }
  async function submit(values: CreateWorkFormValues) {
    if (!data || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await createFromDraft(data, values, key);
      if (!mounted.current) return;
      if (keepOpen) {
        reset({ ...draft.current, title: '', goal: '' });
      }
      created(result.work.id, keepOpen);
    } catch (err) {
      if (mounted.current) setError(err instanceof Error ? err.message : '创建失败，请重试');
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <>
      <ComposerModal name="发起工作" close={cancel}>
        {!data && error && (
          <div role="alert">
            {error}
            <Button
              onClick={() => {
                setError('');
                setRetry(retry + 1);
              }}
            >
              重试
            </Button>
          </div>
        )}
        {data?.permissions.has('work.create') && data.repos.length ? (
          <CreateWorkPage
            key={key}
            {...optionsFor(data, session)}
            inDrawer
            composer="quick"
            seed={initial}
            busy={busy}
            onSubmit={(values) => void submit(values)}
            onCancel={cancel}
            onDraftChange={(value) => setDirty(!!value)}
            quick={{
              keepOpen,
              submitError: error,
              ...(restored ? { clearRestored: () => reset(quickPreferences(session, data)) } : {}),
              savePreference,
              toggle: () => setKeepOpen(!keepOpen),
              expand,
              remember: (value) => {
                draft.current = value;
                remember?.(value);
              },
            }}
          />
        ) : data ? (
          <div className="wc-message">
            {data.permissions.has('work.create') ? (
              <>
                还没有接入仓库
                <Button variant="primary" onClick={connectRepo}>
                  去接入仓库 →
                </Button>
              </>
            ) : (
              '当前账号无发起工作权限。'
            )}
            <Button onClick={() => close(seed)}>关闭</Button>
          </div>
        ) : (
          !error && (
            <div className="wc-skeleton" role="status" aria-label="加载发起选项">
              <span />
              <span />
              <span />
              <span />
            </div>
          )
        )}
      </ComposerModal>
      {confirm && (
        <WizardLeaveDialog
          quick
          resume={() => setConfirm(false)}
          leave={(keep) => close(keep ? draft.current : undefined)}
        />
      )}
    </>
  );
}
