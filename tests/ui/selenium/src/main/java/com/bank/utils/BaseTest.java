package com.bank.utils;

import io.github.bonigarcia.wdm.WebDriverManager;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.openqa.selenium.OutputType;
import org.openqa.selenium.TakesScreenshot;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.chrome.ChromeDriver;
import org.openqa.selenium.chrome.ChromeOptions;
import org.openqa.selenium.firefox.FirefoxDriver;
import org.openqa.selenium.firefox.FirefoxOptions;
import org.openqa.selenium.support.ui.WebDriverWait;
import org.testng.ITestResult;
import org.testng.annotations.*;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.Duration;

/**
 * Base class for all Selenium tests.
 * Handles: driver setup, teardown, screenshots on failure, timeouts.
 * All test classes extend this.
 */
public class BaseTest {

    protected static final Logger log = LogManager.getLogger(BaseTest.class);
    protected WebDriver driver;
    protected WebDriverWait wait;

    // Read from environment or system properties (set in CI pipeline)
    protected static final String BASE_URL  = System.getProperty("base.url",  "http://localhost:3000");
    protected static final String API_URL   = System.getProperty("api.url",   "http://localhost:3000/api");
    protected static final String BROWSER   = System.getProperty("browser",   "chrome");
    protected static final boolean HEADLESS = Boolean.parseBoolean(System.getProperty("headless", "true"));

    @BeforeMethod(alwaysRun = true)
    public void setUp() {
        log.info("Setting up {} {} driver (headless={})", BROWSER, "WebDriver", HEADLESS);

        driver = createDriver();
        driver.manage().window().maximize();
        driver.manage().timeouts().implicitlyWait(Duration.ofSeconds(10));
        driver.manage().timeouts().pageLoadTimeout(Duration.ofSeconds(30));

        // Explicit wait — used in page objects
        wait = new WebDriverWait(driver, Duration.ofSeconds(15));

        log.info("Driver initialized — navigating to {}", BASE_URL);
    }

    @AfterMethod(alwaysRun = true)
    public void tearDown(ITestResult result) {
        // Take screenshot on test failure
        if (result.getStatus() == ITestResult.FAILURE) {
            takeScreenshot(result.getName());
            log.error("TEST FAILED: {} — screenshot captured", result.getName());
        }

        if (driver != null) {
            driver.quit();
            log.info("Driver closed after test: {}", result.getName());
        }
    }

    private WebDriver createDriver() {
        return switch (BROWSER.toLowerCase()) {
            case "firefox" -> {
                WebDriverManager.firefoxdriver().setup();
                FirefoxOptions options = new FirefoxOptions();
                if (HEADLESS) options.addArguments("--headless");
                yield new FirefoxDriver(options);
            }
            default -> { // chrome
                WebDriverManager.chromedriver().setup();
                ChromeOptions options = new ChromeOptions();
                if (HEADLESS) {
                    options.addArguments("--headless=new");
                    options.addArguments("--no-sandbox");
                    options.addArguments("--disable-dev-shm-usage");
                    options.addArguments("--disable-gpu");
                    options.addArguments("--window-size=1920,1080");
                }
                // Security: disable insecure content blocking for local tests
                options.addArguments("--allow-insecure-localhost");
                yield new ChromeDriver(options);
            }
        };
    }

    protected void takeScreenshot(String testName) {
        try {
            File screenshot = ((TakesScreenshot) driver).getScreenshotAs(OutputType.FILE);
            Path destination = Paths.get("target", "screenshots",
                testName + "_" + System.currentTimeMillis() + ".png");
            Files.createDirectories(destination.getParent());
            Files.copy(screenshot.toPath(), destination);
            log.info("Screenshot saved: {}", destination.toAbsolutePath());
        } catch (Exception e) {
            log.warn("Could not take screenshot: {}", e.getMessage());
        }
    }
}
