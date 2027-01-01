import type { FeishuInteractiveCard, FeishuNotificationCardItem } from '@fasrun/plugin-connect-common';

type Element = Record<string, unknown>;
const plain = (content: string) => ({ tag: 'plain_text', content });
const markdown = (content: string) => ({ tag: 'markdown', content });
const grey = (content: string) => "<font color='grey'>" + escapeText(content) + '</font>';
const divider = { tag: 'hr' };
const footerNote = (text: string) => ({ ...markdown(grey(text)), text_size: 'notation' });

// Escape data before adding the card's own Markdown, including mentions and link syntax.
function escapeText(text: string) {
  return text.replace(/[&<>*~\x60[\]\\]/g, (ch) => '&#' + ch.charCodeAt(0) + ';');
}

function destination(url?: string, allowHome = false) {
  if (!url || !/^https?:\/\//i.test(url) || !URL.canParse(url)) return;
  const { pathname, search, hash, username, password } = new URL(url);
  if (username || password || (!allowHome && pathname === '/' && !search && !hash)) return;
  return url;
}

function link(label: string, url: string, type: 'primary_filled' | 'default', small = false) {
  return {
    tag: 'button',
    text: plain(label),
    type,
    ...(small ? { size: 'small' } : {}),
    behaviors: [{ type: 'open_url', default_url: url }],
  };
}

function column(element: Element, weight?: number) {
  return {
    tag: 'column',
    ...(weight ? { width: 'weighted', weight } : { width: 'auto' }),
    vertical_align: 'center',
    elements: [element],
  };
}

function columns(items: Element[]) {
  return { tag: 'column_set', flex_mode: 'none', columns: items };
}

function metadata(card: FeishuInteractiveCard, elements: Element[]) {
  const meta = card.meta?.filter((field) => field.label && field.value).slice(0, 4) ?? [];
  for (let i = 0; i < meta.length; i += 2) {
    elements.push(
      columns(
        meta.slice(i, i + 2).map((field) => column(markdown(grey(field.label) + '\n' + escapeText(field.value)), 1)),
      ),
    );
  }
}

function digest(items: readonly FeishuNotificationCardItem[], elements: Element[], notificationsUrl?: string) {
  const sameTitle = items.every((item) => item.title === items[0]?.title);
  for (const item of items.slice(0, 5)) {
    if (elements.length) elements.push(divider);
    const text = sameTitle
      ? '**' + escapeText(item.summary || item.title) + '**'
      : '**' + escapeText(item.title) + '**\n' + grey(item.summary);
    const row = [column(markdown(text), 4)];
    const url = destination(item.actionUrl);
    if (url) row.push(column(link('查看', url, 'default', true)));
    elements.push(columns(row));
  }
  if (items.length > 5) {
    elements.push(divider, markdown(grey('其余 ' + (items.length - 5) + ' 条请前往工作台查看')));
    const base = destination(notificationsUrl) ?? items.find((item) => destination(item.actionUrl))?.actionUrl;
    if (base) elements.push(link('查看全部通知', new URL('/notifications', base).href, 'primary_filled'));
  }
}

function decision(card: FeishuInteractiveCard, elements: Element[]) {
  const { body } = card;
  elements.push(markdown('**阻塞原因**\n' + escapeText(body.summary)));
  if (body.recommendation) elements.push(divider, markdown('**推荐说明**\n' + escapeText(body.recommendation)));
  metadata(card, elements);
  if (body.resolvedBanner) elements.push(divider, markdown(escapeText(body.resolvedBanner)));
  const buttons = [];
  if (!card.metadata.resolved && !body.resolvedBanner) {
    for (const action of body.actions) {
      const button = {
        tag: 'button',
        text: plain(action.label),
        type: action.primary ? 'primary_filled' : 'default',
        behaviors: [{ type: 'callback', value: action.value }],
      };
      if (action.actionType === 'answer') {
        elements.push(divider, {
          tag: 'form',
          name: 'clarification',
          elements: [
            { tag: 'input', name: 'answer', required: true, placeholder: plain('请输入澄清回答') },
            { ...button, name: 'submit_answer', form_action_type: 'submit' },
          ],
        });
      } else buttons.push(column(button));
    }
  }
  const url = destination(body.workbenchUrl);
  if (url) buttons.push(column(link(body.actionLabel ?? '前往工作台', url, 'default')));
  if (buttons.length) {
    elements.push(divider);
    if (body.actionFooterNote && url && !card.metadata.resolved) elements.push(footerNote(body.actionFooterNote));
    elements.push(columns(buttons));
  }
}

/** Serialize only public Card JSON 2.0 fields. Read-only Q&A cards have no decision or notification items. */
export function serializeFeishuOpenPlatformCard(card: FeishuInteractiveCard) {
  const { body, header } = card;
  const elements: Element[] = [];
  if (body.items && body.items.length > 1) {
    if (body.summary) elements.push(markdown(escapeText(body.summary)));
    digest(body.items, elements, body.workbenchUrl);
  } else if (card.metadata.todoId || body.actions.length || body.resolvedBanner) decision(card, elements);
  else {
    const item = body.items?.[0];
    elements.push(markdown(escapeText(body.summary || header.title)));
    metadata(card, elements);
    if (body.sources?.length) {
      for (const { label, url, summary } of body.sources.slice(0, 5)) {
        if (!destination(url, true)) continue;
        const href = new URL(url).href.replace(/[()<>[\]\\]/g, (c) => '%' + c.charCodeAt(0).toString(16));
        const title = escapeText(label.replace(/\s+/g, ' ').trim() || '工作台');
        elements.push(markdown('[' + title + '](' + href + ')' + (summary ? '\n' + grey(summary) : '')));
      }
      if (body.remainingCount)
        elements.push(markdown(grey('其余 ' + String(body.remainingCount) + ' 条请前往工作台查看')));
    }
    const url = destination(item?.actionUrl ?? body.workbenchUrl, !!body.sources);
    if (url)
      elements.push(
        divider,
        link(item?.actionLabel ?? body.actionLabel ?? (item ? '查看详情' : '前往工作台'), url, 'primary_filled'),
      );
  }
  if (card.footerNote) elements.push(footerNote(card.footerNote));
  const tags = card.tags?.slice(0, 2).map(({ text, color }) => ({ tag: 'text_tag', text: plain(text), color }));
  return {
    schema: '2.0',
    config: { update_multi: true, width_mode: 'fill' },
    header: {
      title: plain(header.title),
      template: body.resolvedBanner ? 'green' : header.template,
      ...(card.subtitle ? { subtitle: plain(card.subtitle) } : {}),
      ...(tags?.length ? { text_tag_list: tags } : {}),
    },
    body: { elements },
  };
}
