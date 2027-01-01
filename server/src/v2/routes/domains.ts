import { Router } from 'express';
import { Domain, IDomain } from '../../models/Domain';
import { BimiLogo } from '../../models/BimiLogo';
import { ApiKey } from '../../models/ApiKey';
import { seal } from '../../lib/secretBox';
import { isDomain, TxtResolver } from '../../domains/bimi';
import { buildDomainRecords, DKIM_SELECTOR, generateDkimKey, spfIncludeFor, verifyDomainRecords } from '../../domains/dkim';
import { wrap, bool, iso } from '../http';
import { listPage } from '../list';
import { notFound, validation, V2Error } from '../errors';
import { emitEvent } from '../webhooks/events';

const serialize = (d: IDomain, bimi: unknown = undefined) => ({
  object: 'domain', id: d._id, name: d.name, status: d.status, records: d.records,
  open_tracking: d.open_tracking, click_tracking: d.click_tracking,
  last_checked_at: iso(d.last_checked_at), created_at: iso(d.created_at),
  ...(bimi !== undefined ? { bimi } : {}),
});

const summary = (d: IDomain) => ({ id: d._id, name: d.name, status: d.status });

/**
 * Domains: add a sending domain, publish the DKIM record we give you, verify, and
 * Kor Send signs that domain's mail from then on. Open and click tracking are
 * switched on per domain.
 */
export function domainsRouter(resolve?: TxtResolver): Router {
  const r = Router();

  async function own(appId: string, id: string) {
    const d = await Domain.findOne({ _id: id, app_id: appId });
    if (!d) throw notFound('Domain');
    return d;
  }

  r.get('/', wrap(async (req, res) => {
    res.json(await listPage(Domain, req, { app_id: req.emailApp!._id }, (d) => serialize(d)));
  }));

  r.post('/', wrap(async (req, res) => {
    const name = String(req.body?.name ?? '').trim().toLowerCase();
    if (!isDomain(name)) throw validation('name must be a domain name, such as acme.com');
    if (await Domain.exists({ app_id: req.emailApp!._id, name })) throw new V2Error(409, 'conflict', `${name} is already added to this app.`);
    const { publicKey, privateKeyPem } = generateDkimKey();
    const spf = spfIncludeFor(req.emailApp!.smtp_host);
    const d = await Domain.create({
      app_id: req.emailApp!._id, name, dkim_selector: DKIM_SELECTOR, dkim_public_key: publicKey,
      dkim_private_key: seal(privateKeyPem), spf_include: spf, records: buildDomainRecords(name, publicKey, spf),
      open_tracking: bool(req.body?.open_tracking, 'open_tracking') ?? false,
      click_tracking: bool(req.body?.click_tracking, 'click_tracking') ?? false,
    });
    await emitEvent(d.app_id, 'domain.created', summary(d));
    res.status(201).json(serialize(d));
  }));

  r.get('/:id', wrap(async (req, res) => {
    const d = await own(req.emailApp!._id, req.params.id);
    const logo = await BimiLogo.findOne({ app_id: d.app_id, domain: d.name }).select('_id').lean();
    res.json(serialize(d, { logo_id: logo?._id ?? null, setup: `/v2/bimi/${d.name}` }));
  }));

  r.patch('/:id', wrap(async (req, res) => {
    const d = await own(req.emailApp!._id, req.params.id);
    const open = bool(req.body?.open_tracking, 'open_tracking');
    const click = bool(req.body?.click_tracking, 'click_tracking');
    if (open === undefined && click === undefined) throw validation('Send open_tracking and/or click_tracking');
    if (open !== undefined) d.open_tracking = open;
    if (click !== undefined) d.click_tracking = click;
    await d.save();
    await emitEvent(d.app_id, 'domain.updated', summary(d));
    res.json(serialize(d));
  }));

  r.delete('/:id', wrap(async (req, res) => {
    const d = await own(req.emailApp!._id, req.params.id);
    if (await ApiKey.exists({ domain_id: d._id })) throw new V2Error(409, 'conflict', 'API keys are limited to this domain. Delete those keys first.');
    await d.deleteOne();
    await emitEvent(d.app_id, 'domain.deleted', summary(d));
    res.json({ object: 'domain', id: d._id, deleted: true });
  }));

  r.post('/:id/verify', wrap(async (req, res) => {
    const d = await own(req.emailApp!._id, req.params.id);
    let result;
    try {
      result = await verifyDomainRecords(d.records, d.created_at, resolve);
    } catch (err) {
      console.warn('[v2 domains] DNS lookup failed:', (err as Error).message);
      throw new V2Error(502, 'dns_error', 'Could not look up DNS. Try again shortly.');
    }
    const changed = result.status !== d.status || JSON.stringify(result.records) !== JSON.stringify(d.records);
    d.records = result.records;
    d.status = result.status;
    d.last_checked_at = new Date();
    await d.save();
    if (changed) await emitEvent(d.app_id, 'domain.updated', summary(d));
    res.json(serialize(d));
  }));

  return r;
}
