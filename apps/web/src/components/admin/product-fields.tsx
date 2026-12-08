'use client';

import {
  COMPLETENESS_LABELS,
  PRODUCT_RELATION_LABELS,
  type AdminProductRow,
  type Completeness,
  type Paged,
  type ProductRelationKind,
} from '@bb/shared';
import { X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Field';
import type { FieldErrors } from '@/lib/forms';
import { SortableList } from './SortableList';
import { useAdminData } from './ui';

export interface SpecDraft {
  key: string;
  label: string;
  value: string;
}

let specSeq = 0;
export const newSpec = (label = '', value = ''): SpecDraft => ({
  key: `s${String((specSeq += 1))}`,
  label,
  value,
});

/** Label-and-value rows shown under "specifications" on the product page. */
export function SpecsField({
  specs,
  onChange,
  errors,
}: {
  specs: SpecDraft[];
  onChange: (s: SpecDraft[]) => void;
  errors: FieldErrors;
}) {
  const set = (key: string, patch: Partial<SpecDraft>) => {
    onChange(specs.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  };
  return (
    <section
      aria-labelledby="specs-title"
      className="flex flex-col gap-3 rounded-[18px] border border-line p-4"
    >
      <h2 id="specs-title" className="m-0 text-[16px] font-medium">
        specifications
      </h2>
      <p className="muted m-0 text-[13px]">
        Optional facts such as material or size, shown as a list on the product page.
      </p>
      {specs.map((s, i) => (
        <div key={s.key} className="grid items-start gap-2 sm:grid-cols-[1fr_2fr_auto]">
          <Input
            id={`spec-label-${s.key}`}
            label={`detail ${String(i + 1)} name`}
            value={s.label}
            maxLength={40}
            error={errors[`specs.${String(i)}.label`]}
            onChange={(e) => {
              set(s.key, { label: e.target.value });
            }}
          />
          <Input
            id={`spec-value-${s.key}`}
            label={`detail ${String(i + 1)} value`}
            value={s.value}
            maxLength={200}
            error={errors[`specs.${String(i)}.value`]}
            onChange={(e) => {
              set(s.key, { value: e.target.value });
            }}
          />
          <button
            type="button"
            className="ico mt-6 size-11"
            aria-label={`Remove detail ${String(i + 1)}`}
            onClick={() => {
              onChange(specs.filter((x) => x.key !== s.key));
            }}
          >
            <X aria-hidden size={16} strokeWidth={1.6} />
          </button>
        </div>
      ))}
      {specs.length < 20 ? (
        <Button
          type="button"
          variant="line"
          size="sm"
          className="self-start"
          onClick={() => {
            onChange([...specs, newSpec()]);
          }}
        >
          add a detail
        </Button>
      ) : null}
    </section>
  );
}

const RELATION_MAX: Record<ProductRelationKind, number> = { related: 8, complete_set: 2 };

/** Hand-picked products for one slot on the product page, in order. */
function RelationPicker({
  kind,
  ids,
  names,
  selfId,
  onChange,
  onAdd,
  error,
}: {
  kind: ProductRelationKind;
  ids: string[];
  names: Record<string, string>;
  selfId: string | null;
  onChange: (ids: string[]) => void;
  onAdd: (id: string, name: string) => void;
  error: string | undefined;
}) {
  const [q, setQ] = useState('');
  const term = q.trim();
  const found = useAdminData<Paged<AdminProductRow>>(
    term.length > 1 ? `/admin/products?limit=8&q=${encodeURIComponent(term)}` : null,
  );
  const options = (found.data?.items ?? []).filter((p) => p.id !== selfId && !ids.includes(p.id));
  const label = PRODUCT_RELATION_LABELS[kind];
  const full = ids.length >= RELATION_MAX[kind];
  const nameOf = (id: string) => names[id] ?? 'a removed product';
  return (
    <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
      <legend className="field-label p-0">
        {label} (up to {RELATION_MAX[kind]})
      </legend>
      {ids.length ? (
        <SortableList
          ariaLabel={`Picked for ${label}`}
          items={ids}
          idOf={(id) => id}
          labelOf={nameOf}
          onChange={onChange}
          renderItem={(id) => (
            <span className="flex items-center justify-between gap-2 text-[14px]">
              {nameOf(id)}
              <button
                type="button"
                className="ico size-11 shrink-0"
                aria-label={`Remove ${nameOf(id)} from ${label}`}
                onClick={() => {
                  onChange(ids.filter((x) => x !== id));
                }}
              >
                <X aria-hidden size={14} strokeWidth={1.6} />
              </button>
            </span>
          )}
        />
      ) : (
        <p className="m-0 text-[13px] text-cocoa-700">The shop picks these automatically.</p>
      )}
      {error ? <p className="field-error m-0">{error}</p> : null}
      {full ? null : (
        <>
          <Input
            id={`rel-${kind}`}
            label={`add to ${label} (type a name or SKU)`}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
            }}
          />
          {term.length > 1 && options.length ? (
            <ul className="m-0 flex list-none flex-col p-0">
              {options.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    className="min-h-11 w-full rounded-[10px] border-0 bg-transparent px-3 text-left text-[14px] hover:bg-blush"
                    onClick={() => {
                      onAdd(p.id, p.name);
                      setQ('');
                    }}
                  >
                    + {p.name}
                    {p.status === 'active' ? '' : ` (${p.status}, not shown until live)`}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}
    </fieldset>
  );
}

export function RelationsField({
  value,
  names,
  selfId,
  onChange,
  errors,
}: {
  value: Record<ProductRelationKind, string[]>;
  names: Record<string, string>;
  selfId: string | null;
  onChange: (v: Record<ProductRelationKind, string[]>, names: Record<string, string>) => void;
  errors: FieldErrors;
}) {
  const kinds: ProductRelationKind[] = ['related', 'complete_set'];
  return (
    <section
      aria-labelledby="relations-title"
      className="flex flex-col gap-4 rounded-[18px] border border-line p-4"
    >
      <h2 id="relations-title" className="m-0 text-[16px] font-medium">
        recommended with it
      </h2>
      <p className="muted m-0 text-[13px]">
        Leave a slot empty and the shop fills it from the same category or matching tags. Products
        that aren’t live are skipped.
      </p>
      {errors.relations ? <p className="field-error m-0">{errors.relations}</p> : null}
      {kinds.map((kind) => (
        <RelationPicker
          key={kind}
          kind={kind}
          ids={value[kind]}
          names={names}
          selfId={selfId}
          error={errors[`relations.${kind}`]}
          onChange={(ids) => {
            onChange({ ...value, [kind]: ids }, names);
          }}
          onAdd={(id, name) => {
            onChange({ ...value, [kind]: [...value[kind], id] }, { ...names, [id]: name });
          }}
        />
      ))}
    </section>
  );
}

/** How ready a product is for the shop, and what's left to do. */
export function CompletenessPanel({ completeness }: { completeness: Completeness }) {
  const { score, missing } = completeness;
  return (
    <section
      aria-labelledby="complete-title"
      className="flex flex-col gap-2 rounded-[18px] bg-blush p-4"
    >
      <h2 id="complete-title" className="m-0 text-[16px] font-medium">
        completeness: {score}%
      </h2>
      <div
        role="meter"
        aria-labelledby="complete-title"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={score}
        className="h-2 overflow-hidden rounded-full bg-paper"
      >
        <div
          className="h-full origin-left bg-sage"
          style={{ transform: `scaleX(${String(score / 100)})` }}
        />
      </div>
      {missing.length ? (
        <>
          <p className="m-0 text-[13px] text-cocoa-700">Still to add (as last saved):</p>
          <ul className="m-0 list-disc pl-5 text-[13px] text-ink">
            {missing.map((m) => (
              <li key={m}>{COMPLETENESS_LABELS[m]}</li>
            ))}
          </ul>
        </>
      ) : (
        <p className="m-0 text-[13px] text-sage">Everything’s in place.</p>
      )}
    </section>
  );
}
