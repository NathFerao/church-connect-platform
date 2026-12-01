#!/usr/bin/env node
// Production setup assistant: npm run setup:prod
//
// A full one-command production deploy isn't possible here. Creating the Neon, Render, Vercel,
// Google Cloud and Expo accounts and projects happens in their dashboards (Render needs GitHub
// connected in its UI; Google has no API for creating OAuth web clients). So this script does the
// parts that can be done from a terminal:
//   1. asks for the details once and generates the secrets,
//   2. prints every value to paste into Render, Vercel and Google Cloud, in deploy order,
//   3. optionally creates the tables and loads the starter accounts in the production database,
//   4. lists the mobile-app files to change when the URLs differ from the current deployment.
// It never deploys anything and never changes source files. See README.md → "Production setup assistant".
'use strict';

const fs = require('fs');
const path = require('path');
const lib = require('./lib');
const { ROOT, c, log, SetupError, ask, confirm, validators } = lib;

const BACKEND = path.join(ROOT, 'backend');
const OUTPUT_FILE = path.join(ROOT, 'production-setup.local.txt');
const CURRENT_API = 'https://church-connect-api-qylf.onrender.com';
const CURRENT_WEB = 'https://church-connect-platform.vercel.app';

/** Keeps scheme + host only: drops /api/v1, other paths and trailing slashes. */
function origin(url) {
  return url.trim().replace(/\/+$/, '').replace(/\/api\/v1$/, '').replace(/^(https?:\/\/[^/]+).*$/, '$1');
}

function section(out, title) {
  out.push('', `── ${title} ${'─'.repeat(Math.max(0, 66 - title.length))}`);
}

async function main() {
  console.log(c.bold('\nChurch Connect: production setup assistant\n'));
  log.info('This collects your production details and prints exactly what to enter on Neon, Render,');
  log.info('Vercel, Google Cloud and EAS. It does not deploy anything by itself: those services are set');
  log.info('up in their own dashboards. Have these ready (create them in this order if they are new):');
  log.info(`  1. a Neon database connection string     ${c.dim('https://neon.tech')}`);
  log.info(`  2. the Render web service URL            ${c.dim('decide the service name; the URL is https://<name>.onrender.com')}`);
  log.info(`  3. the Vercel project URL                ${c.dim('https://<project>.vercel.app')}`);
  log.info(c.dim('Unknown URLs can be left blank; placeholders are printed and you can run this again later.'));
  lib.checkNodeVersion();

  // ── Questions ──
  console.log(`\n  ${c.bold('Database')}`);
  const databaseUrl = await ask('Neon connection string (postgresql://…?sslmode=require)', { required: true, secret: true, validate: validators.postgresUrl });
  if (!/sslmode=require/.test(databaseUrl)) log.warn('Neon connection strings normally end with ?sslmode=require.');

  console.log(`\n  ${c.bold('URLs')}`);
  const apiIn = await ask(`Render API URL ${c.dim(`(e.g. ${CURRENT_API})`)}`, { validate: validators.httpsUrl });
  const webIn = await ask(`Vercel website URL ${c.dim(`(e.g. ${CURRENT_WEB})`)}`, { validate: validators.httpsUrl });
  const apiOrigin = apiIn ? origin(apiIn) : 'https://<your-api>.onrender.com';
  const webOrigin = webIn ? origin(webIn) : 'https://<your-site>.vercel.app';
  const apiBase = `${apiOrigin}/api/v1`;

  console.log(`\n  ${c.bold('Sign in with Google')} ${c.dim('(optional)')}`);
  let google = null;
  if (await confirm('Set up Google sign-in?', false)) {
    google = {
      id: await ask('Google client ID', { required: true }),
      secret: await ask('Google client secret', { required: true, secret: true }),
    };
  }

  console.log(`\n  ${c.bold('Email for password-reset links')} ${c.dim('(optional; Gmail sends real emails)')}`);
  let smtp = null;
  if (await confirm('Set up email sending?', false)) {
    const gmail = await confirm('Use Gmail? (no = another SMTP server)', true);
    if (gmail) {
      const user = await ask('Gmail address', { required: true, validate: validators.email });
      smtp = { host: 'smtp.gmail.com', port: '465', secure: 'true', user, pass: await ask('Gmail app password', { required: true, secret: true }), from: `Church Connect <${user}>` };
    } else {
      const host = await ask('SMTP host', { required: true });
      const port = await ask('SMTP port', { def: '587', validate: validators.port });
      smtp = {
        host, port,
        secure: (await confirm('Use SSL/TLS from the start? (usually yes for 465, no for 587)', port === '465')) ? 'true' : 'false',
        user: await ask('SMTP username', { required: true }),
        pass: await ask('SMTP password', { required: true, secret: true }),
        from: await ask('"From" address', { def: 'Church Connect <noreply@churchconnect.com>' }),
      };
    }
  }

  console.log(`\n  ${c.bold('Android app links')} ${c.dim('(optional: lets password-reset links open the app)')}`);
  const certSha = await ask(`SHA-256 signing fingerprint ${c.dim('(from `npx eas-cli credentials`; blank to skip)')}`);

  // ── Build the instructions ──
  const env = {
    NODE_ENV: 'production', PORT: '5000', API_VERSION: 'v1', NODE_VERSION: '22',
    DATABASE_URL: databaseUrl, JWT_SECRET: lib.randomSecret(), JWT_EXPIRES_IN: '7d',
    API_URL: apiBase, FRONTEND_URL: webOrigin, CORS_ORIGIN: webOrigin,
    ...(google ? { GOOGLE_CLIENT_ID: google.id, GOOGLE_CLIENT_SECRET: google.secret } : {}),
    ...(smtp ? { SMTP_HOST: smtp.host, SMTP_PORT: smtp.port, SMTP_SECURE: smtp.secure, SMTP_USER: smtp.user, SMTP_PASS: smtp.pass, SMTP_FROM: smtp.from } : {}),
  };

  const out = [];
  out.push('Church Connect production settings', `Generated ${new Date().toISOString()}. Contains secrets: do not commit or share.`);

  section(out, '1. Render: New → Web Service → connect the GitHub repository');
  out.push(
    'Root Directory     backend',
    'Runtime            Node',
    'Branch             main',
    'Build Command      npm install && npm run build && npx prisma generate && npx prisma migrate deploy',
    'Start Command      node dist/server.js',
    'Health Check Path  /health',
    '',
    'Environment variables (Environment tab → "Add from .env" accepts these lines as they are):',
    ...Object.entries(env).map(([k, v]) => `${k}=${v}`),
  );
  if (!google) out.push('# Google sign-in disabled: leave GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET unset.');
  if (!smtp) out.push('# Email disabled: password-reset emails will fail until SMTP_* is set.');

  section(out, '2. Vercel: Add New → Project → import the repository');
  out.push('Root Directory     web-frontend', '', 'Environment variables:', `NEXT_PUBLIC_API_BASE=${apiBase}`);
  if (certSha) out.push(`ANDROID_CERT_SHA256=${certSha}`, 'ANDROID_APP_PACKAGE=com.yourcompany.churchconnect');
  out.push('Changing a NEXT_PUBLIC_* value needs a redeploy (Deployments → ⋯ → Redeploy).');

  if (google) {
    section(out, '3. Google Cloud → APIs & Services → Credentials → your OAuth client');
    out.push(
      `Authorised JavaScript origins:  ${webOrigin}`,
      `Authorised redirect URIs:       ${apiBase}/auth/google/callback`,
      '                                churchconnect://auth/callback',
      'Keep the http://localhost:3000 / http://localhost:5000/api/v1/auth/google/callback entries for local use.',
    );
  }

  section(out, '4. Mobile app (EAS)');
  const apiChanged = apiIn && apiOrigin !== CURRENT_API;
  const webChanged = webIn && webOrigin !== CURRENT_WEB;
  if (!apiChanged && !webChanged) {
    out.push('The URLs match the ones already in the mobile code, so no code changes are needed.');
  } else {
    out.push('The mobile app has the production URLs in its code. Change them before building:');
    if (apiChanged) {
      out.push(
        `  mobile-app/src/services/api.ts          production URL → ${apiBase}`,
        `  mobile-app/src/screens/LoginScreen.tsx  fallback URL   → ${apiBase}`,
        `  mobile-app/src/screens/RegisterScreen.tsx fallback URL → ${apiBase}`,
        '  (and the PROD_URL constants in mobile-app/__tests__ so the tests keep passing)',
      );
    }
    if (webChanged) {
      const host = webOrigin.replace(/^https:\/\//, '');
      out.push(
        `  mobile-app/app.json → android.intentFilters host → ${host}`,
        `  mobile-app/src/navigation/linking.ts WEB_ORIGIN  → ${webOrigin}`,
        '  These two need a new build (not an OTA update).',
      );
    }
  }
  out.push(
    '',
    'npx eas-cli login',
    'cd mobile-app && npx eas-cli build --profile preview --platform android    # installable APK',
    'cd mobile-app && npx eas-cli update --branch preview --message "..."     # JS-only update later',
  );

  section(out, '5. After the first deploy');
  out.push(
    `Open ${apiOrigin}/health: it should say "healthy".`,
    `Open ${webOrigin} and log in.`,
    `Optional keep-alive: a cron job (e.g. cron-job.org) requesting ${apiOrigin}/health every 14 minutes.`,
    'Every push to main redeploys Render and Vercel automatically.',
  );

  console.log(`\n${c.green('═'.repeat(70))}`);
  console.log(out.join('\n'));
  console.log(c.green('═'.repeat(70)));

  if (await confirm(`\nSave this to ${path.basename(OUTPUT_FILE)} (git-ignored; contains secrets)?`, false)) {
    fs.writeFileSync(OUTPUT_FILE, out.join('\n') + '\n');
    log.ok(`Saved ${OUTPUT_FILE}. Delete it once everything is set up.`);
  }

  // ── Optional: prepare the production database ──
  console.log(`\n  ${c.bold('Production database')}`);
  log.info('Render creates the tables on every deploy. A brand-new database also needs a first super admin,');
  log.info('which the sample-data seed creates. This step is safe to re-run (it never deletes or overwrites data).');
  if (await confirm('Create the tables in the Neon database now?', false)) {
    if (!fs.existsSync(path.join(BACKEND, 'node_modules'))) {
      log.info('Installing backend packages first…');
      lib.run('npm', ['install', '--no-audit', '--no-fund'], { cwd: BACKEND });
    }
    const dbEnv = { DATABASE_URL: databaseUrl };
    lib.run('npx', ['prisma', 'generate'], { cwd: BACKEND });
    lib.run('npx', ['prisma', 'migrate', 'deploy'], { cwd: BACKEND, env: dbEnv });
    log.ok('Tables are up to date');

    log.warn('The seed creates a sample church and accounts with PUBLIC default passwords (see backend/prisma/seed.ts).');
    log.warn('Log in as superadmin@churchconnect.com straight away and change every seeded password.');
    if (await confirm('Load the starter accounts and sample church into production?', false)) {
      lib.run('npm', ['run', 'prisma:seed'], { cwd: BACKEND, env: dbEnv });
      log.ok('Starter data loaded');
    }
  }

  lib.closePrompts();
  console.log(`\n${c.green('Done.')} Follow the numbered steps above, in order.\n`);
}

main().catch((err) => {
  lib.closePrompts();
  if (err instanceof SetupError) console.error(`\n${c.red('Stopped:')} ${err.message}\n`);
  else console.error(err);
  process.exit(1);
});
