import { useEffect, useState } from 'react';
import { useFasrunLocale } from '@fasrun/ui';
import { messages } from './messages.js';

const periods = [
  { until: 5, text: '夜深了，记得早点休息' },
  { until: 9, text: '早上好' },
  { until: 12, text: '上午好' },
  { until: 14, text: '中午好' },
  { until: 18, text: '下午好' },
  { until: 24, text: '晚上好' },
] as const;

function currentPeriod(now: Date) {
  return periods.find((period) => now.getHours() < period.until)!;
}

export function useLocalGreeting(name?: string) {
  const locale = useFasrunLocale();
  const [period, setPeriod] = useState(() => currentPeriod(new Date()));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function update() {
      clearTimeout(timer);
      const now = new Date();
      const next = currentPeriod(now);
      setPeriod(next);
      const boundary = new Date(now);
      boundary.setHours(next.until, 0, 0, 0);
      timer = setTimeout(update, boundary.getTime() - now.getTime());
    }
    update();
    document.addEventListener('visibilitychange', update);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  const text = messages(locale)(period.text);
  if (!name) return text;
  const comma = locale === 'en' ? ', ' : '，';
  return period === periods[0] ? name + comma + text : text + comma + name;
}
