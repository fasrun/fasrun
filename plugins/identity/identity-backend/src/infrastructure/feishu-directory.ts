export interface Contact {
  email?: string;
  subject: string;
  name: string;
  department: string;
  active?: boolean;
  departmentPath?: { id: string; name: string }[];
}

interface Department {
  open_department_id: string;
  parent_department_id?: string;
  name: string;
}
interface User {
  email?: string;
  enterprise_email?: string;
  open_id: string;
  name: string;
  department_ids?: string[];
  status?: { is_frozen?: boolean; is_resigned?: boolean; is_unjoin?: boolean; is_activated?: boolean };
}
interface Page<T> {
  user_ids?: string[];
  department_ids?: string[];
  items?: T[];
  has_more?: boolean;
  page_token?: string;
}

interface FeishuResult {
  code?: number;
  error?: { permission_violations?: { subject?: string }[] };
}

const authStep = '验证应用凭证';
export class FeishuSyncError extends Error {
  constructor(
    step: string,
    advice: string,
    readonly permissionDenied = false,
    readonly suggestedScope?: string,
  ) {
    super('飞书 · ' + step + '失败。' + advice);
  }
}

// Only expose local messages, numeric status codes and contact permission identifiers.
// Vendor payloads and exception messages may contain credentials or personal data.
function rejected(step: string, status: number, result: FeishuResult | null) {
  const code =
    typeof result?.code === 'number' && Number.isSafeInteger(result.code) && result.code !== 0
      ? result.code
      : undefined;
  const suffix = '（HTTP ' + String(status) + (code !== undefined ? ' · 飞书错误码 ' + String(code) : '') + '）';
  const denied = code === 99991672 || status === 403;
  let advice: string;
  if (status === 429) advice = '请求过于频繁，请稍后重试。';
  else if (status >= 500) advice = '飞书服务暂时不可用，请稍后重试。';
  else if (!result || typeof result.code !== 'number') advice = '未收到有效的飞书响应，请检查网络代理。';
  else if (step === authStep)
    advice = '请在企业自建应用的「凭证与基础信息」中重新复制同一应用的 App ID 和 App Secret。';
  else if (denied) {
    const violations = result.error?.permission_violations;
    const scopes = Array.isArray(violations)
      ? violations
          .map((v) => v?.subject)
          .filter((s): s is string => typeof s === 'string' && /^contact:[a-z0-9_.:]{1,96}$/.test(s))
      : [];
    if (scopes.includes('contact:contact.base:readonly')) {
      return new FeishuSyncError(
        step,
        '请在「应用身份权限」搜索并开通「获取通讯录基本信息」，设置通讯录数据范围，发布并等待审批生效后重试。' + suffix,
        true,
        'contact:contact.base:readonly',
      );
    }
    const required = scopes.length ? '飞书要求的权限选项为 ' + [...new Set(scopes)].join('、') + '。' : '';
    advice =
      '请在应用的「权限管理」检查应用身份权限和通讯录数据范围。' + required + '如有变更，请发布并等待审批生效后重试。';
  } else if (status === 401) advice = '应用访问令牌无效或已过期，请重新同步。';
  else advice = '请检查应用可访问的部门和成员范围。如仍失败，请使用错误码排查。';
  return new FeishuSyncError(step, advice + suffix, denied);
}

export async function syncFeishuDirectory(
  appId: string,
  secret: string,
  onVerified: () => void = () => {},
  international = false,
) {
  const api = international ? 'https://open.larksuite.com/open-apis/' : 'https://open.feishu.cn/open-apis/';
  const signal = AbortSignal.timeout(90000);
  async function request<T>(step: string, path: string, init: RequestInit) {
    let response: Response;
    try {
      response = await fetch(api + path, { ...init, signal, redirect: 'error' });
    } catch {
      throw new FeishuSyncError(
        step,
        signal.aborted
          ? '同步超时，请稍后重试。'
          : '无法连接 ' + new URL(api).hostname + '，请检查安装机的网络和代理。',
      );
    }
    const result = (await response.json().catch(() => null)) as (T & FeishuResult) | null;
    if (!response.ok || result?.code !== 0) throw rejected(step, response.status, result);
    if (step !== authStep && (!('data' in result) || !result.data))
      throw new FeishuSyncError(step, '飞书没有返回通讯录数据。');
    return result;
  }
  const { tenant_access_token: token } = await request<{ tenant_access_token: string }>(
    authStep,
    'auth/v3/tenant_access_token/internal',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ app_id: appId, app_secret: secret }),
    },
  );
  if (!token) throw new FeishuSyncError(authStep, '飞书未返回应用访问令牌。');
  onVerified();
  const headers = { authorization: 'Bearer ' + token };
  const types = { user_id_type: 'open_id', department_id_type: 'open_department_id' };
  async function* pages<T>(step: string, path: string, params: Record<string, string> = {}) {
    const query = new URLSearchParams({ ...types, ...params, page_size: '50' });
    const seen = new Set<string>();
    while (true) {
      const { data } = await request<{ data: Page<T> }>(step, 'contact/v3/' + path + '?' + query.toString(), {
        headers,
      });
      yield data;
      if (!data.has_more) return;
      if (!data.page_token || seen.has(data.page_token))
        throw new FeishuSyncError(step, '飞书返回的分页标记无效，请重新同步。');
      seen.add(data.page_token);
      query.set('page_token', data.page_token);
    }
  }
  const roots = new Set<string>();
  const direct = new Set<string>();
  const departments = new Map<string, string>();
  const parents = new Map<string, string>();
  const contacts = new Map<string, Contact>();
  for await (const scope of pages('读取通讯录授权范围', 'scopes')) {
    for (const id of scope.department_ids ?? []) roots.add(id);
    for (const id of scope.user_ids ?? []) direct.add(id);
  }
  let warning = '';
  for (const id of roots) {
    const path = 'departments/' + encodeURIComponent(id);
    departments.set(id, '');
    if (id !== '0') {
      try {
        const { data } = await request<{ data: { department?: Department } }>(
          '读取部门名称',
          'contact/v3/' + path + '?' + new URLSearchParams(types).toString(),
          { headers },
        );
        departments.set(id, data.department?.name ?? '');
      } catch (error) {
        if (!(error instanceof FeishuSyncError && error.permissionDenied)) throw error;
      }
    }
    // A missing child-department scope must not hide directly authorized users.
    try {
      for await (const page of pages<Department>('读取子部门', path + '/children', { fetch_child: 'true' })) {
        for (const dept of page.items ?? []) {
          departments.set(dept.open_department_id, dept.name);
          parents.set(dept.open_department_id, dept.parent_department_id ?? id);
        }
      }
    } catch (error) {
      if (!(error instanceof FeishuSyncError && error.permissionDenied)) throw error;
      warning = error.message;
    }
  }
  function add(user: User, department = '', fallbackId?: string) {
    const s = user.status;
    if (!user.open_id || !user.name) return;
    const active = !(s?.is_frozen || s?.is_resigned || s?.is_unjoin || s?.is_activated === false);
    const departmentPath: { id: string; name: string }[] = [];
    let cursor = user.department_ids?.[0] ?? fallbackId;
    const visited = new Set<string>();
    while (cursor && cursor !== '0' && !visited.has(cursor)) {
      visited.add(cursor);
      const name = departments.get(cursor);
      if (name) departmentPath.unshift({ id: cursor, name });
      cursor = parents.get(cursor);
    }
    const label =
      user.department_ids
        ?.map((id) => departments.get(id))
        .filter(Boolean)
        .join('、') || department;
    contacts.set(user.open_id, {
      subject: user.open_id,
      active,
      departmentPath,
      ...(user.enterprise_email || user.email ? { email: user.enterprise_email || user.email } : {}),
      name: user.name,
      department: label,
    });
  }
  for (const [id, name] of departments) {
    try {
      for await (const page of pages<User>('读取部门成员', 'users/find_by_department', { department_id: id })) {
        for (const user of page.items ?? []) add(user, name, id);
      }
    } catch (error) {
      if (!(error instanceof FeishuSyncError && error.permissionDenied)) throw error;
      warning = error.message;
      break;
    }
  }
  const ids = [...direct].filter((id) => !contacts.has(id));
  for (let i = 0; i < ids.length; i += 50) {
    const query = new URLSearchParams(types);
    for (const id of ids.slice(i, i + 50)) query.append('user_ids', id);
    try {
      const { data } = await request<{ data: Page<User> }>(
        '读取单独授权的成员',
        'contact/v3/users/batch?' + query.toString(),
        { headers },
      );
      for (const user of data.items ?? []) if (direct.has(user.open_id)) add(user);
    } catch (error) {
      if (!(error instanceof FeishuSyncError && error.permissionDenied)) throw error;
      warning = error.message;
      break;
    }
  }
  return { people: [...contacts.values()].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN')), warning };
}
