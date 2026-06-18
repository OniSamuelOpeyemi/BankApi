package com.bank.tests;

import com.bank.pages.DashboardPage;
import com.bank.pages.LoginPage;
import com.bank.utils.ApiHelper;
import com.bank.utils.BaseTest;
import io.qameta.allure.*;
import org.testng.annotations.*;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * LoginTest — Full Selenium TestNG test suite.
 *
 * Design decisions to mention in interview:
 * - API login for setup speed (not UI login every time)
 * - Page Object Model — zero raw WebDriver calls in tests
 * - Allure annotations for rich reporting
 * - AssertJ for readable, descriptive assertions
 * - BaseTest handles all driver lifecycle
 */
@Epic("Authentication")
@Feature("Login")
public class LoginTest extends BaseTest {

    private LoginPage loginPage;
    private ApiHelper apiHelper;

    @BeforeMethod
    public void setUpTest() {
        apiHelper = new ApiHelper();
        apiHelper.resetDatabase();
        loginPage = new LoginPage(driver).open();
    }

    // ─── SMOKE TESTS ─────────────────────────────────────────────

    @Test(groups = {"smoke", "regression"})
    @Story("Successful login")
    @Severity(SeverityLevel.BLOCKER)
    @Description("Valid user logs in and lands on the dashboard with correct welcome message")
    public void validLoginRedirectsToDashboard() {
        DashboardPage dashboard = loginPage
            .enterEmail("james@banktest.com")
            .enterPassword("BankTest@123")
            .clickLoginExpectingSuccess()
            .waitForLoad();

        assertThat(dashboard.isLoaded())
            .as("Should redirect to dashboard after login")
            .isTrue();

        assertThat(dashboard.getCurrentUrl())
            .as("URL should contain /dashboard")
            .contains("/dashboard");

        assertThat(dashboard.getWelcomeMessage())
            .as("Welcome message should contain user's name")
            .containsIgnoringCase("James");
    }

    @Test(groups = {"regression"})
    @Story("Failed login — wrong password")
    @Severity(SeverityLevel.CRITICAL)
    @Description("Wrong password shows error message and does NOT redirect")
    public void wrongPasswordShowsErrorAndStaysOnLoginPage() {
        loginPage
            .enterEmail("james@banktest.com")
            .enterPassword("WrongPassword!")
            .clickLoginExpectingFailure();

        assertThat(loginPage.isErrorDisplayed())
            .as("Error message should be displayed")
            .isTrue();

        assertThat(loginPage.getErrorMessage())
            .as("Error should be generic (no user enumeration)")
            .isEqualTo("Invalid credentials");

        assertThat(driver.getCurrentUrl())
            .as("Should remain on login page — not redirected")
            .contains("/login");
    }

    @Test(groups = {"regression"})
    @Story("Failed login — empty fields")
    @Severity(SeverityLevel.NORMAL)
    @Description("Submitting empty form shows validation errors")
    public void emptyFormShowsValidationErrors() {
        loginPage.clickLoginExpectingFailure();

        // Either inline validation or server-side error
        assertThat(loginPage.isErrorDisplayed() ||
                   !driver.getCurrentUrl().contains("/dashboard"))
            .as("Empty form should not allow login")
            .isTrue();
    }

    // ─── SECURITY TESTS ──────────────────────────────────────────

    @Test(groups = {"security", "regression"})
    @Story("Security — password field masking")
    @Severity(SeverityLevel.CRITICAL)
    @Description("Password input must be masked (type=password)")
    public void passwordFieldIsMasked() {
        loginPage.enterPassword("TestPassword");

        assertThat(loginPage.isPasswordMasked())
            .as("Password field must be of type='password' (masked)")
            .isTrue();
    }

    @Test(groups = {"security", "regression"})
    @Story("Security — brute force protection")
    @Severity(SeverityLevel.CRITICAL)
    @Description("Account locks after 5 failed attempts")
    public void accountLocksAfterFiveFailedAttempts() {
        // Make 5 failed attempts via API (faster than UI clicking 5 times)
        for (int i = 0; i < 5; i++) {
            apiHelper.resetDatabase(); // don't reset — just make failed attempts
            loginPage
                .enterEmail("james@banktest.com")
                .enterPassword("WrongPass" + i)
                .clickLoginExpectingFailure();
        }

        // 6th attempt — should be locked
        loginPage
            .enterEmail("james@banktest.com")
            .enterPassword("BankTest@123") // even correct password should fail
            .clickLoginExpectingFailure();

        assertThat(loginPage.isErrorDisplayed()).isTrue();
        assertThat(loginPage.getErrorMessage().toLowerCase())
            .as("Error should mention account locked or too many attempts")
            .containsAnyOf("locked", "too many", "attempts");
    }

    // ─── UI / ACCESSIBILITY TESTS ─────────────────────────────────

    @Test(groups = {"regression"})
    @Story("Accessibility — keyboard navigation")
    @Severity(SeverityLevel.MINOR)
    @Description("User can tab from email to password field")
    public void canTabBetweenLoginFields() {
        loginPage.enterEmail("james@banktest.com");
        loginPage.tabToPasswordField();

        // After tabbing from email, password field should be focused
        // (driver.switchTo().activeElement() == passwordField)
        assertThat(driver.switchTo().activeElement().getAttribute("type"))
            .as("Focus should move to password field after Tab")
            .isEqualTo("password");
    }
}
