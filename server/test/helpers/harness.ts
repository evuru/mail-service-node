import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import type { Express } from 'express';
import { createApp } from '../../src/app';
import type { V2Options } from '../../src/v2';
import { User } from '../../src/models/User';
import { EmailApp } from '../../src/models/EmailApp';
import { Template } from '../../src/models/Template';
import { TemplateVersion } from '../../src/models/TemplateVersion';
import { PayloadSchema } from '../../src/models/PayloadSchema';
import { startSmtpSink } from './smtpSink';

export type Harness = Awaited<ReturnType<typeof startHarness>>;

/**
 * Starts everything a v1 test needs: a clean MongoDB database, an SMTP sink,
 * the Express app, and fixtures (one owner, two apps, templates, a schema).
 */
export async function startHarness(v2Options: V2Options = {}) {
  const uri = process.env.MONGODB_URI_TEST!;
  await mongoose.connect(uri);
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));

  const smtp = await startSmtpSink();
  const app: Express = createApp(v2Options);

  const owner = await User.create({
    name: 'Ada Owner', email: 'owner@example.com',
    password_hash: await bcrypt.hash('password123', 4),
    email_verified: true,
  });

  const smtpConfig = {
    smtp_host: '127.0.0.1', smtp_port: smtp.port, smtp_secure: false,
    smtp_user: 'sender@example.com', smtp_pass: 'x',
  };

  const mainApp = await EmailApp.create({
    app_name: 'Acme', owner_id: owner._id, ...smtpConfig,
    smtp_from_name: 'Acme Team', smtp_from_email: 'hello@acme.test',
    aliases: [
      { name: 'billing', from_email: 'billing@acme.test', from_name: 'Acme Billing', verified: true },
      { name: 'pending', from_email: 'pending@acme.test', from_name: 'Pending', verified: false, token: 'tok-pending-123', token_expires_at: new Date(Date.now() + 3600_000) },
      { name: 'expired', from_email: 'old@acme.test', from_name: 'Old', verified: false, token: 'tok-expired-123', token_expires_at: new Date(Date.now() - 3600_000) },
    ],
  });

  // A second tenant, to prove app isolation
  const otherApp = await EmailApp.create({ app_name: 'Other', owner_id: owner._id, ...smtpConfig });

  // App whose SMTP server refuses connections, for the failure contract
  const brokenApp = await EmailApp.create({
    app_name: 'Broken', owner_id: owner._id, ...smtpConfig, smtp_port: 1, smtp_from_email: 'x@broken.test',
  });

  await Template.create({
    slug: 'welcome', name: 'Welcome', subject: 'Welcome {{name}}',
    body_html: '<style>p{color:red}</style><p>Hello {{name}} from {{appName}}</p>',
    use_layout: false, app_id: mainApp._id, sender_name: 'Acme Welcome',
  });

  const receipt = await Template.create({
    slug: 'receipt', name: 'Receipt', subject: 'Draft subject',
    body_html: '<p>draft</p>', use_layout: false, app_id: mainApp._id, active_version: 2,
  });
  await TemplateVersion.create({ template_id: receipt._id, version: 1, html: '<p>v1 {{amount}}</p>', subject: 'Receipt v1' });
  await TemplateVersion.create({ template_id: receipt._id, version: 2, html: '<p>v2 {{amount}}</p>', subject: 'Receipt v2 {{amount}}' });

  await Template.create({
    slug: 'other-only', name: 'Other only', subject: 'Other', body_html: '<p>other</p>',
    use_layout: false, app_id: otherApp._id,
  });

  await Template.create({
    slug: 'layout-main', name: 'Main layout', subject: '-', is_layout: true, use_layout: false,
    body_html: '<html><body><header>{{appName}}</header>{{{body}}}<footer>{{year}}</footer></body></html>',
    app_id: mainApp._id,
  });
  await Template.create({
    slug: 'with-layout', name: 'With layout', subject: 'Layout test', body_html: '<p>inner {{name}}</p>',
    use_layout: true, layout_slug: 'layout-main', app_id: mainApp._id,
  });

  await Template.create({
    slug: 'global-hello', name: 'Global hello', subject: 'Hello {{name}}', body_html: '<p>hi {{name}}</p>',
    use_layout: false, app_id: null,
  });

  const schema = await PayloadSchema.create({
    name: 'Welcome payload', description: 'fields for welcome',
    fields: [{ key: 'name', type: 'string', required: true, example: 'Ada', description: 'first name' }],
  });

  return {
    app, smtp, owner,
    mainApp, otherApp, brokenApp, schema,
    key: mainApp.api_key,
    otherKey: otherApp.api_key,
    brokenKey: brokenApp.api_key,
    async stop() {
      await smtp.close();
      await mongoose.disconnect();
    },
  };
}

/** Asserts an object has exactly these keys (order ignored). */
export function keysOf(obj: unknown): string[] {
  return Object.keys(obj as object).sort();
}
