import { FASRUN_LIGHT_TOKENS, FASRUN_DARK_TOKENS } from '@fasrun/ui';
import { useEffect, useLayoutEffect, useState } from 'react';
import { watermarkText, type Watermark } from '@fasrun/plugin-identity-common';

function tile(text: string, color: string) {
  const width = Math.min(840, Math.max(320, Array.from(text).length * 10 + 60));
  const height = Math.max(160, Math.round(width * 0.38));
  const size = width + 'px ' + height + 'px';
  const canvas = document.createElement('canvas');
  const scale = window.devicePixelRatio || 1;
  canvas.width = width * scale;
  canvas.height = height * scale;
  try {
    const ctx = typeof CanvasRenderingContext2D === 'undefined' ? null : canvas.getContext('2d');
    if (ctx) {
      ctx.scale(scale, scale);
      ctx.translate(width / 2, height / 2);
      ctx.rotate(-Math.PI / 9);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = color;
      ctx.font = '13px sans-serif';
      ctx.fillText(text, 0, 0, width - 12);
      return { size, url: canvas.toDataURL('image/png') };
    }
  } catch {
    /* Some privacy settings disable canvas export. */
  }
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  const label = document.createElementNS(svg.namespaceURI, 'text');
  label.setAttribute('transform', 'translate(' + width / 2 + ' ' + height / 2 + ') rotate(-20)');
  label.setAttribute('text-anchor', 'middle');
  label.setAttribute('fill', color);
  label.setAttribute('font-size', '13');
  label.textContent = text;
  svg.append(label);
  return {
    size,
    url:
      'data:image/svg+xml,' +
      encodeURIComponent(new XMLSerializer().serializeToString(svg)).replaceAll('(', '%28').replaceAll(')', '%29'),
  };
}

export function ScreenWatermark({
  mark,
  name,
  email,
  timezone,
  dark,
}: {
  mark: Watermark;
  name: string;
  email: string;
  timezone: string;
  dark: boolean;
}) {
  const [now, tick] = useState(() => new Date());
  useEffect(() => {
    if (!mark.timestamp) return;
    const timer = setTimeout(() => tick(new Date()), 60000 - (Date.now() % 60000));
    return () => clearTimeout(timer);
  }, [mark.timestamp, now]);
  const text = watermarkText(
    mark,
    name,
    email,
    mark.timestamp ? now.toLocaleString('sv-SE', { timeZone: timezone }).slice(0, 16) : undefined,
  );
  useLayoutEffect(() => {
    const parent = document.body;
    const node = document.createElement('div');
    const root = document.querySelector(
      dark ? '[data-fasrun-theme-root][data-theme=dark]' : '[data-fasrun-theme-root][data-theme=light]',
    );
    const key = '--fasrun-color-text-primary';
    const ink = root && getComputedStyle(root).getPropertyValue(key).trim();
    const image = tile(text, ink || (dark ? FASRUN_DARK_TOKENS : FASRUN_LIGHT_TOKENS)[key]!);
    const expected =
      'position:fixed;inset:0;pointer-events:none;user-select:none;display:block;visibility:visible;z-index:9999;opacity:' +
      Math.min(50, Math.max(1, mark.opacity)) / 100 +
      ';background-image:url("' +
      image.url +
      '");background-size:' +
      image.size +
      ';background-repeat:repeat;';
    const observer = new MutationObserver((records) => {
      if (node.parentNode !== parent || records.some((r) => r.target === node)) restore();
    });
    function restore() {
      observer.disconnect();
      node.removeAttribute('hidden');
      node.className = 'org-screen-watermark';
      node.setAttribute('aria-hidden', 'true');
      node.style.cssText = expected;
      if (node.parentNode !== parent) parent.appendChild(node);
      observer.observe(parent, { childList: true });
      observer.observe(node, { attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
    }
    restore();
    return () => {
      observer.disconnect();
      node.remove();
    };
  }, [text, mark.opacity, dark]);
  return null;
}
