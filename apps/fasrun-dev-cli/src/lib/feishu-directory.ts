export interface Contact {
  subject: string;
  name: string;
  department: string;
}

interface Department {
  open_department_id: string;
  name: string;
}
interface User {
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

export async function syncFeishuDirectory(appId: string, secret: string): Promise<Contact[]> {
  const api = 'https://open.feishu.cn/open-apis/';
  const signal = AbortSignal.timeout(90000);
  async function request<T>(path: string, init: RequestInit) {
    const res = await fetch(api + path, { ...init, signal, redirect: 'error' });
    if (!res.ok) throw new Error('Feishu request rejected');
    const result = (await res.json()) as T & { code: number };
    if (result.code !== 0) throw new Error('Feishu authorization failed');
    return result;
  }
  const { tenant_access_token: token } = await request<{ tenant_access_token: string }>(
    'auth/v3/tenant_access_token/internal',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ app_id: appId, app_secret: secret }),
    },
  );
  if (!token) throw new Error('Missing tenant access');
  const headers = { authorization: 'Bearer ' + token };
  const types = { user_id_type: 'open_id', department_id_type: 'open_department_id' };
  async function* pages<T>(path: string, params: Record<string, string> = {}) {
    const query = new URLSearchParams({ ...types, ...params, page_size: '50' });
    const seen = new Set<string>();
    while (true) {
      const { data } = await request<{ data: Page<T> }>('contact/v3/' + path + '?' + query.toString(), { headers });
      yield data;
      if (!data.has_more) return;
      if (!data.page_token || seen.has(data.page_token)) throw new Error('Invalid directory cursor');
      seen.add(data.page_token);
      query.set('page_token', data.page_token);
    }
  }
  const roots = new Set<string>();
  const direct = new Set<string>();
  const departments = new Map<string, string>();
  const contacts = new Map<string, Contact>();
  for await (const scope of pages('scopes')) {
    for (const id of scope.department_ids ?? []) roots.add(id);
    for (const id of scope.user_ids ?? []) direct.add(id);
  }
  for (const id of roots) {
    const path = 'departments/' + encodeURIComponent(id);
    if (id === '0') departments.set(id, '');
    else {
      const { data } = await request<{ data: { department: Department } }>(
        'contact/v3/' + path + '?' + new URLSearchParams(types).toString(),
        { headers },
      );
      departments.set(id, data.department.name);
    }
    for await (const page of pages<Department>(path + '/children', { fetch_child: 'true' })) {
      for (const dept of page.items ?? []) departments.set(dept.open_department_id, dept.name);
    }
  }
  function add(user: User, department = '') {
    const s = user.status;
    if (!user.open_id || !user.name || s?.is_frozen || s?.is_resigned || s?.is_unjoin || s?.is_activated === false)
      return;
    const label =
      user.department_ids
        ?.map((id) => departments.get(id))
        .filter(Boolean)
        .join('、') || department;
    contacts.set(user.open_id, { subject: user.open_id, name: user.name, department: label });
  }
  for (const [id, name] of departments) {
    for await (const page of pages<User>('users/find_by_department', { department_id: id })) {
      for (const user of page.items ?? []) add(user, name);
    }
  }
  const ids = [...direct].filter((id) => !contacts.has(id));
  for (let i = 0; i < ids.length; i += 50) {
    const query = new URLSearchParams(types);
    for (const id of ids.slice(i, i + 50)) query.append('user_ids', id);
    const { data } = await request<{ data: Page<User> }>('contact/v3/users/batch?' + query.toString(), { headers });
    for (const user of data.items ?? []) if (direct.has(user.open_id)) add(user);
  }
  return [...contacts.values()].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
}
