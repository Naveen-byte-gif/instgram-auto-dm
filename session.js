const puppeteer = require("puppeteer");
const fs = require("fs");
const path = require("path");

// Helper function to replace deprecated waitForTimeout
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

const COOKIES_FILE = path.join(__dirname, "cookies.json");
let browser = null;
let page = null;
let isLoggedIn = false;

async function getBrowser() {
  if (browser && browser.isConnected()) {
    return browser;
  }
  
  browser = await puppeteer.launch({
    headless: false,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-blink-features=AutomationControlled",
      "--disable-dev-shm-usage"
    ],
    defaultViewport: null,
    userDataDir: path.join(__dirname, "browser_data") // Persist browser data
  });
  
  return browser;
}

async function getPage() {
  if (page && !page.isClosed()) {
    return page;
  }
  
  const browserInstance = await getBrowser();
  page = await browserInstance.newPage();
  
  // Set user agent
  await page.setUserAgent(
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
  );
  
  await page.setViewport({ width: 1280, height: 800 });
  
  return page;
}

async function checkIfLoggedIn() {
  try {
    const currentPage = await getPage();
    await currentPage.goto("https://www.instagram.com/", {
      waitUntil: "networkidle2",
      timeout: 15000
    });
    
    await delay(2000);
    
    // Check if we're logged in by looking for login indicators
    const isLoggedIn = await currentPage.evaluate(() => {
      // Check for elements that only appear when logged in
      const homeLink = document.querySelector('a[href="/"]');
      const profileLink = document.querySelector('a[href*="/accounts/edit/"]');
      const directLink = document.querySelector('a[href*="/direct/"]');
      const loginForm = document.querySelector('input[name="username"]');
      
      // If login form exists, we're not logged in
      if (loginForm) return false;
      
      // If we see profile or direct links, we're logged in
      return !!(homeLink || profileLink || directLink);
    });
    
    return isLoggedIn;
  } catch (e) {
    return false;
  }
}

async function loadCookies() {
  try {
    if (fs.existsSync(COOKIES_FILE)) {
      const cookies = JSON.parse(fs.readFileSync(COOKIES_FILE, "utf8"));
      const currentPage = await getPage();
      await currentPage.setCookie(...cookies);
      console.log("Loaded saved cookies");
      return true;
    }
  } catch (e) {
    console.log("Could not load cookies:", e.message);
  }
  return false;
}

async function saveCookies() {
  try {
    const currentPage = await getPage();
    const cookies = await currentPage.cookies();
    fs.writeFileSync(COOKIES_FILE, JSON.stringify(cookies, null, 2));
    console.log("Saved cookies for future use");
  } catch (e) {
    console.log("Could not save cookies:", e.message);
  }
}

async function login() {
  if (isLoggedIn) {
    console.log("Already logged in, skipping login...");
    return true;
  }
  
  // Try loading cookies first
  const cookiesLoaded = await loadCookies();
  
  if (cookiesLoaded) {
    // Check if we're already logged in with loaded cookies
    const loggedIn = await checkIfLoggedIn();
    if (loggedIn) {
      console.log("Already logged in with saved session!");
      isLoggedIn = true;
      return true;
    } else {
      console.log("Saved cookies expired or invalid, logging in again...");
    }
  }
  
  console.log("Not logged in, performing login...");
  
  const currentPage = await getPage();
  
  // Navigate to login page
  await currentPage.goto("https://www.instagram.com/accounts/login/", {
    waitUntil: "networkidle2",
    timeout: 30000
  });
  
  // Wait for login form
  console.log("Waiting for login form...");
  let usernameInput, passwordInput;
  
  try {
    usernameInput = await currentPage.waitForSelector('input[name="username"]', { timeout: 10000 });
    passwordInput = await currentPage.$('input[name="password"]');
  } catch (e) {
    try {
      usernameInput = await currentPage.waitForSelector('input[type="text"]', { timeout: 5000 });
      passwordInput = await currentPage.$('input[type="password"]');
    } catch (e2) {
      throw new Error("Could not find login form");
    }
  }
  
  if (!usernameInput || !passwordInput) {
    throw new Error("Login form inputs not found");
  }
  
  console.log("Login form found, entering credentials...");
  await usernameInput.type(process.env.IG_USERNAME, { delay: 100 });
  await passwordInput.type(process.env.IG_PASSWORD, { delay: 100 });
  await delay(500);
  
  // Find and click login button
  console.log("Looking for login button...");
  let loginButton = await currentPage.$('button[type="submit"]');
  
  if (!loginButton) {
    const buttonFound = await currentPage.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button, div[role="button"]'));
      const loginBtn = buttons.find(btn => {
        const text = btn.textContent.trim().toLowerCase();
        return text.includes('log in') || text === 'log in' || text.includes('login');
      });
      if (loginBtn) {
        loginBtn.click();
        return true;
      }
      return false;
    });
    
    if (!buttonFound) {
      throw new Error("Login button not found");
    }
  } else {
    await loginButton.click();
  }
  
  console.log("Login button clicked, waiting for navigation...");
  
  // Wait for navigation
  try {
    await Promise.race([
      currentPage.waitForNavigation({ waitUntil: "networkidle2", timeout: 30000 }).catch(() => {}),
      currentPage.waitForSelector('svg[aria-label="Home"], a[href*="/direct/"], nav, a[href="/"]', { timeout: 30000 })
    ]);
  } catch (e) {
    console.log("Navigation detection timeout, waiting...");
    await delay(5000);
  }
  
  await delay(2000);
  
  // Handle prompts
  try {
    await delay(2000);
    await currentPage.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const notNowBtn = buttons.find(btn => btn.textContent.includes('Not Now'));
      if (notNowBtn) notNowBtn.click();
    });
    await delay(1000);
  } catch (e) {}
  
  try {
    await delay(1000);
    await currentPage.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const notNowBtn = buttons.find(btn => btn.textContent.includes('Not Now'));
      if (notNowBtn) notNowBtn.click();
    });
    await delay(1000);
  } catch (e) {}
  
  // Verify login was successful
  const loginSuccess = await checkIfLoggedIn();
  if (loginSuccess) {
    console.log("Login successful!");
    isLoggedIn = true;
    await saveCookies();
    return true;
  } else {
    throw new Error("Login verification failed");
  }
}

async function closeBrowser() {
  if (browser) {
    await browser.close();
    browser = null;
    page = null;
    isLoggedIn = false;
  }
}

module.exports = {
  getBrowser,
  getPage,
  login,
  checkIfLoggedIn,
  closeBrowser,
  isLoggedIn: () => isLoggedIn
};

