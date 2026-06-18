const { defineConfig } = require('cypress');

module.exports = defineConfig({
  e2e: {
    baseUrl: process.env.CYPRESS_BASE_URL || 'http://localhost:3000',
    specPattern: 'cypress/integration/**/*.cy.js',
    supportFile: 'cypress/support/commands.js',
    videosFolder: 'cypress/videos',
    screenshotsFolder: 'cypress/screenshots',

    // Retry failing tests — critical for CI stability
    retries: {
      runMode: 2,    // retry twice in CI
      openMode: 0    // no retry in interactive mode
    },

    // Test isolation: each test starts fresh
    testIsolation: true,

    // Timeouts
    defaultCommandTimeout: 10000,
    requestTimeout: 10000,
    responseTimeout: 30000,
    pageLoadTimeout: 30000,

    // Reporter for Azure DevOps integration
    reporter: 'junit',
    reporterOptions: {
      mochaFile: 'cypress/reports/TEST-[hash].xml',
      toConsole: true
    },

    setupNodeEvents(on, config) {
      // Task: reset DB before test runs
      on('task', {
        resetDatabase() {
          const http = require('http');
          return new Promise((resolve, reject) => {
            const req = http.request({
              hostname: 'localhost',
              port: 3000,
              path: '/api/test/reset',
              method: 'POST'
            }, (res) => {
              resolve({ status: res.statusCode });
            });
            req.on('error', reject);
            req.end();
          });
        }
      });

      // Code coverage (if using Istanbul)
      // require('@cypress/code-coverage/task')(on, config);

      return config;
    }
  },
  env: {
    API_URL: process.env.CYPRESS_API_URL || 'http://localhost:3000/api',
    VALID_EMAIL: 'james@banktest.com',
    VALID_PASSWORD: 'BankTest@123',
    ACCOUNT_SAVINGS: 'acc_001',
    ACCOUNT_CURRENT: 'acc_002'
  }
});
