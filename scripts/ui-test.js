// اختبار الواجهة في متصفح حقيقي: يدخل، يزور كل شاشة، ويجرب بيعًا كاملًا
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const PORT = 4001;
const DB_FILE = '/tmp/pharmacy-ui.db';
const SHOTS = process.env.SHOTS_DIR || '/downloads/shots';
const BASE = 'http://127.0.0.1:' + PORT;
const errors = [];

function removeDb() {
  for (const suffix of ['', '-wal', '-shm']) {
    const file = DB_FILE + suffix;
    if (fs.existsSync(file)) fs.unlinkSync(file);
  }
}

async function waitForServer() {
  for (let i = 0; i < 80; i++) {
    try {
      const response = await fetch(BASE + '/api/health');
      if (response.ok) return true;
    } catch (error) {
      // لسه بيقوم
    }
    await new Promise(function (resolve) {
      setTimeout(resolve, 300);
    });
  }
  return false;
}

async function run() {
  removeDb();
  if (!fs.existsSync(SHOTS)) fs.mkdirSync(SHOTS, { recursive: true });
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: Object.assign({}, process.env, { PORT: String(PORT), DB_PATH: DB_FILE }),
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let serverLog = '';
  server.stdout.on('data', function (chunk) {
    serverLog = serverLog + chunk.toString();
  });
  server.stderr.on('data', function (chunk) {
    serverLog = serverLog + chunk.toString();
  });

  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none']
  });

  try {
    const ready = await waitForServer();
    if (!ready) {
      console.log('SERVER_NOT_READY');
      console.log(serverLog);
      return;
    }
    const page = await browser.newPage();
    await page.setViewport({ width: 1360, height: 900 });
    page.on('console', function (message) {
      if (message.type() === 'error') errors.push('console: ' + message.text());
    });
    page.on('pageerror', function (error) {
      errors.push('pageerror: ' + error.message);
    });
    page.on('requestfailed', function (request) {
      errors.push('requestfailed: ' + request.url() + ' ' + (request.failure() ? request.failure().errorText : ''));
    });

    await page.goto(BASE, { waitUntil: 'networkidle2' });
    await page.screenshot({ path: SHOTS + '/01-login.png' });
    await page.type('#login-username', 'admin');
    await page.type('#login-password', 'admin123');
    await Promise.all([page.click('#login-submit'), page.waitForSelector('.stat-grid', { timeout: 15000 })]);
    await new Promise(function (resolve) {
      setTimeout(resolve, 800);
    });
    await page.screenshot({ path: SHOTS + '/02-dashboard.png', fullPage: true });
    console.log('dashboard: ok');

    const routes = ['products', 'batches', 'inventory', 'suppliers', 'purchases', 'customers', 'sales', 'closing', 'offers', 'expenses', 'returns', 'alerts', 'reports', 'users', 'settings', 'audit', 'docs', 'help'];
    for (let i = 0; i < routes.length; i++) {
      const route = routes[i];
      await page.evaluate(function (name) {
        location.hash = '#/' + name;
      }, route);
      await new Promise(function (resolve) {
        setTimeout(resolve, 1400);
      });
      const text = await page.$eval('#view', function (element) {
        return element.innerText.slice(0, 120);
      });
      const empty = text.trim().length < 5;
      console.log(route + ': ' + (empty ? 'EMPTY' : 'ok') + ' — ' + text.replace(/\n/g, ' ').slice(0, 60));
      if (empty) errors.push('route empty: ' + route);
      await page.screenshot({ path: SHOTS + '/10-' + route + '.png', fullPage: true });
    }

    // نقطة البيع: بيع كامل
    await page.evaluate(function () {
      location.hash = '#/pos';
    });
    await page.waitForSelector('#pos-grid .product-tile', { timeout: 15000 });
    await new Promise(function (resolve) {
      setTimeout(resolve, 600);
    });
    await page.type('#pos-search', 'بنادول');
    await new Promise(function (resolve) {
      setTimeout(resolve, 900);
    });
    const tiles = await page.$$('#pos-grid .product-tile:not([disabled])');
    console.log('pos tiles: ' + tiles.length);
    await tiles[0].click();
    await new Promise(function (resolve) {
      setTimeout(resolve, 400);
    });
    await page.screenshot({ path: SHOTS + '/20-pos-cart.png', fullPage: true });
    const cartText = await page.$eval('#cart-body', function (element) {
      return element.innerText;
    });
    console.log('cart has lines: ' + (cartText.indexOf('بنادول') >= 0));
    await page.click('#pay-btn');
    await page.waitForSelector('.modal .receipt', { timeout: 15000 });
    await new Promise(function (resolve) {
      setTimeout(resolve, 600);
    });
    await page.screenshot({ path: SHOTS + '/21-receipt.png' });
    const receiptText = await page.$eval('.modal .receipt', function (element) {
      return element.innerText;
    });
    console.log('receipt: ' + receiptText.split('\n').slice(0, 4).join(' | '));
    await page.click('.modal [data-modal-close]');

    // المرتجعات: فتح نموذج مرتجع
    await page.evaluate(function () {
      location.hash = '#/returns';
    });
    await new Promise(function (resolve) {
      setTimeout(resolve, 1200);
    });
    await page.click('#new-return');
    await page.waitForSelector('#return-invoice');
    const invoiceNo = await page.evaluate(async function () {
      const response = await fetch('/api/sales?per_page=1');
      const data = await response.json();
      return data.items[0].invoice_no;
    });
    await page.type('#return-invoice', invoiceNo);
    await page.keyboard.press('Enter');
    await new Promise(function (resolve) {
      setTimeout(resolve, 1200);
    });
    await page.screenshot({ path: SHOTS + '/22-return-form.png' });
    const returnFormText = await page.$eval('#return-sale-box', function (element) {
      return element.innerText.slice(0, 100);
    });
    console.log('return form: ' + returnFormText.replace(/\n/g, ' '));
    await page.click('.modal [data-modal-close]');

    // شاشة الأصناف: فتح تفاصيل صنف
    await page.evaluate(function () {
      location.hash = '#/products';
    });
    await page.waitForSelector('[data-view]', { timeout: 15000 });
    await new Promise(function (resolve) {
      setTimeout(resolve, 700);
    });
    await page.click('[data-view]');
    await page.waitForSelector('.modal .barcode-box svg', { timeout: 10000 });
    await page.screenshot({ path: SHOTS + '/23-product-detail.png' });
    console.log('product detail barcode: ok');
    await page.evaluate(function () {
      const button = document.querySelector('.modal [data-modal-close]');
      if (button) button.click();
    });

    // الموبايل
    const mobile = await browser.newPage();
    await mobile.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await mobile.goto(BASE, { waitUntil: 'networkidle2' });
    await mobile.evaluate(function () {
      document.getElementById('login-username').value = 'admin';
      document.getElementById('login-password').value = 'admin123';
      document.getElementById('login-form').dispatchEvent(new Event('submit', { cancelable: true }));
    });
    await mobile.waitForSelector('.stat-grid', { timeout: 15000 });
    await new Promise(function (resolve) {
      setTimeout(resolve, 900);
    });
    await mobile.screenshot({ path: SHOTS + '/30-mobile-dashboard.png', fullPage: true });
    await mobile.evaluate(function () {
      location.hash = '#/pos';
    });
    await mobile.waitForSelector('.product-tile', { timeout: 15000 });
    await new Promise(function (resolve) {
      setTimeout(resolve, 700);
    });
    await mobile.screenshot({ path: SHOTS + '/31-mobile-pos.png', fullPage: true });
    const mobileTiles = await mobile.$$('.product-tile:not([disabled])');
    await mobile.evaluate(function () {
      const tile = document.querySelector('.product-tile:not([disabled])');
      if (tile) tile.click();
    });
    await new Promise(function (resolve) {
      setTimeout(resolve, 400);
    });
    await mobile.evaluate(function () {
      const bar = document.querySelector('#mobile-cart-bar');
      if (bar) bar.click();
    });
    await new Promise(function (resolve) {
      setTimeout(resolve, 600);
    });
    await mobile.screenshot({ path: SHOTS + '/32-mobile-cart.png' });
    const overflow = await mobile.evaluate(function () {
      return document.documentElement.scrollWidth - document.documentElement.clientWidth;
    });
    console.log('mobile horizontal overflow: ' + overflow);

    const darkPage = await browser.newPage();
    await darkPage.setViewport({ width: 1360, height: 900 });
    await darkPage.goto(BASE, { waitUntil: 'networkidle2' });
    await darkPage.evaluate(function () {
      localStorage.setItem('atta-theme', 'dark');
    });
    await darkPage.reload({ waitUntil: 'networkidle2' });
    await new Promise(function (resolve) {
      setTimeout(resolve, 800);
    });
    await darkPage.screenshot({ path: SHOTS + '/40-dark.png', fullPage: true });
    await darkPage.evaluate(function () {
      localStorage.setItem('atta-theme', 'light');
    });

    console.log('--- errors: ' + errors.length);
    for (const error of errors.slice(0, 25)) {
      console.log(error);
    }
  } catch (error) {
    console.log('TEST_FAILED: ' + error.message);
    console.log(String(error.stack || '').split('\n').slice(0,4).join('\n'));
    console.log(serverLog.slice(-1500));
  } finally {
    await browser.close();
    server.kill('SIGTERM');
  }
}

run();
