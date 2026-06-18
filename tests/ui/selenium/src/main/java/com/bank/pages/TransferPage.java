package com.bank.pages;

import org.openqa.selenium.WebDriver;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.FindBy;
import org.openqa.selenium.support.PageFactory;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.Select;
import org.openqa.selenium.support.ui.WebDriverWait;

import java.time.Duration;

public class TransferPage {

    private final WebDriver driver;
    private final WebDriverWait wait;

    @FindBy(css = "[data-cy='from-account'], #fromAccount, select[name='fromAccount']")
    private WebElement fromAccountDropdown;

    @FindBy(css = "[data-cy='to-account'], #toAccount, input[name='toAccount']")
    private WebElement toAccountField;

    @FindBy(css = "[data-cy='amount'], #amount, input[name='amount']")
    private WebElement amountField;

    @FindBy(css = "[data-cy='description'], #description, input[name='description']")
    private WebElement descriptionField;

    @FindBy(css = "[data-cy='submit-transfer'], button[type='submit'], .submit-transfer")
    private WebElement submitButton;

    @FindBy(css = "[data-cy='success-message'], .success, .alert-success")
    private WebElement successMessage;

    @FindBy(css = "[data-cy='error-message'], .error, .alert-danger")
    private WebElement errorMessage;

    public TransferPage(WebDriver driver) {
        this.driver = driver;
        this.wait = new WebDriverWait(driver, Duration.ofSeconds(15));
        PageFactory.initElements(driver, this);
    }

    public TransferPage selectFromAccount(String accountId) {
        wait.until(ExpectedConditions.elementToBeClickable(fromAccountDropdown));
        new Select(fromAccountDropdown).selectByValue(accountId);
        return this;
    }

    public TransferPage enterToAccount(String accountNumber) {
        toAccountField.clear();
        toAccountField.sendKeys(accountNumber);
        return this;
    }

    public TransferPage enterAmount(String amount) {
        amountField.clear();
        amountField.sendKeys(amount);
        return this;
    }

    public TransferPage enterDescription(String description) {
        descriptionField.clear();
        descriptionField.sendKeys(description);
        return this;
    }

    public TransferPage submitTransfer() {
        submitButton.click();
        return this;
    }

    public boolean isSuccessDisplayed() {
        try {
            wait.until(ExpectedConditions.visibilityOf(successMessage));
            return successMessage.isDisplayed();
        } catch (Exception e) {
            return false;
        }
    }

    public String getSuccessMessage() {
        wait.until(ExpectedConditions.visibilityOf(successMessage));
        return successMessage.getText();
    }

    public boolean isErrorDisplayed() {
        try {
            wait.until(ExpectedConditions.visibilityOf(errorMessage));
            return errorMessage.isDisplayed();
        } catch (Exception e) {
            return false;
        }
    }

    public String getErrorMessage() {
        wait.until(ExpectedConditions.visibilityOf(errorMessage));
        return errorMessage.getText();
    }
}
