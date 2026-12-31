import { Request } from 'express';
import type { Model, FilterQuery } from 'mongoose';
import { validation } from './errors';

/**
 * Cursor lists in Resend's shape: { object: "list", data, has_more }.
 * Newest first; ?limit=1-100 (default 20), ?after=<id> for the next page,
 * ?before=<id> for the previous one.
 */
export async function listPage<T extends { _id: string; created_at: Date }>(
  model: Model<T>, req: Request, filter: FilterQuery<T>, serialize: (doc: T) => unknown,
) {
  const rawLimit = req.query.limit === undefined ? 20 : Number(req.query.limit);
  if (!Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > 100) throw validation('limit must be a whole number from 1 to 100');
  const after = typeof req.query.after === 'string' ? req.query.after : undefined;
  const before = typeof req.query.before === 'string' ? req.query.before : undefined;
  if (after && before) throw validation('Use after or before, not both');

  const cursorId = after ?? before;
  let cursorFilter = {};
  if (cursorId) {
    const cursor = await model.findOne({ ...filter, _id: cursorId } as FilterQuery<T>).select('created_at').lean();
    if (!cursor) throw validation(`${after ? 'after' : 'before'} must be the id of an item in this list`);
    const op = after ? '$lt' : '$gt';
    const at = (cursor as unknown as { created_at: Date }).created_at;
    cursorFilter = { $or: [{ created_at: { [op]: at } }, { created_at: at, _id: { [op]: cursorId } }] };
  }
  const dir = before ? 1 : -1;
  const docs = await model.find({ $and: [filter, cursorFilter] } as FilterQuery<T>)
    .sort({ created_at: dir, _id: dir }).limit(rawLimit + 1);
  const has_more = docs.length > rawLimit;
  const page = docs.slice(0, rawLimit);
  if (before) page.reverse();
  return { object: 'list', has_more, data: page.map((d) => serialize(d as unknown as T)) };
}
