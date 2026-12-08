'use client';

import {
  PERMISSIONS,
  PERMISSION_LABELS,
  PERMISSION_REQUIRES,
  ROLE_PRESETS,
  presetFor,
  staffPasswordSchema,
  teamMemberCreateSchema,
  type Permission,
  type TeamMember,
  type TeamResponse,
} from '@bb/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Field';
import { Dialog } from '@/components/ui/Overlay';
import { api } from '@/lib/api';
import { apiErrors, zodErrors, type FieldErrors } from '@/lib/forms';
import { when } from './Dashboard';
import { AdminPage, Empty, ErrorNote, Loading, StatusPill, Table, Td, useAdminData } from './ui';

type Mode =
  | { kind: 'create'; name: string; email: string; password: string; permissions: Permission[] }
  | { kind: 'access'; member: TeamMember; permissions: Permission[] }
  | { kind: 'password'; member: TeamMember; password: string };

/**
 * Ticks a permission, keeping dependent ones consistent: publishing or archiving products ticks
 * the product editor too, and unticking the editor unticks them.
 */
export function togglePermission(
  value: readonly Permission[],
  p: Permission,
  on: boolean,
): Permission[] {
  const next = new Set(value);
  if (on) {
    next.add(p);
    const base = PERMISSION_REQUIRES[p];
    if (base) next.add(base);
  } else {
    next.delete(p);
    for (const [dep, base] of Object.entries(PERMISSION_REQUIRES)) {
      if (base === p) next.delete(dep as Permission);
    }
  }
  return PERMISSIONS.filter((x) => next.has(x));
}

/** "catalogue manager", or the permission labels when no preset matches. */
export function accessSummary(list: readonly Permission[]): string {
  return presetFor(list)?.label ?? list.map((p) => PERMISSION_LABELS[p]).join(', ');
}

function PermissionBoxes({
  value,
  onChange,
}: {
  value: Permission[];
  onChange: (v: Permission[]) => void;
}) {
  const preset = presetFor(value);
  return (
    <>
      <fieldset className="m-0 border-0 p-0">
        <legend className="field-label p-0">start from a role</legend>
        <div className="flex flex-wrap gap-2">
          {ROLE_PRESETS.map((r) => (
            <Chip
              key={r.id}
              on={preset?.id === r.id}
              onClick={() => {
                onChange([...r.permissions]);
              }}
            >
              {r.label}
            </Chip>
          ))}
        </div>
        <p className="muted m-0 mt-2 text-[13px]">
          {preset ? preset.description : 'Custom access: fine-tune the boxes below.'}
        </p>
      </fieldset>
      <fieldset className="m-0 border-0 p-0">
        <legend className="field-label p-0">can do</legend>
        <div className="flex flex-col gap-2">
          {PERMISSIONS.map((p) => (
            <Checkbox
              key={p}
              checked={value.includes(p)}
              onCheckedChange={(on) => {
                onChange(togglePermission(value, p, on));
              }}
              label={PERMISSION_LABELS[p]}
            />
          ))}
        </div>
      </fieldset>
    </>
  );
}

/** /admin/team (owner only): "n of 3 used", create, edit access, reset password, disable, delete. */
export function TeamAdmin() {
  const { data, setData, error } = useAdminData<TeamResponse>('/admin/team');
  const [mode, setMode] = useState<Mode | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = (fn: () => Promise<TeamResponse>, close = true) => {
    setBusy(true);
    setMessage(null);
    fn()
      .then((t) => {
        setData(t);
        if (close) setMode(null);
      })
      .catch((err: unknown) => {
        const { fields, message: m } = apiErrors(err);
        setErrors(fields);
        setMessage(m ?? Object.values(fields)[0] ?? null);
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const submit = () => {
    if (!mode) return;
    if (mode.kind === 'create') {
      const parsed = teamMemberCreateSchema.safeParse(mode);
      if (!parsed.success) {
        setErrors(zodErrors(parsed.error));
        return;
      }
      setErrors({});
      run(() => api.post<TeamResponse>('/admin/team', parsed.data));
    } else if (mode.kind === 'access') {
      if (mode.permissions.length === 0) {
        setErrors({ permissions: 'Tick at least one area.' });
        return;
      }
      run(() =>
        api.patch<TeamResponse>(`/admin/team/${mode.member.id}`, { permissions: mode.permissions }),
      );
    } else {
      const pw = staffPasswordSchema.safeParse(mode.password);
      if (!pw.success) {
        setErrors({ password: pw.error.issues[0]?.message ?? 'Check the password.' });
        return;
      }
      run(() =>
        api.patch<TeamResponse>(`/admin/team/${mode.member.id}`, { password: mode.password }),
      );
    }
  };

  const full = data ? data.slotsLeft === 0 : true;
  return (
    <AdminPage
      title="admin team"
      intro="Up to 3 admins besides you. Changing someone’s access or password signs them out everywhere."
      actions={
        <Button
          variant="dark"
          size="sm"
          disabled={full}
          onClick={() => {
            setErrors({});
            setMessage(null);
            setMode({ kind: 'create', name: '', email: '', password: '', permissions: ['orders'] });
          }}
        >
          add an admin
        </Button>
      }
    >
      <ErrorNote message={error ?? (mode ? null : message)} />
      {!data ? (
        <Loading />
      ) : (
        <>
          <div aria-live="polite">
            <div
              className="bar-track max-w-[360px]"
              role="meter"
              aria-label="Admin slots used"
              aria-valuemin={0}
              aria-valuemax={data.limit}
              aria-valuenow={data.active}
            >
              <div
                className="bar-fill"
                style={{ transform: `scaleX(${data.active / data.limit})` }}
              />
            </div>
            <p className="m-0 mt-2 text-[14px]">
              <b className="font-medium">
                {data.active} of {data.limit} used
              </b>
              {full ? ' · disable someone to free a slot' : ` · ${data.slotsLeft} left`}
            </p>
          </div>
          {data.admins.length === 0 ? (
            <Empty>No admins yet.</Empty>
          ) : (
            <Table label="Admins" head={['admin', 'access', 'status', 'last sign-in', '']}>
              {data.admins.map((m) => (
                <tr key={m.id}>
                  <Td>
                    {m.name}
                    <span className="block text-[12px] text-cocoa-700">{m.email}</span>
                  </Td>
                  <Td>{accessSummary(m.permissions)}</Td>
                  <Td>
                    <StatusPill tone={m.status === 'active' ? 'good' : 'bad'}>
                      {m.status}
                    </StatusPill>
                  </Td>
                  <Td>{m.lastLoginAt ? when(m.lastLoginAt) : 'never'}</Td>
                  <Td className="whitespace-nowrap">
                    <span className="flex flex-wrap gap-1.5">
                      <Button
                        variant="line"
                        size="sm"
                        onClick={() => {
                          setErrors({});
                          setMessage(null);
                          setMode({ kind: 'access', member: m, permissions: m.permissions });
                        }}
                      >
                        access<span className="sr-only"> for {m.name}</span>
                      </Button>
                      <Button
                        variant="line"
                        size="sm"
                        onClick={() => {
                          setErrors({});
                          setMessage(null);
                          setMode({ kind: 'password', member: m, password: '' });
                        }}
                      >
                        reset password<span className="sr-only"> for {m.name}</span>
                      </Button>
                      <Button
                        variant="line"
                        size="sm"
                        disabled={busy || (m.status === 'disabled' && full)}
                        onClick={() => {
                          run(
                            () =>
                              api.patch<TeamResponse>(`/admin/team/${m.id}`, {
                                status: m.status === 'active' ? 'disabled' : 'active',
                              }),
                            false,
                          );
                        }}
                      >
                        {m.status === 'active' ? 'disable' : 'enable'}
                        <span className="sr-only"> {m.name}</span>
                      </Button>
                      <Button
                        variant="line"
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                          run(() => api.delete<TeamResponse>(`/admin/team/${m.id}`), false);
                        }}
                      >
                        delete<span className="sr-only"> {m.name}</span>
                      </Button>
                    </span>
                  </Td>
                </tr>
              ))}
            </Table>
          )}
        </>
      )}
      <Dialog
        open={mode !== null}
        onOpenChange={(o) => {
          if (!o) setMode(null);
        }}
        title={
          mode?.kind === 'create'
            ? 'add an admin'
            : mode?.kind === 'access'
              ? `access for ${mode.member.name}`
              : mode
                ? `new password for ${mode.member.name}`
                : ''
        }
      >
        {mode ? (
          <form
            noValidate
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <ErrorNote message={message} />
            {mode.kind === 'create' ? (
              <>
                <Input
                  id="t-name"
                  label="name"
                  value={mode.name}
                  error={errors.name}
                  onChange={(e) => {
                    setMode({ ...mode, name: e.target.value });
                  }}
                />
                <Input
                  id="t-email"
                  label="email"
                  type="email"
                  value={mode.email}
                  error={errors.email}
                  onChange={(e) => {
                    setMode({ ...mode, email: e.target.value });
                  }}
                />
                <Input
                  id="t-pass"
                  label="first password"
                  type="password"
                  autoComplete="new-password"
                  hint="share it privately; they can’t change it themselves yet"
                  value={mode.password}
                  error={errors.password}
                  onChange={(e) => {
                    setMode({ ...mode, password: e.target.value });
                  }}
                />
                <PermissionBoxes
                  value={mode.permissions}
                  onChange={(permissions) => {
                    setMode({ ...mode, permissions });
                  }}
                />
              </>
            ) : mode.kind === 'access' ? (
              <PermissionBoxes
                value={mode.permissions}
                onChange={(permissions) => {
                  setMode({ ...mode, permissions });
                }}
              />
            ) : (
              <Input
                id="t-newpass"
                label="new password"
                type="password"
                autoComplete="new-password"
                value={mode.password}
                error={errors.password}
                onChange={(e) => {
                  setMode({ ...mode, password: e.target.value });
                }}
              />
            )}
            {errors.permissions ? <p className="field-error mt-0">{errors.permissions}</p> : null}
            <Button type="submit" variant="dark" disabled={busy}>
              {busy ? 'saving…' : 'save'}
            </Button>
          </form>
        ) : null}
      </Dialog>
    </AdminPage>
  );
}
