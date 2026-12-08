'use client';

import {
  freeSectionId,
  MAX_SECTIONS,
  newSection,
  SECTION_DEVICE_LABELS,
  SECTION_DEVICES,
  SECTION_GROUP_LABELS,
  SECTION_GROUPS,
  SECTION_INFO,
  SECTION_SPACING,
  SECTION_SPACING_LABELS,
  SECTION_TYPES,
  type SectionInstance,
  type SectionType,
} from '@bb/shared';
import { ArrowLeft, Copy, Eye, EyeOff, Plus, Smartphone, Monitor, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Overlay';
import { Switch } from '@/components/ui/Switch';
import { cn } from '@/lib/cn';
import type { PreviewTarget } from '@/lib/preview-protocol';
import { useMediaQuery } from '@/lib/use-media-query';
import { SortableList } from '../SortableList';
import { fieldId, Row, ScopedDraft, SelectField, useDraft } from './fields';
import { LivePreview } from './LivePreview';
import { SECTION_EDITORS } from './SectionEditors';

/** The sections in a draft (anything else reads as an empty page). */
export function sectionsOf(raw: unknown): SectionInstance[] {
  return Array.isArray(raw) ? (raw as SectionInstance[]) : [];
}

/** "split banner: the new edit", so two sections of one type can be told apart. */
export function sectionName(s: SectionInstance): string {
  const label = SECTION_INFO[s.type].label;
  const props = s.props as { heading?: { before: string; script: string; after: string } };
  const words = props.heading
    ? [props.heading.before, props.heading.script, props.heading.after]
        .filter((w) => w.trim())
        .join(' ')
    : '';
  return words ? `${label}: ${words}` : label;
}

/** The index of the first section with an error ("sections.3.props.heading" is 3). */
export function firstErrorSection(paths: readonly string[]): number | null {
  let first: number | null = null;
  for (const p of paths) {
    const m = /^sections\.(\d+)/.exec(p);
    if (m?.[1] === undefined) continue;
    const n = Number(m[1]);
    if (first === null || n < first) first = n;
  }
  return first;
}

/** How many more sections of `type` the page can take (0 = none). */
export function roomFor(
  sections: readonly SectionInstance[],
  type: SectionType,
  maxSections = MAX_SECTIONS,
): number {
  if (sections.length >= maxSections) return 0;
  const used = sections.filter((s) => s.type === type).length;
  return Math.max(0, SECTION_INFO[type].max - used);
}

/** A copy of a section with a fresh id, placed right after it. */
export function duplicateSection(
  sections: readonly SectionInstance[],
  index: number,
): SectionInstance[] {
  const s = sections[index];
  if (!s) return [...sections];
  const copy = {
    ...structuredClone(s),
    id: freeSectionId(s.type, sections),
  };
  return [...sections.slice(0, index + 1), copy, ...sections.slice(index + 1)];
}

/**
 * A page builder (the home page, a collection's landing): the sections in order (drag, or the up
 * and down buttons), each one shown or hidden, a form for the one picked and a live preview of
 * the real page. On phones the list, the form and the preview take turns.
 */
export function PageBuilder({
  target = { kind: 'home' },
  types = SECTION_TYPES,
  maxSections = MAX_SECTIONS,
  listLabel = 'Home page sections in order',
}: {
  target?: PreviewTarget;
  types?: readonly SectionType[];
  maxSections?: number;
  listLabel?: string;
}) {
  const d = useDraft();
  const sections = sectionsOf(d.get('sections'));
  const [selected, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [said, setSaid] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  // From 1280 px the preview sits between the list and the form; below, it opens on its own.
  const wide = useMediaQuery('(min-width: 1280px)');
  const sidePreview = previewOpen && wide;

  // After a failed save, open the first section with a problem.
  const errorKey = d.errorPaths.join('|');
  const [seenErrors, setSeenErrors] = useState(errorKey);
  if (seenErrors !== errorKey) {
    setSeenErrors(errorKey);
    const i = firstErrorSection(d.errorPaths);
    const s = i === null ? undefined : sections[i];
    if (s) setSelected(s.id);
  }

  const index = sections.findIndex((s) => s.id === selected);
  const current = index >= 0 ? sections[index] : undefined;
  const setSections = (next: SectionInstance[]) => {
    d.set('sections', next);
  };

  const add = (type: SectionType) => {
    const s = newSection(type, freeSectionId(type, sections));
    // Right after the open section, else at the end.
    const at = index >= 0 ? index + 1 : sections.length;
    setSections([...sections.slice(0, at), s, ...sections.slice(at)]);
    setSelected(s.id);
    setAdding(false);
    setSaid(`Added ${SECTION_INFO[type].label} at position ${String(at + 1)}.`);
  };

  const remove = (i: number) => {
    const s = sections[i];
    if (!s) return;
    setSections(sections.filter((_, k) => k !== i));
    setSelected(null);
    setSaid(`Removed ${sectionName(s)}. Undo brings it back.`);
  };

  const duplicate = (i: number) => {
    const next = duplicateSection(sections, i);
    setSections(next);
    const copy = next[i + 1];
    if (copy) {
      setSelected(copy.id);
      setSaid(`Copied ${sectionName(copy)}.`);
    }
  };

  const errorIn = (i: number) =>
    d.errorPaths.some(
      (p) => p === `sections.${String(i)}` || p.startsWith(`sections.${String(i)}.`),
    );

  const preview = (height: string) => (
    <LivePreview
      target={target}
      draft={d.get('')}
      selected={selected}
      height={height}
      initialWidth={wide ? 'computer' : 'phone'}
      onSelect={(id) => {
        setSelected(id);
        if (!wide) setPreviewOpen(false);
      }}
    />
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Button
          variant="line"
          size="sm"
          aria-pressed={previewOpen}
          onClick={() => {
            setPreviewOpen((v) => !v);
          }}
        >
          <Eye aria-hidden size={16} strokeWidth={1.6} />{' '}
          {previewOpen && wide ? 'hide preview' : 'preview'}
        </Button>
      </div>
      <div
        className={cn(
          'grid grid-cols-1 gap-6 lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)] lg:items-start',
          sidePreview && 'xl:grid-cols-[260px_minmax(0,1fr)_360px]',
        )}
      >
        <p className="sr-only" aria-live="polite">
          {said}
        </p>

        <section
          aria-labelledby="builder-structure"
          className={cn(
            'flex min-w-0 flex-col gap-3 lg:sticky lg:top-24',
            current && 'max-lg:hidden',
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="builder-structure" className="m-0 text-[18px] font-medium">
              sections ({sections.length})
            </h2>
            <Button
              variant="dark"
              size="sm"
              disabled={sections.length >= maxSections}
              onClick={() => {
                setAdding(true);
              }}
            >
              <Plus aria-hidden size={16} strokeWidth={1.6} /> add a section
            </Button>
          </div>
          <p className="muted m-0 text-[13px]">
            Drag to reorder, or use the arrows. Hidden sections stay in the draft but don’t show on
            the shop.
          </p>
          {sections.length === 0 ? (
            <p
              id={fieldId(d.full('sections'))}
              tabIndex={-1}
              className="m-0 rounded-[14px] bg-blush px-4 py-3 text-[14px]"
            >
              The page is empty. Add a section to start.
            </p>
          ) : (
            <SortableList
              ariaLabel={listLabel}
              items={sections}
              idOf={(s) => s.id}
              labelOf={sectionName}
              onChange={setSections}
              renderItem={(s, i) => {
                const name = sectionName(s);
                const bad = errorIn(i);
                return (
                  <div
                    id={fieldId(d.full(`sections.${String(i)}`))}
                    tabIndex={-1}
                    className="flex items-center gap-2"
                  >
                    <button
                      type="button"
                      aria-current={s.id === selected ? 'true' : undefined}
                      onClick={() => {
                        setSelected(s.id);
                      }}
                      className={cn(
                        'flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-[10px] px-2 text-left',
                        s.id === selected && 'bg-blush',
                      )}
                    >
                      <span className={cn('truncate text-[14px]', !s.visible && 'text-cocoa-700')}>
                        <span className="sr-only">Edit </span>
                        {name}
                      </span>
                      <span className="flex flex-wrap items-center gap-x-2 text-[12px] text-cocoa-700">
                        {!s.visible ? (
                          <span className="inline-flex items-center gap-1">
                            <EyeOff aria-hidden size={12} strokeWidth={1.6} /> hidden
                          </span>
                        ) : null}
                        {s.layout.devices === 'mobile' ? (
                          <span className="inline-flex items-center gap-1">
                            <Smartphone aria-hidden size={12} strokeWidth={1.6} /> phones only
                          </span>
                        ) : null}
                        {s.layout.devices === 'desktop' ? (
                          <span className="inline-flex items-center gap-1">
                            <Monitor aria-hidden size={12} strokeWidth={1.6} /> computers only
                          </span>
                        ) : null}
                        {bad ? <span className="text-rose">needs a look</span> : null}
                      </span>
                    </button>
                    <Switch
                      checked={s.visible}
                      onCheckedChange={(v) => {
                        d.set(`sections.${String(i)}.visible`, v);
                      }}
                      label={<span className="sr-only">show {name}</span>}
                    />
                  </div>
                );
              }}
            />
          )}
        </section>

        {sidePreview ? (
          <section aria-label="Live preview" className="min-w-0 xl:sticky xl:top-24">
            {preview('78vh')}
          </section>
        ) : null}

        <section
          aria-labelledby="builder-inspector"
          className={cn('flex min-w-0 flex-col gap-5', !current && 'max-lg:hidden')}
        >
          {current ? (
            <>
              <button
                type="button"
                className="flex min-h-11 w-fit items-center gap-1 text-[14px] text-rose underline lg:hidden"
                onClick={() => {
                  setSelected(null);
                }}
              >
                <ArrowLeft aria-hidden size={16} strokeWidth={1.6} /> all sections
              </button>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 id="builder-inspector" className="m-0 text-[20px] font-medium">
                    {sectionName(current)}
                  </h2>
                  <p className="muted m-0 text-[13px]">
                    {SECTION_INFO[current.type].description} · section {index + 1} of{' '}
                    {sections.length}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="line"
                    size="sm"
                    disabled={roomFor(sections, current.type, maxSections) === 0}
                    onClick={() => {
                      duplicate(index);
                    }}
                  >
                    <Copy aria-hidden size={15} strokeWidth={1.6} /> duplicate
                  </Button>
                  <Button
                    variant="line"
                    size="sm"
                    onClick={() => {
                      remove(index);
                    }}
                  >
                    <Trash2 aria-hidden size={15} strokeWidth={1.6} /> remove
                  </Button>
                </div>
              </div>

              <fieldset className="m-0 flex flex-col gap-3 rounded-[16px] border border-line p-4">
                <legend className="field-label px-1">where it shows</legend>
                <Switch
                  checked={current.visible}
                  onCheckedChange={(v) => {
                    d.set(`sections.${String(index)}.visible`, v);
                  }}
                  label="show this section on the shop"
                />
                <Row>
                  {current.type === 'hero' ? (
                    <p className="muted m-0 text-[13px]">
                      The hero holds the page’s main heading, so it shows on every screen.
                    </p>
                  ) : (
                    <SelectField
                      path={`sections.${String(index)}.layout.devices`}
                      label="screens"
                      options={SECTION_DEVICES.map((v) => ({
                        value: v,
                        label: SECTION_DEVICE_LABELS[v],
                      }))}
                    />
                  )}
                  <SelectField
                    path={`sections.${String(index)}.layout.spaceAbove`}
                    label="extra space above"
                    options={SECTION_SPACING.map((v) => ({
                      value: v,
                      label: SECTION_SPACING_LABELS[v],
                    }))}
                  />
                </Row>
              </fieldset>

              {/* Keyed by id so a different section's form starts with its own state. */}
              <div key={current.id} className="flex flex-col gap-4">
                <ScopedDraft prefix={`sections.${String(index)}.props`}>
                  {SECTION_EDITORS[current.type]()}
                </ScopedDraft>
              </div>
            </>
          ) : (
            <p
              id="builder-inspector"
              className="muted m-0 rounded-[16px] border border-dashed border-line p-6 text-[14px]"
            >
              Pick a section on the left to edit its words, pictures and products.
            </p>
          )}
        </section>

        <Dialog
          open={adding}
          onOpenChange={setAdding}
          title="add a section"
          description={
            current
              ? `It goes right after “${sectionName(current)}”.`
              : 'It goes at the end of the page.'
          }
          width={640}
        >
          <div className="flex max-h-[60vh] flex-col gap-5 overflow-y-auto">
            {SECTION_GROUPS.map((g) => {
              const inGroup = types.filter((t) => SECTION_INFO[t].group === g);
              if (inGroup.length === 0) return null;
              return (
                <section key={g} aria-labelledby={`add-${g}`} className="flex flex-col gap-2">
                  <h3 id={`add-${g}`} className="eyebrow m-0">
                    {SECTION_GROUP_LABELS[g]}
                  </h3>
                  <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2">
                    {inGroup.map((t) => {
                      const room = roomFor(sections, t, maxSections);
                      const info = SECTION_INFO[t];
                      return (
                        <li key={t}>
                          <button
                            type="button"
                            disabled={room === 0}
                            onClick={() => {
                              add(t);
                            }}
                            className="flex min-h-11 w-full flex-col gap-0.5 rounded-[14px] border border-line px-3 py-2 text-left enabled:hover:bg-blush disabled:opacity-60"
                          >
                            <span className="text-[14px] font-medium">{info.label}</span>
                            <span className="text-[12px] text-cocoa-700">
                              {room === 0
                                ? info.max === 1
                                  ? 'Already on the page.'
                                  : `The page has the most it can (${String(info.max)}).`
                                : info.description}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
        </Dialog>
      </div>
      <Dialog
        open={previewOpen && !wide}
        onOpenChange={setPreviewOpen}
        title="preview"
        description="The page as shoppers will see it, with your unsaved changes. Tap a section to edit it."
        width={1200}
      >
        {preview('68vh')}
      </Dialog>
    </div>
  );
}
