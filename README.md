# BankAPI Test Suite

> Industry-grade test automation project covering API, UI, security, performance and CI/CD.
> Built for hands-on learning and interview preparation.

---

## Quick Start (5 minutes)

```bash
# 1. Clone and enter project
git clone <your-repo-url>
cd bankapi-test-suite

# 2. Start the mock bank API
cd app && npm install && node server.js
# → API running at http://localhost:3000
# → Swagger docs at http://localhost:3000/docs

# 3. Run API tests (Postman/Newman)
npm install -g newman newman-reporter-htmlextra
newman run tests/api/BankAPI.postman_collection.json \
  --environment tests/api/environments/test.postman_environment.json \
  --reporters cli,htmlextra \
  --reporter-htmlextra-export reports/postman-report.html

# 4. Run Cypress E2E tests
cd tests/e2e/cypress && npm install
npx cypress run --env API_URL=http://localhost:3000/api

# 5. Run security scan (requires Snyk account)
npm install -g snyk && snyk auth
cd app && snyk test --severity-threshold=high

# 6. Run load test (requires JMeter installed)
jmeter -n -t tests/performance/bankapi-load.jmx \
  -l reports/results.jtl -e -o reports/jmeter-report \
  -Jhost=localhost -Jport=3000

# Assert SLA thresholds
python tests/performance/assert_thresholds.py reports/results.jtl
```

---

## Architecture

```
bankapi-test-suite/
├── app/                          ← Mock bank API (Express.js + JWT + bcrypt)
│   ├── server.js                 ← API with 3 seeded bugs for test discovery
│   ├── swagger.json              ← OpenAPI 3.0 spec
│   ├── Dockerfile                ← Multi-stage production build
│   └── package.json
│
├── tests/
│   ├── api/                      ← Postman
│   │   ├── BankAPI.postman_collection.json   ← 25+ test cases
│   │   └── environments/
│   │       └── test.postman_environment.json
│   │
│   ├── e2e/cypress/              ← Cypress E2E
│   │   ├── cypress.config.js
│   │   ├── cypress/integration/
│   │   │   ├── auth/login.cy.js             ← Auth smoke + security tests
│   │   │   └── transfers/transfer.cy.js     ← Business logic + bug tests
│   │   └── cypress/support/commands.js      ← Custom commands (loginByApi, etc.)
│   │
│   ├── ui/selenium/              ← Selenium + TestNG (Java)
│   │   ├── pom.xml               ← Maven deps (Selenium 4, TestNG, Allure, REST Assured)
│   │   └── src/main/java/com/bank/
│   │       ├── pages/            ← Page Object Model
│   │       │   ├── LoginPage.java
│   │       │   ├── DashboardPage.java
│   │       │   └── TransferPage.java
│   │       ├── tests/
│   │       │   └── LoginTest.java           ← TestNG tests with Allure annotations
│   │       └── utils/
│   │           ├── BaseTest.java            ← WebDriver lifecycle + screenshots
│   │           └── ApiHelper.java           ← REST Assured for test setup
│   │
│   └── performance/              ← JMeter
│       ├── bankapi-load.jmx      ← Load/stress/spike test plans
│       └── assert_thresholds.py  ← SLA enforcement script (fails CI if breached)
│
├── scripts/
│   └── snyk-scan.sh              ← Wrapper: dep + code + container scans
│
├── .snyk                         ← Snyk policy (ignore rules with justification)
├── docker-compose.yml            ← Full stack: API + Cypress + Newman + JMeter
└── azure-pipelines.yml           ← 7-stage CI/CD pipeline
```

---

## The 3 Seeded Bugs (Find Them in Tests)

| Bug | Endpoint | Description | How to detect |
|-----|----------|-------------|---------------|
| #1 | POST /api/transfers | Negative `amount` accepted — allows fund theft | Postman negative test / Cypress bug test |
| #2 | POST /api/transfers | Race condition on balance check — concurrent transfers can overdraw | JMeter spike test with concurrent users |
| #3 | POST /api/transfers | Response leaks recipient's account balance | Postman response assertion / Cypress |

---

## Running Individual Test Suites

### Postman (Newman)
```bash
# Run full collection
newman run tests/api/BankAPI.postman_collection.json \
  -e tests/api/environments/test.postman_environment.json \
  --reporters cli,junit --reporter-junit-export reports/api-results.xml

# Run a specific folder only
newman run tests/api/BankAPI.postman_collection.json \
  -e tests/api/environments/test.postman_environment.json \
  --folder "1 — Authentication"
```

### Cypress
```bash
# Interactive mode (watch tests run)
npx cypress open

# Headless CI mode — full suite
npx cypress run

# Run a single spec
npx cypress run --spec "cypress/integration/auth/login.cy.js"

# Run with specific tag (smoke tests only)
npx cypress run --env grepTags=@smoke
```

### Selenium
```bash
# All tests
mvn test

# Smoke tests only
mvn test -Dgroups=smoke

# Specific browser
mvn test -Dbrowser=firefox -Dheadless=false

# Generate Allure report after run
mvn allure:report
open target/site/allure-maven-plugin/index.html
```

### JMeter (CLI — headless)
```bash
# Load test (200 users, 5 min)
jmeter -n -t tests/performance/bankapi-load.jmx \
  -l reports/results.jtl \
  -e -o reports/html-report \
  -Jhost=localhost -Jport=3000 \
  -Jthreads=200 -Jrampup=60 -Jduration=300

# Stress test (ramp to 1000 users)
jmeter -n -t tests/performance/bankapi-load.jmx \
  -Jthreads=1000 -Jrampup=120 -Jduration=300

# Assert SLAs
python tests/performance/assert_thresholds.py reports/results.jtl \
  --p95 2000 --error-rate 1.0 --throughput 10
```

### Snyk
```bash
# Dependency scan
cd app && snyk test --severity-threshold=high

# Code + secret scan
snyk code test

# Container scan
snyk container test bankapi:latest --severity-threshold=high

# All-in-one (uses snyk-scan.sh)
SNYK_TOKEN=your-token ./scripts/snyk-scan.sh --image bankapi:latest
```

---

## Docker — Full Stack
```bash
# Start API only
docker-compose up bankapi

# Run all tests via Docker (no local install needed)
docker-compose --profile test up --abort-on-container-exit

# Run performance tests
docker-compose --profile performance up --abort-on-container-exit
```

---

## Interview Cheat Sheet — Key Things to Say

### On Postman/Newman
> *"I used Newman — the CLI runner for Postman — to execute the collection headlessly in the Azure DevOps pipeline. Newman supports JUnit XML output which Azure Test Plans can ingest and display as a test results dashboard."*

> *"I used collection variables to chain requests — the login request saved the JWT token, and every subsequent request picked it up automatically via `{{auth_token}}`. This simulates a real authenticated session without duplicating credentials."*

### On Cypress
> *"I preferred `cy.intercept()` over stubs for backend API calls — it lets me assert on what the UI actually sent to the API, not just what I told it to send. That catches a whole class of bugs where the form serialises data incorrectly."*

> *"I used a custom `loginByApi` command that authenticates via REST rather than the UI form. This cuts setup time by 80% and makes tests focused — you test one thing, not the login form plus the thing."*

### On Selenium
> *"I followed the Page Object Model strictly — zero raw WebDriver calls in test methods. Every interaction went through a page class. When the UI redesign changed 30 element IDs, I updated 3 page classes and zero test files."*

> *"I used WebDriverManager to automatically manage ChromeDriver versions — no more 'ChromeDriver version mismatch' failures after browser updates."*

### On Snyk
> *"Snyk runs three separate scans in our pipeline: dependency CVEs in package.json, static code analysis for injection risks and hardcoded credentials, and a container scan against the Docker image. The container scan is important because a clean npm audit can still ship a vulnerable Alpine base image with unpatched OpenSSL."*

> *"We set `--severity-threshold=high` so the pipeline only blocks on HIGH or CRITICAL. Medium and Low generate a report but don't stop deployment — otherwise developers would suppress everything to get PRs merged."*

### On JMeter
> *"I wrote a Python script that parses the JTL results and exits with code 1 if any SLA is breached — p95 > 2 seconds or error rate > 1%. Azure DevOps treats a non-zero exit as a failed step, so this is the actual quality gate. The JMeter HTML report is evidence, but the script is enforcement."*

> *"We discovered Bug #2 — the race condition on concurrent transfers — through JMeter spike testing. 50 concurrent transfer requests occasionally produced balances below zero. That would never have been caught in functional testing."*

### On Azure DevOps
> *"I designed the pipeline with the fail-fast principle — security scans happen after functional tests because there's no point scanning code that doesn't work. But container scans happen before pushing the image to the registry, so we never pollute the registry with vulnerable images."*

> *"Nightly and PR pipelines are different. PRs run stages 1-4 in about 12 minutes. Nightly runs the full suite including performance tests and sends a Slack notification. This means developers get fast feedback on PRs but we still have comprehensive overnight validation."*

---

## SLA Thresholds Reference

| Metric | Threshold | Rationale |
|--------|-----------|-----------|
| p95 response time | < 2,000ms | 95% of users experience sub-2s responses |
| p99 response time | < 5,000ms | Tail latency stays within acceptable UX |
| Average response | < 800ms | Normal operations feel instant |
| Error rate | < 1% | Banking SLA — 99%+ availability |
| Throughput | > 10 req/s | Minimum capacity floor |
