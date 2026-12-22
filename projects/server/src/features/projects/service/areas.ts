import { isAbsolute, normalize } from 'node:path';
import type { z } from 'zod';
import { AreaPatchSchema } from '@secondbrain/contracts/projects';
import { query, withTransaction } from '../../../db.js';
import { assignments, divisionMustExist, insertion, Slug, stamp, teamMustExist, TrackerError, type AreaStatus } from './common.js';

/**
 * Areas: what you run. An area is a standard the owner keeps up, so it has no stage and
 * no due date, only a status (`active` or `parked`). The finite work inside it is its
 * projects (./projects.ts). An area can be archived, which hides it and its projects
 * from every active view and deletes nothing.
 */

export const AreaPatch = AreaPatchSchema;
export type AreaPatch = z.infer<typeof AreaPatch>;

const AREA_COLS: Record<string, string> = {
  title: 'title', team: 'team_slug', division: 'division_slug', status: 'status', health: 'health', priority: 'priority',
  goals: 'goals', needs_owner: 'needs_owner', blocked_on: 'blocked_on', started: 'started',
  devlog_path: 'devlog_path', design_path: 'design_path', home_path: 'home_path', paths: 'paths', repos: 'repos',
};

/** Creates the area when `create` is set (a title is required; it starts `active`), else updates it. */
export async function upsertArea(
  slug: string,
  raw: AreaPatch,
  by: string,
  opts: { create?: boolean; imported?: boolean } = {},
): Promise<{ created: boolean; stage_changed: boolean }> {
  Slug.parse(slug);
  const patch = AreaPatch.parse(raw);
  // The home is where `cli-projects add` creates project folders, so it has to be a place inside the vault.
  if (patch.home_path && (isAbsolute(patch.home_path) || normalize(patch.home_path).startsWith('..'))) {
    throw new TrackerError(`home_path is a path inside the vault, relative to its root (got "${patch.home_path}")`);
  }
  return withTransaction(async (tx) => {
    await teamMustExist(tx, patch.team);
    await divisionMustExist(tx, patch.division);
    const cur = await tx.query<{ status: AreaStatus }>(`SELECT status FROM areas WHERE slug = $1 FOR UPDATE`, [slug]);
    if (!cur.rows[0]) {
      if (!opts.create) throw new TrackerError(`no area "${slug}" (add it first: cli-areas add ${slug} --title "...")`, 404);
      if (!patch.title) throw new TrackerError('a new area needs a title');
      // One INSERT with every field, so the history holds one `created` row and not a row per field.
      await stamp(tx, by, [opts.imported ? 'imported' : 'added', patch.note].filter(Boolean).join(' · '));
      const { names, marks, vals } = insertion(patch, AREA_COLS, 3);
      await tx.query(`INSERT INTO areas (${['slug', 'updated_by', ...names].join(', ')}) VALUES (${['$1', '$2', ...marks].join(', ')})`, [slug, by, ...vals]);
      return { created: true, stage_changed: false };
    }
    const from = cur.rows[0].status;
    // The triggers write one history row per column this changes; the note goes on each.
    await stamp(tx, by, patch.note ?? null);
    const { sets, vals } = assignments(patch, AREA_COLS, 3);
    await tx.query(
      `UPDATE areas SET ${[...sets, 'updated_at = now()', 'updated_by = $2'].join(', ')} WHERE slug = $1`,
      [slug, by, ...vals],
    );
    return { created: false, stage_changed: Boolean(patch.status && patch.status !== from) };
  });
}

/**
 * Archives or unarchives an area. Its projects are hidden with it but keep their stages,
 * so unarchiving brings everything back as it was. Idempotent: `changed` is false when
 * the area was already in that state, and no history row is written.
 */
export async function setAreaArchived(slug: string, archived: boolean, by: string, note?: string | null): Promise<{ archived: boolean; changed: boolean }> {
  Slug.parse(slug);
  return withTransaction(async (tx) => {
    const cur = await tx.query<{ archived_at: Date | null }>(`SELECT archived_at FROM areas WHERE slug = $1 FOR UPDATE`, [slug]);
    if (!cur.rows[0]) throw new TrackerError(`no area "${slug}"`, 404);
    if (Boolean(cur.rows[0].archived_at) === archived) return { archived, changed: false };
    await stamp(tx, by, note ?? null);
    await tx.query(`UPDATE areas SET archived_at = ${archived ? 'now()' : 'NULL'}, updated_at = now(), updated_by = $2 WHERE slug = $1`, [slug, by]);
    return { archived, changed: true };
  });
}

/**
 * Deletes an area for good and, by cascade, its projects, change history, KPI readings and verifications.
 * Cards and messages keep their rows with the area and project cleared. Shared-memory facts
 * tagged with it are re-tagged to `into` when given, else cleared. The everyday verb is
 * archive; this is `--purge`.
 */
export async function removeArea(slug: string, opts: { dryRun?: boolean; into?: string } = {}): Promise<{ projects: number; facts: number }> {
  Slug.parse(slug);
  if (opts.into) Slug.parse(opts.into);
  if (opts.into === slug) throw new TrackerError('--into must be a different area');
  const { rows } = await query<{ p: string; m: string; a: string }>(
    `SELECT (SELECT count(*) FROM projects WHERE area_slug = $1)::text AS p,
            (SELECT count(*) FROM memory_facts WHERE area_slug = $1)::text AS m,
            (SELECT count(*) FROM areas WHERE slug = $1)::text AS a`,
    [slug],
  );
  if (!Number(rows[0]?.a ?? 0)) throw new TrackerError(`no area "${slug}"`, 404);
  const out = { projects: Number(rows[0]?.p ?? 0), facts: Number(rows[0]?.m ?? 0) };
  if (opts.dryRun) return out;
  await withTransaction(async (tx) => {
    if (opts.into) {
      const { rowCount } = await tx.query(`SELECT 1 FROM areas WHERE slug = $1`, [opts.into]);
      if (!rowCount) throw new TrackerError(`no area "${opts.into}" to move facts into`);
    }
    await tx.query(`UPDATE memory_facts SET area_slug = $2 WHERE area_slug = $1`, [slug, opts.into ?? null]);
    const { rowCount } = await tx.query(`DELETE FROM areas WHERE slug = $1`, [slug]);
    if (!rowCount) throw new TrackerError(`no area "${slug}"`, 404);
  });
  return out;
}

export * from './references.js';
