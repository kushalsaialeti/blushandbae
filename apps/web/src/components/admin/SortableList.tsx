'use client';

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Moves the item at `from` to `to` (a new array). */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) {
    return [...list];
  }
  return arrayMove([...list], from, to);
}

interface RowProps {
  id: string;
  label: string;
  index: number;
  count: number;
  onMove: (from: number, to: number) => void;
  children: ReactNode;
}

function Row({ id, label, index, count, onMove, children }: RowProps) {
  const reduced = useReducedMotion() ?? false;
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });
  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Translate.toString(transform),
        transition: reduced ? undefined : transition,
      }}
      className={cn(
        'flex items-center gap-2 rounded-[14px] border border-line bg-paper px-2 py-1.5',
        isDragging && 'relative z-10 shadow-lift',
      )}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        className="ico size-11 shrink-0 cursor-grab touch-none"
        aria-label={`Drag ${label}`}
        {...attributes}
        {...listeners}
      >
        <GripVertical aria-hidden size={18} strokeWidth={1.6} />
      </button>
      <div className="min-w-0 flex-1">{children}</div>
      <button
        type="button"
        className="ico size-11 shrink-0"
        aria-label={`Move ${label} up`}
        disabled={index === 0}
        onClick={() => {
          onMove(index, index - 1);
        }}
      >
        <ArrowUp aria-hidden size={16} strokeWidth={1.6} />
      </button>
      <button
        type="button"
        className="ico size-11 shrink-0"
        aria-label={`Move ${label} down`}
        disabled={index === count - 1}
        onClick={() => {
          onMove(index, index + 1);
        }}
      >
        <ArrowDown aria-hidden size={16} strokeWidth={1.6} />
      </button>
    </li>
  );
}

/**
 * A list to put in order: drag the handle with a mouse or finger, or focus it and press Space,
 * the arrow keys and Space again; the up and down buttons do the same one step at a time.
 */
export function SortableList<T>({
  items,
  idOf,
  labelOf,
  onChange,
  renderItem,
  ariaLabel,
}: {
  items: readonly T[];
  idOf: (item: T) => string;
  labelOf: (item: T) => string;
  onChange: (next: T[]) => void;
  renderItem: (item: T, index: number) => ReactNode;
  ariaLabel: string;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = items.map(idOf);
  const labelFor = (id: string | number) => {
    const item = items.find((i) => idOf(i) === id);
    return item ? labelOf(item) : 'item';
  };
  const position = (id: string | number) => ids.indexOf(String(id)) + 1;
  const announcements: Announcements = {
    onDragStart: ({ active }) =>
      `Picked up ${labelFor(active.id)}, position ${String(position(active.id))} of ${String(ids.length)}.`,
    onDragOver: ({ active, over }) =>
      over
        ? `${labelFor(active.id)} is over position ${String(position(over.id))} of ${String(ids.length)}.`
        : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? `Dropped ${labelFor(active.id)} at position ${String(position(over.id))} of ${String(ids.length)}.`
        : `Dropped ${labelFor(active.id)}.`,
    onDragCancel: ({ active }) => `Moving ${labelFor(active.id)} was cancelled.`,
  };
  const move = (from: number, to: number) => {
    onChange(moveItem(items, from, to));
  };
  const end = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    move(ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={end}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            'To move an item, press Space, use the arrow keys to move it, then press Space again to drop it or Escape to cancel.',
        },
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ol aria-label={ariaLabel} className="m-0 flex list-none flex-col gap-2 p-0">
          {items.map((item, i) => (
            <Row
              key={idOf(item)}
              id={idOf(item)}
              label={labelOf(item)}
              index={i}
              count={items.length}
              onMove={move}
            >
              {renderItem(item, i)}
            </Row>
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}
