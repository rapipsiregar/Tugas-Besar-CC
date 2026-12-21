import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('C:/Users/rafif/.gemini/config/plugins/playwright/node_modules/playwright');

const BASE_URL = process.env.BASE_URL || 'http://localhost:8080';

async function launchBrowser() {
  for (const opts of [{ channel: 'chrome', headless: true }, { channel: 'msedge', headless: true }, { headless: true }]) {
    try {
      return await chromium.launch(opts);
    } catch (_) {}
  }
  throw new Error('Tidak dapat meluncurkan browser Chromium/Chrome/Edge.');
}

async function run() {
  const browser = await launchBrowser();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  try {
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page.waitForSelector('.room-card');

    // 1. R-02: Zero em-dash anywhere in title or body text
    const title = await page.title();
    const bodyText = await page.locator('body').innerText();
    assert.equal(title.includes('\u2014'), false, `Title mengandung em-dash (R-02): ${title}`);
    assert.equal(bodyText.includes('\u2014'), false, 'Teks halaman mengandung em-dash (R-02)');

    // 2. R-01: No default CSS linear-gradient on .topbar
    const topbarBgImage = await page.locator('.topbar').evaluate((el) => getComputedStyle(el).backgroundImage);
    assert.equal(topbarBgImage, 'none', `Topbar masih menggunakan gradient default (R-01): ${topbarBgImage}`);

    // 3. R-21 & R-34: Working Light/Dark theme toggle
    const themeBtn = page.locator('#btn-theme-toggle');
    assert.equal(await themeBtn.count(), 1, 'Tombol toggle tema #btn-theme-toggle wajib tersedia (R-21)');
    await themeBtn.click();
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
    await themeBtn.click();
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');

    // 4. Responsive breakpoints (1440, 768, 390): zero horizontal overflow & >=44x44px tap targets
    for (const vp of [
      { width: 1440, height: 900 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(120);

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      assert.ok(
        overflow.scrollWidth <= overflow.innerWidth,
        `Horizontal overflow pada lebar ${vp.width}px: scrollWidth=${overflow.scrollWidth} > innerWidth=${overflow.innerWidth}`
      );

      const undersized = await page.evaluate(() => {
        const bad = [];
        for (const btn of document.querySelectorAll('button')) {
          const style = getComputedStyle(btn);
          if (style.display === 'none' || style.visibility === 'hidden') continue;
          const r = btn.getBoundingClientRect();
          if (r.width === 0 && r.height === 0) continue;
          if (Math.round(r.height) < 44 || Math.round(r.width) < 44) {
            bad.push(`${btn.textContent.trim() || btn.id} (${Math.round(r.width)}x${Math.round(r.height)})`);
          }
        }
        return bad;
      });
      assert.deepEqual(
        undersized,
        [],
        `Tap target < 44x44px pada viewport ${vp.width}px: ${undersized.join(', ')}`
      );
    }

    await page.setViewportSize({ width: 1440, height: 900 });

    // 5. Room filter pills & Pilih Ruang
    await page.locator('[data-room-filter="Studio"]').click();
    assert.equal(await page.locator('.room-card').count(), 2);
    await page.locator('[data-room-filter=""]').click();
    assert.equal(await page.locator('.room-card').count(), 6);
    await page.locator('.room-card').first().locator('button').click();
    assert.notEqual(await page.locator('#room_id').inputValue(), '');

    // 6. Invalid submit -> aria-invalid="true" on empty booker_name
    await page.locator('#btn-submit-booking').click();
    assert.equal(await page.locator('#booker_name').getAttribute('aria-invalid'), 'true');

    // 7. Full CRUD + 409 Double Booking + Workflow + Modal Dialogs
    const testDate = '2096-08-17';
    await page.locator('#booker_name').fill('Zahra Talitha Putri');
    await page.locator('#booker_unit').fill('101012300192');
    await page.locator('#purpose').fill('Uji E2E Playwright Reservasi');
    await page.locator('#date').fill(testDate);
    await page.locator('#start_time').fill('09:00');
    await page.locator('#end_time').fill('10:30');
    await page.locator('#btn-submit-booking').click();

    await page.waitForFunction(
      (d) => document.querySelector('#reservations-tbody')?.innerText.includes(d),
      testDate
    );

    // Attempt overlapping booking on same room & date -> 409 banner visible
    await page.locator('.room-card').first().locator('button').click();
    await page.locator('#booker_name').fill('Rafhan Mazaya');
    await page.locator('#booker_unit').fill('101012300238');
    await page.locator('#purpose').fill('Uji Bentrok E2E');
    await page.locator('#date').fill(testDate);
    await page.locator('#start_time').fill('09:30');
    await page.locator('#end_time').fill('11:00');
    await page.locator('#btn-submit-booking').click();

    await page.locator('#booking-conflict-banner').waitFor({ state: 'visible' });
    const conflictText = await page.locator('#booking-conflict-banner').innerText();
    assert.ok(conflictText.includes('Bentrok jadwal'), `Banner konflik tidak sesuai: ${conflictText}`);

    // Filter to testDate row
    await page.locator('#filter-date').fill(testDate);
    await page.locator('#filter-form button[type="submit"]').click();
    await page.waitForTimeout(200);

    const row = page.locator('#reservations-tbody tr').first();
    // Edit dialog
    await row.getByRole('button', { name: 'Edit' }).click();
    assert.equal(await page.locator('#edit-dialog').evaluate((d) => d.open), true);
    await page.locator('#edit-purpose').fill('Uji E2E Diedit');
    await page.locator('#edit-save-btn').click();
    await page.waitForFunction(() => !document.getElementById('edit-dialog').open);
    await page.waitForFunction(() =>
      document.querySelector('#reservations-tbody')?.innerText.includes('Uji E2E Diedit')
    );

    // Pending -> Confirmed -> Completed
    await row.getByRole('button', { name: 'Konfirmasi' }).click();
    await page.waitForFunction(() =>
      document.querySelector('#reservations-tbody .status-badge')?.textContent === 'Confirmed'
    );
    await row.getByRole('button', { name: 'Selesai' }).click();
    await page.waitForFunction(() =>
      document.querySelector('#reservations-tbody .status-badge')?.textContent === 'Completed'
    );

    // Delete dialog
    await row.getByRole('button', { name: 'Hapus' }).click();
    assert.equal(await page.locator('#delete-dialog').evaluate((d) => d.open), true);
    await page.locator('#delete-dialog button[value="confirm"]').click();
    await page.waitForFunction(() => !document.getElementById('delete-dialog').open);
    await page.locator('#btn-clear-filter').click();

    // 8. 5x Ping Load Balancer telemetry button -> >= 2 distinct containers & toast anchored bottom-right
    await page.locator('#btn-lb-test').click();
    await page.waitForFunction(() => document.querySelectorAll('.ping-chip').length === 5);
    const toastTop = await page.locator('.toast').last().evaluate((el) => el.getBoundingClientRect().top);
    const vh = await page.evaluate(() => window.innerHeight);
    assert.ok(toastTop > vh / 2, `Toast harus berada di kanan-bawah viewport, bukan menutupi header atas (top=${toastTop}, vh=${vh})`);
    const chips = await page.locator('.ping-chip').allInnerTexts();
    const containerIds = new Set(chips.map((c) => c.split(': ')[1]));
    assert.ok(
      containerIds.size >= 2,
      `Ping LB harus menampilkan >= 2 kontainer berbeda, ditemukan: ${chips.join(', ')}`
    );

    const unexpectedConsoleErrors = consoleErrors.filter(
      (msg) => !msg.includes('status of 409 (CONFLICT)')
    );
    assert.deepEqual(
      unexpectedConsoleErrors,
      [],
      `Unexpected console errors ditemukan: ${unexpectedConsoleErrors.join('; ')}`
    );
    assert.equal(
      consoleErrors.filter((msg) => msg.includes('status of 409 (CONFLICT)')).length,
      1,
      'Harus tepat 1 respons HTTP 409 dari skenario uji double-booking'
    );
    assert.deepEqual(pageErrors, [], `Page errors ditemukan: ${pageErrors.join('; ')}`);

    console.log('PASS: Seluruh uji Playwright E2E + antislop UI + 3-breakpoint responsive berhasil!');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error('FAIL:', err.message);
  process.exit(1);
});
