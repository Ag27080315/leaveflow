// LeaveFlow browser QA script (Playwright, headless Chromium).
// Not a project dependency — run it from the official Playwright container against a freshly reset demo:
//
//   ./scripts/reset-db.sh
//   docker run --rm --add-host=host.docker.internal:host-gateway \
//     -v "$PWD/docs/evidence/screenshots":/evidence -v "$PWD/scripts":/src:ro \
//     -e APP_URL=http://host.docker.internal:3000 -e OUT_DIR=/evidence \
//     mcr.microsoft.com/playwright:v1.49.1-noble \
//     sh -c "mkdir -p /work && cp /src/qa-ui.mjs /work/ && cd /work && npm install --no-save playwright@1.49.1 && node qa-ui.mjs" \
//     | tee docs/evidence/ui-qa-transcript-2026-12-22.txt
//
// It mutates the demo data (creates a request on 2027-03-01..05, rejects it, approves Nizam's seeded
// pending request), so always reset the database first and again afterwards for a clean demo state.
import { chromium } from 'playwright';
import path from 'node:path';

const BASE = process.env.APP_URL || 'http://host.docker.internal:3000';
const OUT = process.env.OUT_DIR || '/evidence';
let failures = 0;

function record(id, name, expected, actual, pass) {
  if (!pass) failures += 1;
  console.log(`${pass ? 'PASS' : 'FAIL'} | ${id} | ${name} | expected: ${expected} | actual: ${String(actual).replace(/\s+/g, ' ').slice(0, 180)}`);
}

async function shot(page, name, fullPage = false) {
  await page.screenshot({ path: path.join(OUT, name), fullPage });
  console.log(`SCREENSHOT | ${name}`);
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const consoleErrors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));

// --- Login screen ---
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForSelector('text=Sign in');
const heroTitle = await page.locator('.login-hero h1').innerText();
record('UI-01', 'Login screen renders', 'hero heading about time off', heroTitle, heroTitle.includes('Time off'));
await shot(page, '01-login.png');

// Wrong password
await page.fill('#login-email', 'agylen@grubbs.test');
await page.fill('#login-password', 'wrong-password');
await page.click('button[type=submit]');
await page.waitForSelector('.login-panel .banner-error');
const errText = await page.locator('.login-panel .banner-error').innerText();
record('UI-02', 'Wrong password shows generic error', 'Incorrect email or password.', errText, errText.includes('Incorrect email or password'));

// Demo quick-fill + Agylen sign in
await page.click('button.demo-account:has-text("Agylen")');
await page.click('button[type=submit]');
await page.waitForSelector('text=Hi Agylen');
await page.waitForSelector('table.data tbody tr');
record('UI-03', 'Agylen signs in and sees dashboard', 'greeting + seeded requests table', 'visible', true);
await shot(page, '02-employee-dashboard.png', true);

// --- Employee creates a request ---
await page.selectOption('#leave-type', 'annual');
await page.fill('#start-date', '2027-03-01');
await page.fill('#end-date', '2027-03-05');
const hint = await page.locator('.field-hint').innerText();
record('UI-04', 'Live working-day hint', '5 working days will be requested.', hint, hint.includes('5 working days'));
await page.fill('#reason', 'Spring break with family');
await shot(page, '03-employee-form-filled.png');
await page.click('button:has-text("Submit request")');
await page.waitForSelector('.page > .banner-success');
const okText = await page.locator('.page > .banner-success').innerText();
record('UI-05', 'Submit creates pending request', 'success banner mentioning 5 working days', okText, okText.includes('Request submitted') && okText.includes('5 working days'));
await page.waitForSelector('table.data tbody tr:has-text("Spring break with family")');
const pendingCard = await page.locator('.stat-card', { hasText: 'Pending approval' }).innerText();
record('UI-06', 'Balance reserves pending days', 'pending approval now 8 days (seed 3 + 5)', pendingCard, /8\s*days/.test(pendingCard.replace(/\n/g, ' ')));
await shot(page, '04-employee-request-submitted.png', true);

// Overlap rejected by API, shown in the form
await page.selectOption('#leave-type', 'annual');
await page.fill('#start-date', '2027-03-03');
await page.fill('#end-date', '2027-03-04');
await page.click('button:has-text("Submit request")');
await page.waitForFunction(() => document.querySelector('form .banner-error')?.textContent.includes('overlap'));
const overlapErr = await page.locator('form .banner-error').innerText();
record('UI-07', 'Overlapping request rejected by API message', 'message mentions overlap', overlapErr, overlapErr.includes('overlap'));
await shot(page, '05-employee-overlap-error.png');

// Weekend-only blocked before sending
await page.fill('#start-date', '2027-03-06');
await page.fill('#end-date', '2027-03-07');
const weekendHint = await page.locator('.field-hint').innerText();
record('UI-08', 'Weekend-only range flagged live', 'no working days hint', weekendHint, weekendHint.includes('no working days'));
await page.click('button:has-text("Submit request")');
await page.waitForFunction(() => document.querySelector('form .banner-error')?.textContent.includes('working day'));
const weekendErr = await page.locator('form .banner-error').innerText();
record('UI-09', 'Weekend-only submit blocked in UI', 'asks for at least one working day', weekendErr, weekendErr.includes('working day'));

// --- Manager ---
await page.click('button:has-text("Sign out")');
await page.waitForSelector('text=Sign in');
await page.click('button.demo-account:has-text("Maeva")');
await page.click('button[type=submit]');
await page.waitForSelector('text=Review requests from your team');
await page.waitForSelector('.queue-card');
const queueCards = await page.locator('.queue-card').count();
record('UI-10', 'Manager sees review queue', '3 pending cards (2 seed + 1 new)', String(queueCards), queueCards === 3);
const teamCards = await page.locator('.team-card').count();
record('UI-11', 'Team overview lists employees', '2 team cards', String(teamCards), teamCards === 2);
await shot(page, '06-manager-dashboard.png', true);

const agylenCard = page.locator('.queue-card', { hasText: 'Spring break with family' });
await agylenCard.locator('button:has-text("Reject")').click();
await agylenCard.locator('.banner-error').waitFor();
const noteErr = await agylenCard.locator('.banner-error').innerText();
record('UI-12', 'Reject without a note is blocked', 'asks for a short reason', noteErr, noteErr.includes('Add a short reason'));
await shot(page, '07-manager-reject-requires-note.png');

await agylenCard.locator('textarea').fill('Launch week — please pick the following week instead.');
await agylenCard.locator('button:has-text("Reject")').click();
await page.waitForFunction(() => document.querySelector('.page > .banner-success')?.textContent.includes('Rejected Agylen'));
const rejectBanner = await page.locator('.page > .banner-success').innerText();
record('UI-13', 'Reject with note succeeds', 'banner says Rejected Agylen and shows dates', rejectBanner, rejectBanner.includes('Rejected Agylen'));
await page.waitForFunction(() => document.querySelectorAll('.queue-card').length === 2);
await shot(page, '08-manager-after-reject.png', true);

const nizamCard = page.locator('.queue-card', { hasText: 'Nizam' });
await nizamCard.locator('textarea').fill('Approved — enjoy the wedding!');
await nizamCard.locator('button:has-text("Approve")').click();
await page.waitForFunction(() => document.querySelector('.page > .banner-success')?.textContent.includes('Approved Nizam'));
await page.waitForFunction(() => document.querySelectorAll('.queue-card').length === 1);
record('UI-14', 'Approve with note succeeds', 'banner says Approved Nizam, queue shrinks to 1', 'ok', true);
await shot(page, '09-manager-after-approve.png', true);

await page.click('button.filter-btn:has-text("Approved")');
await page.waitForFunction(() => document.querySelectorAll('table.data tbody tr').length === 2);
record('UI-15', 'Status filter works', 'Approved filter shows 2 rows', '2 rows', true);
await shot(page, '10-manager-filter-approved.png', true);
await page.click('button.filter-btn:has-text("All")');

// --- Employee comes back later ---
await page.click('button:has-text("Sign out")');
await page.waitForSelector('text=Sign in');
await page.click('button.demo-account:has-text("Agylen")');
await page.click('button[type=submit]');
await page.waitForSelector('text=Hi Agylen');
await page.waitForSelector('table.data tbody tr');
const agylenRow = await page.locator('table.data tbody tr', { hasText: 'Spring break with family' }).innerText();
record('UI-16', 'Employee sees saved rejection + manager note after signing back in', 'Rejected + Launch week note', agylenRow, agylenRow.includes('Rejected') && agylenRow.includes('Launch week'));
const pendingAfter = await page.locator('.stat-card', { hasText: 'Pending approval' }).innerText();
record('UI-17', 'Balance released after rejection', 'pending approval back to 3 days', pendingAfter, /3\s*days/.test(pendingAfter.replace(/\n/g, ' ')));
await shot(page, '11-employee-sees-rejection-note.png', true);

// --- Nizam sees approval ---
await page.click('button:has-text("Sign out")');
await page.waitForSelector('text=Sign in');
await page.click('button.demo-account:has-text("Nizam")');
await page.click('button[type=submit]');
await page.waitForSelector('text=Hi Nizam');
await page.waitForSelector('table.data tbody tr');
const nizamRow = await page.locator('table.data tbody tr', { hasText: "Cousin's wedding" }).innerText();
record('UI-18', 'Nizam sees saved approval + manager note', 'Approved + enjoy the wedding note', nizamRow, nizamRow.includes('Approved') && nizamRow.includes('enjoy the wedding'));
await shot(page, '12-employee-nizam-approved.png', true);

// --- Session survives reload ---
await page.reload({ waitUntil: 'networkidle' });
await page.waitForSelector('text=Hi Nizam');
record('UI-19', 'Signed-in session survives a page reload', 'dashboard shown after reload', 'visible', true);

const resourceLogs = consoleErrors.filter((line) => line.startsWith('Failed to load resource:'));
const realErrors = consoleErrors.filter((line) => !line.startsWith('Failed to load resource:'));
console.log(`NOTE | ${resourceLogs.length} browser resource log line(s) ignored (network responses to intentional 4xx checks):`);
for (const line of resourceLogs) console.log(`NOTE | resource: ${line}`);
record('UI-20', 'No uncaught JS or page errors in the browser', '0 JS/page errors', realErrors.join(' ; ') || '0 JS/page errors', realErrors.length === 0);

await browser.close();
console.log(`SUMMARY | failures=${failures}`);
process.exit(failures > 0 ? 1 : 0);
