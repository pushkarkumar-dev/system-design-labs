package dev.pushkar.ratelimit;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.client.RestClientException;
import org.springframework.web.servlet.HandlerInterceptor;

import java.io.IOException;
import java.util.Map;

/**
 * Asks the limiter before a controller runs. When the answer is no, the visitor
 * gets a 429 and the controller never hears of the request.
 *
 * <p>Nothing that a visitor can write into a request may decide about the limit:
 * <ul>
 *   <li>The tier comes from our own list of API keys, not from a header.
 *   <li>A key that is not on the list does not count as a key. Otherwise a
 *       visitor invents a new one for each request and starts at zero.
 *   <li>Everybody else is counted by address, and the address comes from the
 *       connection. Behind a proxy of your own that is the address of the proxy:
 *       set {@code server.forward-headers-strategy=native}. Tomcat then takes the
 *       address that the proxy has seen, not one that the visitor wrote.
 * </ul>
 */
public class RateLimitInterceptor implements HandlerInterceptor {

    private static final Logger log = LoggerFactory.getLogger(RateLimitInterceptor.class);

    private final RateLimiterClient client;
    private final Map<String, String> tierOfKey;

    public RateLimitInterceptor(RateLimiterClient client, Map<String, String> tierOfKey) {
        this.client = client;
        this.tierOfKey = tierOfKey;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler)
            throws IOException {
        String apiKey = request.getHeader("X-API-Key");
        String tier = apiKey == null ? null : tierOfKey.get(apiKey);
        String who = tier == null ? "ip:" + request.getRemoteAddr() : "key:" + apiKey;

        RateLimiterClient.Answer answer;
        try {
            answer = client.check(who, tier == null ? "free" : tier);
        } catch (RestClientException e) {
            // Fail open: better too many requests for a while than none at all.
            // For a login or a payment you may want the opposite.
            log.warn("no answer from the rate limiter, letting the request in: {}", e.getMessage());
            return true;
        }

        response.setHeader("X-RateLimit-Remaining", String.valueOf(answer.remaining()));
        if (answer.allowed()) {
            return true;
        }
        response.setStatus(429);
        response.setHeader("Retry-After", String.valueOf(answer.retryAfter()));
        response.setContentType("application/json");
        response.getWriter().write("{\"error\":\"rate limit exceeded\"}");
        return false;
    }
}
