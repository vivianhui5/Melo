import { Builder, By, until } from 'selenium-webdriver';
import 'chromedriver';

describe('Authentication E2E Tests', () => {
  let driver;
  const baseUrl = 'http://localhost:3000/login';
  const existingEmail = process.env.TEST_EXISTING_EMAIL || 'testuser@example.com';
  const existingPassword = process.env.TEST_EXISTING_PASSWORD || 'testpassword';
  const nonExistentEmail = 'nonexistentuser_' + Date.now() + '@example.com';
  const nonExistentPassword = 'wrongpassword';
  const newEmail = 'newuser_' + Date.now() + '@example.com';
  const newPassword = 'newuserpassword';
  const newUsername = 'newuser' + Math.floor(Math.random() * 10000);

  beforeAll(async () => {
    driver = await new Builder().forBrowser('chrome').build();
  });

  afterAll(async () => {
    if (driver) await driver.quit();
  });

  async function fillAndSubmitLogin(email, password) {
    await driver.get(baseUrl);
    await driver.wait(until.elementLocated(By.name('email')), 5000);
    await driver.findElement(By.name('email')).clear();
    await driver.findElement(By.name('email')).sendKeys(email);
    await driver.findElement(By.name('password')).clear();
    await driver.findElement(By.name('password')).sendKeys(password);
    await driver.findElement(By.css('button[type="submit"]')).click();
  }

  async function fillAndSubmitSignUp(email, password, username) {
    await driver.get(baseUrl);
    await driver.wait(until.elementLocated(By.css('button[type="button"]')), 5000);
    // Switch to sign up mode
    await driver.findElement(By.css('button[type="button"]')).click();
    await driver.wait(until.elementLocated(By.name('email')), 5000);
    await driver.findElement(By.name('email')).clear();
    await driver.findElement(By.name('email')).sendKeys(email);
    await driver.findElement(By.name('username')).clear();
    await driver.findElement(By.name('username')).sendKeys(username);
    await driver.findElement(By.name('password')).clear();
    await driver.findElement(By.name('password')).sendKeys(password);
    await driver.findElement(By.css('button[type="submit"]')).click();
  }

  it('should allow an existing user to sign in', async () => {
    await fillAndSubmitLogin(existingEmail, existingPassword);
    // Wait for redirect to home page (should not be on /login)
    await driver.wait(until.urlIs('http://localhost:3000/'), 5000);
    // Optionally check for a user-specific element
    const body = await driver.findElement(By.tagName('body'));
    const bodyText = await body.getText();
    expect(bodyText.toLowerCase()).not.toContain('sign in');
  });

  it('should not allow a non-existent user to sign in', async () => {
    await fillAndSubmitLogin(nonExistentEmail, nonExistentPassword);
    // Wait for error or for the page to remain on /login
    await driver.wait(until.urlIs(baseUrl), 5000);
    const body = await driver.findElement(By.tagName('body'));
    const bodyText = await body.getText();
    expect(bodyText.toLowerCase()).toContain('failed to sign in');
  });

  it('should allow a new user to sign up and then sign in', async () => {
    await fillAndSubmitSignUp(newEmail, newPassword, newUsername);
    // Wait for redirect to home page
    await driver.wait(until.urlIs('http://localhost:3000/'), 5000);
    // Log out if possible (optional, depends on your UI)
    // Now try to log in again
    await driver.get('http://localhost:3000/login');
    await fillAndSubmitLogin(newEmail, newPassword);
    await driver.wait(until.urlIs('http://localhost:3000/'), 5000);
    const body = await driver.findElement(By.tagName('body'));
    const bodyText = await body.getText();
    expect(bodyText.toLowerCase()).not.toContain('sign in');
  });
}); 