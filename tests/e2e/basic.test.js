const { Builder, By, until } = require('selenium-webdriver');
require('chromedriver');

describe('Basic Selenium Test', () => {
  let driver;

  beforeAll(async () => {
    driver = await new Builder().forBrowser('chrome').build();
  });

  afterAll(async () => {
    if (driver) await driver.quit();
  });

  it('should show the login prompt for unauthenticated users', async () => {
    await driver.get('http://localhost:3000');
    // Wait for the page to load and look for the login prompt
    const body = await driver.findElement(By.tagName('body'));
    const bodyText = await body.getText();
    expect(bodyText).toContain('Please log in to view reviews');
  });
}); 