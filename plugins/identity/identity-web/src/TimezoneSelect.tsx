import { useEffect, useMemo, useState } from 'react';
import { Select } from '@fasrun/ui';
import { cities } from './timezone-cities.js';

const common = [
  'Australia/Perth',
  'Asia/Brunei',
  'Asia/Makassar',
  'Asia/Shanghai',
  'Asia/Hong_Kong',
  'Asia/Macau',
  'Asia/Taipei',
  'Asia/Tokyo',
  'Asia/Singapore',
  'UTC',
  'Europe/London',
  'America/New_York',
  'America/Los_Angeles',
  'Europe/Paris',
  'Australia/Sydney',
];
const aliases: Record<string, string> = {
  'Asia/Shanghai': '北京、上海',
  'Asia/Brunei': '斯里巴加湾市',
  UTC: '协调世界时',
};
function supported() {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return [];
  }
}
const zones = new Set([...common, ...supported()]);
function localTime(timeZone: string, date: Date) {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'longOffset',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const offset = values.timeZoneName?.replace('GMT', 'UTC').replace('−', '-');
  return {
    offset: !offset || offset === 'UTC' ? 'UTC+00:00' : offset,
    time: values.year + '-' + values.month + '-' + values.day + ' ' + values.hour + ':' + values.minute,
  };
}

export function TimezoneSelect({
  value,
  onChange,
  organizationTimezone,
  disabled = false,
  id = 'personal-timezone',
  preview = false,
}: {
  value: string;
  onChange: (zone: string) => void;
  organizationTimezone?: string;
  disabled?: boolean;
  id?: string;
  preview?: boolean;
}) {
  const [now, tick] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => tick(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);
  const hour = Math.floor(now.getTime() / 3600000);
  const extra = value && !zones.has(value) ? value : '';
  const options = useMemo(
    () =>
      [...zones, ...(extra ? [extra] : [])]
        .map((zone) => {
          const { offset } = localTime(zone, new Date(hour * 3600000));
          const city = aliases[zone] ?? cities[zone] ?? zone.split('/').at(-1)?.replaceAll('_', ' ');
          return {
            offset: Number(offset.slice(3).replace(':', '')),
            option: (
              <option
                key={zone}
                value={zone}
                data-search={[zone, cities[zone], offset.replace(/([+-])0/, '$1')].join(' ')}
              >
                {'(' + offset + ') ' + city}
              </option>
            ),
          };
        })
        .sort((a, b) => a.offset - b.offset)
        .map(({ option }) => option),
    [extra, hour],
  );
  const selected = localTime(value || organizationTimezone || 'UTC', now);
  return (
    <>
      <Select
        searchable
        className="timezone-select"
        id={id}
        aria-label={preview ? '组织时区' : '时区'}
        value={value}
        disabled={disabled}
        onValueChange={onChange}
      >
        {organizationTimezone && <option value="">{'跟随组织默认（当前：' + organizationTimezone + '）'}</option>}
        {options}
      </Select>
      {preview && (
        <p>
          当前组织时间实时预览 {selected.time} ({selected.offset})
        </p>
      )}
    </>
  );
}
