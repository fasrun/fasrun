import {
  Fragment,
  cloneElement,
  createContext,
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type CSSProperties,
  type FormEvent,
} from 'react';
import { FormLabel } from './FormLabel.js';
import type { InputRule } from './Input.js';

export type FormValues = Record<string, unknown>;
type Trigger = 'onBlur' | 'onChange' | false;
type ErrorField = { name: string; errors: string[] };
export interface FormInstance {
  getFieldsValue: () => FormValues;
  getFieldValue: (name: string) => unknown;
  setFieldsValue: (values: FormValues) => void;
  resetFields: () => void;
  submit: () => void;
}
export interface FormProps {
  name?: string;
  layout?: 'vertical' | 'horizontal' | 'inline';
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  form?: FormInstance;
  disabled?: boolean;
  initialValues?: FormValues;
  validateTrigger?: Trigger;
  requiredMark?: true | 'optional';
  onFinish?: (values: FormValues) => void;
  onFinishFailed?: (result: { values: FormValues; errorFields: ErrorField[] }) => void;
  onValuesChange?: (change: FormValues, values: FormValues) => void;
}
export interface FormItemProps {
  label?: ReactNode;
  name?: string;
  required?: boolean;
  rules?: readonly InputRule[];
  validateTrigger?: Trigger;
  valuePropName?: 'value' | 'checked';
  help?: string;
  children: ReactElement;
  className?: string;
}
export interface FormFieldContextValue {
  id: string;
  name: string;
  status: 'error' | undefined;
  disabled: boolean;
  required: boolean;
}
const FieldContext = createContext<FormFieldContextValue | undefined>(undefined);
export function useFormFieldContext() {
  return useContext(FieldContext);
}
type Fields = Map<string, readonly InputRule[]>;
const Context = createContext<{
  id: string;
  values: FormValues;
  fields: Fields;
  trigger: Trigger;
  disabled: boolean;
  optional: boolean;
  errors: Record<string, string>;
  change: (key: string, v: unknown, check: boolean) => void;
  validate: (key: string) => void;
  form: FormInstance;
} | null>(null);
function useForm(): [FormInstance] {
  const [form] = useState<FormInstance>(() => ({
    getFieldsValue: () => ({}),
    getFieldValue: () => undefined,
    setFieldsValue() {},
    resetFields() {},
    submit() {},
  }));
  return [form];
}
function useFormInstance() {
  const ctx = useContext(Context);
  if (!ctx) throw new Error('Form.Item requires Form');
  return ctx.form;
}
function FormRoot({
  name,
  layout = 'vertical',
  className,
  style,
  children,
  disabled,
  form,
  initialValues = {},
  onFinish,
  onFinishFailed,
  onValuesChange,
  requiredMark,
  validateTrigger = 'onBlur',
}: FormProps) {
  const uid = useId(),
    ref = useRef<HTMLFormElement>(null);
  const [local] = useForm(),
    instance = form ?? local;
  const initial = useRef(initialValues),
    [values, setValues] = useState(initial.current);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const fields = useRef<Fields>(new Map());
  const latest = useRef(values),
    revision = useRef(0);
  function set(next: FormValues) {
    latest.current = next;
    setValues(next);
    revision.current++;
  }
  function reset() {
    set(initial.current);
    setErrors({});
  }
  Object.assign(instance, {
    getFieldsValue: () => ({ ...latest.current }),
    getFieldValue: (key: string) => latest.current[key],
    setFieldsValue: (next: FormValues) => {
      set({ ...latest.current, ...next });
      setErrors({});
    },
    resetFields: reset,
    submit: () => ref.current?.requestSubmit(),
  });
  async function check(key: string) {
    const raw = latest.current[key];
    const text =
      typeof raw === 'string'
        ? raw.trim()
        : typeof raw === 'number' || typeof raw === 'boolean' || typeof raw === 'bigint'
          ? String(raw)
          : raw == null || (Array.isArray(raw) && raw.length === 0)
            ? ''
            : JSON.stringify(raw);
    for (const r of fields.current.get(key) ?? []) {
      if (!text || raw === false) {
        if (r.required) return r.message;
        continue;
      }
      if (
        (r.min != null && text.length < r.min) ||
        (r.max != null && text.length > r.max) ||
        (r.pattern && !new RegExp(r.pattern).test(text))
      )
        return r.message;
      if (r.validator)
        try {
          if (!(await r.validator(text))) return r.message;
        } catch {
          return r.message;
        }
    }
    return '';
  }
  async function validate(key: string) {
    const v = latest.current[key],
      message = await check(key);
    if (v === latest.current[key]) setErrors((old) => ({ ...old, [key]: message }));
  }
  function change(key: string, v: unknown, verify: boolean) {
    const next = { ...latest.current, [key]: v };
    set(next);
    setErrors((old) => ({ ...old, [key]: '' }));
    onValuesChange?.({ [key]: v }, next);
    if (verify) void validate(key);
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (disabled) return;
    const rev = revision.current;
    const entries = await Promise.all([...fields.current.keys()].map(async (k) => [k, await check(k)] as const));
    if (rev !== revision.current) return;
    setErrors(Object.fromEntries(entries));
    const errorFields = entries.filter(([, msg]) => msg).map(([name, msg]) => ({ name, errors: [msg] }));
    if (errorFields.length) onFinishFailed?.({ values, errorFields });
    else onFinish?.(values);
  }
  return (
    <Context.Provider
      value={{
        id: name ?? uid,
        form: instance,
        values,
        fields: fields.current,
        trigger: validateTrigger,
        disabled: !!disabled,
        optional: requiredMark === 'optional',
        errors,
        change,
        validate: (key) => void validate(key),
      }}
    >
      <form
        ref={ref}
        className={['fr-form', className].filter(Boolean).join(' ')}
        data-layout={layout}
        style={style}
        onSubmit={(e) => void submit(e)}
        onReset={reset}
        noValidate
      >
        <fieldset disabled={disabled}>{children}</fieldset>
      </form>
    </Context.Provider>
  );
}
function Item({
  name,
  label,
  required,
  rules,
  valuePropName = 'value',
  children,
  validateTrigger,
  help,
  className,
}: FormItemProps) {
  const ctx = useContext(Context);
  const fields = ctx?.fields;
  const must = required || !!rules?.some((r) => r.required);
  useLayoutEffect(() => {
    if (!name || !fields) return;
    fields.set(name, required ? [...(rules ?? []), { required: true, message: '此项为必填项' }] : (rules ?? []));
    return () => {
      fields.delete(name);
    };
  }, [name, fields, required, rules]);
  if (!ctx || !name) return children;
  const id = ctx.id + '-' + name,
    error = ctx.errors[name],
    trigger = validateTrigger ?? ctx.trigger;
  const control = children as ReactElement<
    Record<string, unknown> & { onChange?: (v: unknown) => void; onBlur?: (e: unknown) => void }
  >;
  const wrapper =
    control.type === Fragment ||
    (typeof control.type === 'string' && !['input', 'select', 'textarea', 'button'].includes(control.type));
  return (
    <div className={['fr-form-item', className].filter(Boolean).join(' ')}>
      {label != null && (
        <FormLabel htmlFor={id} required={must} optional={ctx.optional && !must}>
          {label}
        </FormLabel>
      )}
      <div
        onChange={
          wrapper
            ? (e) => {
                const field = e.target as HTMLInputElement;
                if (field.name === name) ctx.change(name, field[valuePropName], trigger === 'onChange');
              }
            : undefined
        }
        onBlur={wrapper && trigger === 'onBlur' ? () => ctx.validate(name) : undefined}
      >
        <FieldContext.Provider
          value={{
            id,
            name,
            required: must,
            disabled: ctx.disabled || control.props['disabled'] === true,
            status: error ? 'error' : undefined,
          }}
        >
          {wrapper
            ? control
            : cloneElement(control, {
                id,
                name,
                [valuePropName]: ctx.values[name] ?? (valuePropName === 'checked' ? false : ''),
                'aria-required': must,
                'aria-invalid': !!error,
                'aria-describedby': error || help ? id + '-help' : undefined,
                onChange: (e: unknown) => {
                  const v =
                    e && typeof e === 'object' && 'target' in e ? (e.target as HTMLInputElement)[valuePropName] : e;
                  ctx.change(name, v, trigger === 'onChange');
                  control.props.onChange?.(e);
                },
                onBlur: (e: unknown) => {
                  if (trigger === 'onBlur') ctx.validate(name);
                  control.props.onBlur?.(e);
                },
              })}
        </FieldContext.Provider>
        {(error || help) && (
          <small className={error ? 'fr-error' : undefined} id={id + '-help'} role={error ? 'alert' : undefined}>
            {error || help}
          </small>
        )}
      </div>
    </div>
  );
}
export const Form = Object.assign(FormRoot, { Item, useForm, useFormInstance, useFormFieldContext });
