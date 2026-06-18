package com.bank.pages;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.FindBy;
import org.openqa.selenium.support.PageFactory;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.WebDriverWait;

import java.time.Duration;

public class DashboardPage {

    private static final Logger log = LogManager.getLogger(DashboardPage.class);
    private final WebDriver driver;
    private final WebDriverWait wait;

    @FindBy(css = "[data-cy='account-balance'], .account-balance, .balance-amount")
    private WebElement accountBalance;

    @FindBy(css = "[data-cy='welcome-message'], .welcome, h1")
    private WebElement welcomeMessage;

    @FindBy(css = "[data-cy='transfer-btn'], .transfer-button, a[href*='transfer']")
    private WebElement transferButton;

    @FindBy(css = "[data-cy='logout-btn'], .logout, button.logout")
    private WebElement logoutButton;

    @FindBy(css = "[data-cy='transaction-list'], .transactions, .transaction-history")
    private WebElement transactionList;

    public DashboardPage(WebDriver driver) {
        this.driver = driver;
        this.wait = new WebDriverWait(driver, Duration.ofSeconds(15));
        PageFactory.initElements(driver, this);
    }

    public DashboardPage waitForLoad() {
        wait.until(ExpectedConditions.urlContains("/dashboard"));
        wait.until(ExpectedConditions.visibilityOf(accountBalance));
        log.info("[DashboardPage] Dashboard loaded");
        return this;
    }

    public boolean isLoaded() {
        try {
            wait.until(ExpectedConditions.urlContains("/dashboard"));
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    public String getWelcomeMessage() {
        wait.until(ExpectedConditions.visibilityOf(welcomeMessage));
        return welcomeMessage.getText();
    }

    public String getAccountBalanceText() {
        wait.until(ExpectedConditions.visibilityOf(accountBalance));
        return accountBalance.getText();
    }

    public TransferPage clickTransfer() {
        wait.until(ExpectedConditions.elementToBeClickable(transferButton));
        transferButton.click();
        return new TransferPage(driver);
    }

    public LoginPage clickLogout() {
        wait.until(ExpectedConditions.elementToBeClickable(logoutButton));
        logoutButton.click();
        return new LoginPage(driver);
    }

    public String getCurrentUrl() {
        return driver.getCurrentUrl();
    }
}
