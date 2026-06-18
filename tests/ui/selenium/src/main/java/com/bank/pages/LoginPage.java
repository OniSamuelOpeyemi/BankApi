package com.bank.pages;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.openqa.selenium.*;
import org.openqa.selenium.support.FindBy;
import org.openqa.selenium.support.PageFactory;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.WebDriverWait;

import java.time.Duration;

/**
 * LoginPage — Page Object Model implementation.
 *
 * Pattern: All locators defined as fields (single place to update if UI changes).
 * Methods return the next page object — enables fluent test chaining:
 *   new LoginPage(driver).enterEmail("x").enterPassword("y").clickLogin()
 *
 * Zero raw WebDriver calls in test code — all interaction goes through page objects.
 */
public class LoginPage {

    private static final Logger log = LogManager.getLogger(LoginPage.class);

    private final WebDriver driver;
    private final WebDriverWait wait;

    // ─── LOCATORS ─────────────────────────────────────────────────
    // Using data-cy attributes (more stable than CSS class names or XPath)

    @FindBy(css = "[data-cy='email-input'], #email, input[type='email']")
    private WebElement emailField;

    @FindBy(css = "[data-cy='password-input'], #password, input[type='password']")
    private WebElement passwordField;

    @FindBy(css = "[data-cy='login-btn'], button[type='submit'], .login-button")
    private WebElement loginButton;

    @FindBy(css = "[data-cy='error-message'], .error-message, .alert-danger")
    private WebElement errorMessage;

    @FindBy(css = "[data-cy='email-error'], #email-error")
    private WebElement emailErrorMessage;

    @FindBy(css = "[data-cy='password-error'], #password-error")
    private WebElement passwordErrorMessage;

    @FindBy(css = "[data-cy='loading-spinner'], .spinner")
    private WebElement loadingSpinner;

    // ─── CONSTRUCTOR ──────────────────────────────────────────────

    public LoginPage(WebDriver driver) {
        this.driver = driver;
        this.wait = new WebDriverWait(driver, Duration.ofSeconds(15));
        PageFactory.initElements(driver, this);
    }

    // ─── NAVIGATION ──────────────────────────────────────────────

    public LoginPage open() {
        String baseUrl = System.getProperty("base.url", "http://localhost:3000");
        driver.get(baseUrl + "/login");
        waitForPageLoad();
        log.info("[LoginPage] Opened: {}", driver.getCurrentUrl());
        return this;
    }

    public LoginPage waitForPageLoad() {
        wait.until(ExpectedConditions.visibilityOf(emailField));
        wait.until(ExpectedConditions.visibilityOf(loginButton));
        return this;
    }

    // ─── ACTIONS ─────────────────────────────────────────────────

    public LoginPage enterEmail(String email) {
        wait.until(ExpectedConditions.elementToBeClickable(emailField));
        emailField.clear();
        emailField.sendKeys(email);
        log.debug("[LoginPage] Entered email: {}", email);
        return this;
    }

    public LoginPage enterPassword(String password) {
        wait.until(ExpectedConditions.elementToBeClickable(passwordField));
        passwordField.clear();
        passwordField.sendKeys(password);
        log.debug("[LoginPage] Entered password: ***");
        return this;
    }

    public DashboardPage clickLoginExpectingSuccess() {
        loginButton.click();
        log.info("[LoginPage] Login button clicked — expecting success");
        return new DashboardPage(driver);
    }

    public LoginPage clickLoginExpectingFailure() {
        loginButton.click();
        log.info("[LoginPage] Login button clicked — expecting failure");
        return this;
    }

    /** Full login action — chains all steps */
    public DashboardPage loginAs(String email, String password) {
        return enterEmail(email)
            .enterPassword(password)
            .clickLoginExpectingSuccess();
    }

    /** Tab through form (keyboard accessibility test) */
    public LoginPage tabToPasswordField() {
        emailField.sendKeys(Keys.TAB);
        return this;
    }

    // ─── STATE QUERIES ────────────────────────────────────────────

    public boolean isErrorDisplayed() {
        try {
            wait.until(ExpectedConditions.visibilityOf(errorMessage));
            return errorMessage.isDisplayed();
        } catch (TimeoutException e) {
            return false;
        }
    }

    public String getErrorMessage() {
        wait.until(ExpectedConditions.visibilityOf(errorMessage));
        return errorMessage.getText().trim();
    }

    public boolean isLoginButtonEnabled() {
        return loginButton.isEnabled();
    }

    public boolean isPasswordMasked() {
        return "password".equals(passwordField.getAttribute("type"));
    }

    public String getEmailFieldValue() {
        return emailField.getAttribute("value");
    }

    public String getPageTitle() {
        return driver.getTitle();
    }
}
