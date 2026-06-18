// cypress/support/commands.js
// Custom commands — reusable actions DRY across all specs

// ─── AUTH COMMANDS ─────────────────────────────────────────────────

/**
 * Login via API (not UI) — faster, more reliable for test setup
 * Stores token in localStorage to simulate logged-in state
 */
Cypress.Commands.add('loginByApi', (email, password) => {
  const credentials = {
    email: email || Cypress.env('VALID_EMAIL'),
    password: password || Cypress.env('VALID_PASSWORD')
  };

  cy.request({
    method: 'POST',
    url: `${Cypress.env('API_URL')}/auth/login`,
    body: credentials,
    failOnStatusCode: true
  }).then((response) => {
    expect(response.status).to.eq(200);
    expect(response.body.token).to.be.a('string');

    // Store token for API calls in tests
    window.localStorage.setItem('authToken', response.body.token);
    Cypress.env('authToken', response.body.token);

    cy.log(`[AUTH] Logged in as ${credentials.email}`);
  });
});

/**
 * Logout via API
 */
Cypress.Commands.add('logout', () => {
  cy.request({
    method: 'POST',
    url: `${Cypress.env('API_URL')}/auth/logout`,
    headers: { Authorization: `Bearer ${Cypress.env('authToken')}` },
    failOnStatusCode: false
  });
  window.localStorage.removeItem('authToken');
  Cypress.env('authToken', null);
});

/**
 * Reset DB to clean state — call in beforeEach for test isolation
 */
Cypress.Commands.add('resetDatabase', () => {
  cy.task('resetDatabase');
  cy.log('[DB] Reset to initial state');
});

// ─── API HELPER COMMANDS ───────────────────────────────────────────

/**
 * Make authenticated API request with current token
 */
Cypress.Commands.add('apiRequest', (method, endpoint, body = null) => {
  return cy.request({
    method,
    url: `${Cypress.env('API_URL')}${endpoint}`,
    headers: {
      Authorization: `Bearer ${Cypress.env('authToken')}`,
      'Content-Type': 'application/json'
    },
    body,
    failOnStatusCode: false
  });
});

/**
 * Get account balance via API — useful for before/after assertions
 */
Cypress.Commands.add('getAccountBalance', (accountId) => {
  return cy.apiRequest('GET', `/accounts/${accountId}/balance`)
    .its('body.balance');
});

// ─── ASSERTION SHORTCUTS ──────────────────────────────────────────

/**
 * Assert response contains no sensitive fields
 */
Cypress.Commands.add('assertNoSensitiveData', (response) => {
  const body = JSON.stringify(response.body);
  expect(body).to.not.include('password');
  expect(body).to.not.include('hash');
  expect(body).to.not.include('secret');
  cy.log('[SECURITY] No sensitive data leaked in response');
});

// Before each test — attach token to all outgoing requests
beforeEach(() => {
  // Preserve localStorage across tests (needed for token)
  Cypress.Cookies.preserveOnce('session_id');
});
