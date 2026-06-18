package com.bank.utils;

import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.response.Response;
import io.restassured.specification.RequestSpecification;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

import java.util.HashMap;
import java.util.Map;

/**
 * API Helper — REST Assured wrapper for:
 * 1. Test data setup (login via API instead of UI for speed)
 * 2. State validation after UI actions
 * 3. DB reset between tests
 *
 * Industry pattern: Use API for setup/teardown, UI only for the feature being tested.
 */
public class ApiHelper {

    private static final Logger log = LogManager.getLogger(ApiHelper.class);
    private static final String API_URL = System.getProperty("api.url", "http://localhost:3000/api");
    private String authToken;

    public ApiHelper() {
        RestAssured.baseURI = API_URL;
        RestAssured.enableLoggingOfRequestAndResponseIfValidationFails();
    }

    /** Login via API and cache token */
    public String login(String email, String password) {
        Map<String, String> body = new HashMap<>();
        body.put("email", email);
        body.put("password", password);

        Response response = RestAssured
            .given()
                .contentType(ContentType.JSON)
                .body(body)
            .when()
                .post("/auth/login")
            .then()
                .statusCode(200)
                .extract().response();

        authToken = response.jsonPath().getString("token");
        log.info("[API] Logged in as {} — token cached", email);
        return authToken;
    }

    /** Reset DB to initial state */
    public void resetDatabase() {
        Response response = RestAssured
            .given()
                .post("/test/reset")
            .then()
                .statusCode(200)
                .extract().response();
        log.info("[API] Database reset: {}", response.jsonPath().getString("message"));
    }

    /** Get account balance for assertion after UI action */
    public double getAccountBalance(String accountId) {
        return authenticatedRequest()
            .get("/accounts/" + accountId + "/balance")
            .then()
                .statusCode(200)
                .extract()
                .jsonPath().getDouble("balance");
    }

    /** Make transfer via API (for test setup, not under test) */
    public String makeTransfer(String fromAccountId, String toAccountId, double amount, String description) {
        Map<String, Object> body = new HashMap<>();
        body.put("fromAccountId", fromAccountId);
        body.put("toAccountId", toAccountId);
        body.put("amount", amount);
        body.put("description", description);

        return authenticatedRequest()
            .contentType(ContentType.JSON)
            .body(body)
            .post("/transfers")
            .then()
                .statusCode(201)
                .extract()
                .jsonPath().getString("transaction.id");
    }

    private RequestSpecification authenticatedRequest() {
        if (authToken == null) throw new IllegalStateException("Not logged in. Call login() first.");
        return RestAssured.given()
            .header("Authorization", "Bearer " + authToken)
            .contentType(ContentType.JSON);
    }
}
