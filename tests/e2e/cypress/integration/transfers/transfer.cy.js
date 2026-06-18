// cypress/integration/transfers/transfer.cy.js
// Fund transfer test suite — business-critical banking logic

describe('Fund Transfers', () => {

  let savingsBalanceBefore;
  let currentBalanceBefore;

  beforeEach(() => {
    cy.resetDatabase();
    cy.loginByApi();

    // Capture baseline balances before each test
    cy.getAccountBalance(Cypress.env('ACCOUNT_SAVINGS')).then((bal) => {
      savingsBalanceBefore = bal;
    });
    cy.getAccountBalance(Cypress.env('ACCOUNT_CURRENT')).then((bal) => {
      currentBalanceBefore = bal;
    });

    // Intercept transfer API to monitor requests
    cy.intercept('POST', '**/api/transfers').as('transferRequest');
  });

  // ─── HAPPY PATH ──────────────────────────────────────────────────

  context('Happy path — valid transfers', () => {

    it('completes a valid transfer and deducts from source account', () => {
      const transferAmount = 10000;

      cy.apiRequest('POST', '/transfers', {
        fromAccountId: Cypress.env('ACCOUNT_SAVINGS'),
        toAccountId: Cypress.env('ACCOUNT_CURRENT'),
        amount: transferAmount,
        description: 'Test savings to current'
      }).then((response) => {
        // Response checks
        expect(response.status).to.eq(201);
        expect(response.body.transaction.id).to.be.a('string').and.match(/^txn_/);
        expect(response.body.transaction.status).to.eq('completed');
        expect(response.body.transaction.amount).to.eq(transferAmount);
        expect(response.body.transaction.createdAt).to.be.a('string');

        // After transfer — verify source account deducted
        cy.getAccountBalance(Cypress.env('ACCOUNT_SAVINGS')).then((newBalance) => {
          const expectedBalance = parseFloat((savingsBalanceBefore - transferAmount).toFixed(2));
          expect(newBalance).to.eq(expectedBalance);
          cy.log(`[TRANSFER] Before: ₦${savingsBalanceBefore.toLocaleString()}, After: ₦${newBalance.toLocaleString()}`);
        });

        // Verify destination account credited
        cy.getAccountBalance(Cypress.env('ACCOUNT_CURRENT')).then((newBalance) => {
          const expectedBalance = parseFloat((currentBalanceBefore + transferAmount).toFixed(2));
          expect(newBalance).to.eq(expectedBalance);
        });
      });
    });

    it('creates an auditable transaction record', () => {
      cy.apiRequest('POST', '/transfers', {
        fromAccountId: Cypress.env('ACCOUNT_SAVINGS'),
        toAccountId: Cypress.env('ACCOUNT_CURRENT'),
        amount: 5000,
        description: 'Audit trail test'
      }).then((response) => {
        const txnId = response.body.transaction.id;

        // Fetch the transaction record
        cy.apiRequest('GET', `/transfers/${txnId}`).then((txnResponse) => {
          expect(txnResponse.status).to.eq(200);
          expect(txnResponse.body.id).to.eq(txnId);
          expect(txnResponse.body.amount).to.eq(5000);
          expect(txnResponse.body.description).to.eq('Audit trail test');
          expect(txnResponse.body.fromAccountId).to.eq(Cypress.env('ACCOUNT_SAVINGS'));
        });
      });
    });

    it('appears in transaction history after transfer', () => {
      cy.apiRequest('POST', '/transfers', {
        fromAccountId: Cypress.env('ACCOUNT_SAVINGS'),
        toAccountId: Cypress.env('ACCOUNT_CURRENT'),
        amount: 7500
      }).then(() => {
        cy.apiRequest('GET', `/accounts/${Cypress.env('ACCOUNT_SAVINGS')}/transactions?page=1&limit=5`)
          .then((response) => {
            expect(response.status).to.eq(200);
            expect(response.body.transactions.length).to.be.above(0);

            const latestTxn = response.body.transactions[0]; // sorted newest first
            expect(latestTxn.amount).to.eq(7500);
          });
      });
    });

  });

  // ─── BUSINESS RULES ──────────────────────────────────────────────

  context('Business rules — validation', () => {

    it('rejects transfer when insufficient funds', () => {
      cy.apiRequest('POST', '/transfers', {
        fromAccountId: Cypress.env('ACCOUNT_SAVINGS'),
        toAccountId: Cypress.env('ACCOUNT_CURRENT'),
        amount: 999999999
      }).then((response) => {
        expect(response.status).to.eq(422);
        expect(response.body.error.toLowerCase()).to.include('insufficient');
        expect(response.body.balance).to.be.a('number'); // shows current balance

        // Critical: balance must NOT have changed
        cy.getAccountBalance(Cypress.env('ACCOUNT_SAVINGS')).then((balance) => {
          expect(balance).to.eq(savingsBalanceBefore);
          cy.log('[INTEGRITY] Balance unchanged after failed transfer — correct');
        });
      });
    });

    it('rejects missing required fields with 400', () => {
      cy.apiRequest('POST', '/transfers', {
        fromAccountId: Cypress.env('ACCOUNT_SAVINGS')
        // missing toAccountId and amount
      }).then((response) => {
        expect(response.status).to.eq(400);
      });
    });

    it('rejects transfer to non-existent account with 404', () => {
      cy.apiRequest('POST', '/transfers', {
        fromAccountId: Cypress.env('ACCOUNT_SAVINGS'),
        toAccountId: 'acc_does_not_exist',
        amount: 1000
      }).then((response) => {
        expect(response.status).to.eq(404);
      });
    });

  });

  // ─── BUG DETECTION TESTS ─────────────────────────────────────────

  context('@bugs — Known vulnerability detection', () => {

    it('[BUG #1] Negative amount transfer should be rejected (funds theft vector)', () => {
      // This test DOCUMENTS BUG #1 in the app
      // A negative transfer from acc A to acc B would INCREASE acc A's balance

      cy.apiRequest('POST', '/transfers', {
        fromAccountId: Cypress.env('ACCOUNT_SAVINGS'),
        toAccountId: Cypress.env('ACCOUNT_CURRENT'),
        amount: -5000
      }).then((response) => {
        // EXPECTED: 400 Bad Request
        // ACTUAL (bug): 201 Created — funds stolen
        if (response.status === 201) {
          cy.log('⚠️ CRITICAL BUG CONFIRMED: Negative transfer accepted — potential fraud vector');
        }
        expect([400, 422]).to.include(response.status);
      });
    });

    it('[BUG #3] Transfer response should NOT leak recipient balance (data leak)', () => {
      cy.apiRequest('POST', '/transfers', {
        fromAccountId: Cypress.env('ACCOUNT_SAVINGS'),
        toAccountId: Cypress.env('ACCOUNT_CURRENT'),
        amount: 1000
      }).then((response) => {
        // EXPECTED: No toBalance in response
        // ACTUAL (bug): toBalance present — exposes recipient's financial data to sender
        if (response.body.toBalance !== undefined) {
          cy.log('⚠️ BUG CONFIRMED: Transfer response leaks recipient balance');
        }
        expect(response.body).to.not.have.property('toBalance');
      });
    });

  });

  // ─── SECURITY TESTS ──────────────────────────────────────────────

  context('@security — Authorization checks', () => {

    it('cannot transfer from another user\'s account (authorization bypass)', () => {
      // Try to transfer FROM an account we don't own
      // This would be an account belonging to the admin user
      cy.apiRequest('POST', '/transfers', {
        fromAccountId: 'acc_admin_001', // account not owned by current user
        toAccountId: Cypress.env('ACCOUNT_SAVINGS'),
        amount: 1000
      }).then((response) => {
        expect([403, 404]).to.include(response.status);
        cy.log('[SECURITY] Authorization correctly blocked cross-account transfer');
      });
    });

    it('cannot view another user\'s transaction (IDOR)', () => {
      // First create a transaction as current user
      // Then try to access a transaction that belongs to admin

      cy.apiRequest('GET', '/transfers/txn_admin_secret').then((response) => {
        expect([403, 404]).to.include(response.status);
      });
    });

    it('requires valid auth token for all transfer operations', () => {
      cy.request({
        method: 'POST',
        url: `${Cypress.env('API_URL')}/transfers`,
        body: { fromAccountId: 'acc_001', toAccountId: 'acc_002', amount: 100 },
        failOnStatusCode: false
        // No Authorization header
      }).then((response) => {
        expect(response.status).to.eq(401);
      });
    });

  });

});
