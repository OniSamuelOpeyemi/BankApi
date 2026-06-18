// cypress/integration/auth/login.cy.js
// Full authentication test suite — smoke + regression coverage

describe('Authentication — Login Flow', () => {

  beforeEach(() => {
    cy.resetDatabase();
    // Intercept login API to observe it (NOT stub — real API running)
    cy.intercept('POST', '**/api/auth/login').as('loginRequest');
  });

  // ─── SMOKE TESTS (@smoke) — run on every commit ──────────────────

  context('@smoke — Critical path', () => {

    it('allows valid user to log in and receive JWT token', () => {
      cy.request({
        method: 'POST',
        url: `${Cypress.env('API_URL')}/auth/login`,
        body: {
          email: Cypress.env('VALID_EMAIL'),
          password: Cypress.env('VALID_PASSWORD')
        }
      }).then((response) => {
        // Status
        expect(response.status).to.eq(200);

        // Token structure
        expect(response.body.token).to.be.a('string');
        expect(response.body.token.split('.')).to.have.lengthOf(3); // JWT = header.payload.sig

        // Expiry
        expect(response.body.expiresIn).to.eq(3600);

        // User object
        expect(response.body.user).to.include.keys('id', 'name', 'email', 'role');
        expect(response.body.user.email).to.eq(Cypress.env('VALID_EMAIL'));
      });
    });

    it('rejects invalid password with 401', () => {
      cy.request({
        method: 'POST',
        url: `${Cypress.env('API_URL')}/auth/login`,
        body: { email: Cypress.env('VALID_EMAIL'), password: 'WRONGPASSWORD' },
        failOnStatusCode: false
      }).then((response) => {
        expect(response.status).to.eq(401);
        expect(response.body.error).to.eq('Invalid credentials');
      });
    });

    it('rejects request with missing password field with 400', () => {
      cy.request({
        method: 'POST',
        url: `${Cypress.env('API_URL')}/auth/login`,
        body: { email: Cypress.env('VALID_EMAIL') },
        failOnStatusCode: false
      }).then((response) => {
        expect(response.status).to.eq(400);
      });
    });

  });

  // ─── SECURITY TESTS ──────────────────────────────────────────────

  context('@security — Security edge cases', () => {

    it('does not leak password hash in response', () => {
      cy.request({
        method: 'POST',
        url: `${Cypress.env('API_URL')}/auth/login`,
        body: { email: Cypress.env('VALID_EMAIL'), password: Cypress.env('VALID_PASSWORD') }
      }).then((response) => {
        const responseString = JSON.stringify(response.body);
        expect(responseString).to.not.include('password');
        expect(responseString).to.not.include('$2b$'); // bcrypt hash signature
        expect(responseString).to.not.include('hash');
      });
    });

    it('returns generic error for non-existent email (prevents email enumeration)', () => {
      cy.request({
        method: 'POST',
        url: `${Cypress.env('API_URL')}/auth/login`,
        body: { email: 'doesnotexist@bank.com', password: 'anything' },
        failOnStatusCode: false
      }).then((response) => {
        expect(response.status).to.eq(401);
        // Must be same message as wrong password — prevents user enumeration
        expect(response.body.error).to.eq('Invalid credentials');
      });
    });

    it('blocks account after 5 failed login attempts (brute force protection)', () => {
      const failedLogin = () => cy.request({
        method: 'POST',
        url: `${Cypress.env('API_URL')}/auth/login`,
        body: { email: Cypress.env('VALID_EMAIL'), password: 'wrong' },
        failOnStatusCode: false
      });

      // 5 failed attempts
      Cypress._.times(5, () => failedLogin());

      // 6th attempt should be blocked
      failedLogin().then((response) => {
        expect(response.status).to.eq(429);
        expect(response.body.error).to.include('locked');
      });
    });

    it('rejects SQL injection payload', () => {
      cy.request({
        method: 'POST',
        url: `${Cypress.env('API_URL')}/auth/login`,
        body: { email: "' OR 1=1 --", password: 'anything' },
        failOnStatusCode: false
      }).then((response) => {
        expect(response.status).to.not.eq(200);
        // Must not expose DB internals
        expect(JSON.stringify(response.body).toLowerCase()).to.not.include('sql');
        expect(JSON.stringify(response.body).toLowerCase()).to.not.include('sqlite');
      });
    });

    it('rejects request without Content-Type header gracefully', () => {
      cy.request({
        method: 'POST',
        url: `${Cypress.env('API_URL')}/auth/login`,
        headers: { 'Content-Type': 'text/plain' },
        body: 'email=james@bank.com&password=test',
        failOnStatusCode: false
      }).then((response) => {
        expect([400, 401, 415]).to.include(response.status);
      });
    });

    it('validates JWT token is required on protected routes', () => {
      cy.request({
        method: 'GET',
        url: `${Cypress.env('API_URL')}/accounts`,
        failOnStatusCode: false
      }).then((response) => {
        expect(response.status).to.eq(401);
      });
    });

    it('rejects tampered JWT token', () => {
      cy.request({
        method: 'GET',
        url: `${Cypress.env('API_URL')}/accounts`,
        headers: { Authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.TAMPERED.signature' },
        failOnStatusCode: false
      }).then((response) => {
        expect(response.status).to.eq(401);
      });
    });

  });

  // ─── REGRESSION TESTS ────────────────────────────────────────────

  context('@regression — Edge cases', () => {

    it('handles empty body gracefully', () => {
      cy.request({
        method: 'POST',
        url: `${Cypress.env('API_URL')}/auth/login`,
        body: {},
        failOnStatusCode: false
      }).then((response) => {
        expect(response.status).to.eq(400);
      });
    });

    it('response time is under 500ms for login', () => {
      const start = Date.now();
      cy.request({
        method: 'POST',
        url: `${Cypress.env('API_URL')}/auth/login`,
        body: { email: Cypress.env('VALID_EMAIL'), password: Cypress.env('VALID_PASSWORD') }
      }).then(() => {
        const duration = Date.now() - start;
        expect(duration).to.be.below(500);
        cy.log(`[PERF] Login took ${duration}ms`);
      });
    });

    it('token refresh returns new valid token', () => {
      cy.loginByApi().then(() => {
        cy.apiRequest('POST', '/auth/refresh').then((response) => {
          expect(response.status).to.eq(200);
          expect(response.body.token).to.be.a('string');
          expect(response.body.token).to.not.eq(Cypress.env('authToken')); // new token
        });
      });
    });

  });

});
