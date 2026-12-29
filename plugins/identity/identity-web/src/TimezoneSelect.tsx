import { useEffect, useMemo, useState } from 'react';
import { Select } from '@fasrun/ui';

const common: Record<string, string> = {
  'Asia/Shanghai': '北京 / 上海',
  'Asia/Hong_Kong': '香港',
  'Asia/Taipei': '台北',
  'Asia/Tokyo': '东京',
  'Asia/Singapore': '新加坡',
  UTC: '协调世界时',
  'Europe/London': '伦敦',
  'America/New_York': '纽约',
  'America/Los_Angeles': '洛杉矶',
  'Europe/Paris': '巴黎',
  'Australia/Sydney': '悉尼',
};
function supported() {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return [];
  }
}
const zones = new Set([...Object.keys(common), ...supported()]);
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
      [...zones, ...(extra ? [extra] : [])].map((zone) => {
        const { offset } = localTime(zone, new Date(hour * 3600000));
        return (
          <option key={zone} value={zone} data-search={offset.replace(/([+-])0/, '$1')}>
            {'(' + offset + ') ' + zone + (common[zone] ? ' · ' + common[zone] : '')}
          </option>
        );
      }),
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
