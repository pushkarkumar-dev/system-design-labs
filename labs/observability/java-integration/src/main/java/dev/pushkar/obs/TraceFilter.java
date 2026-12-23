package dev.pushkar.obs;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.MDC;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.HexFormat;
import java.util.regex.Pattern;

/**
 * Watches this service, like {@code obs.Watch} in Go: continues the trace of the caller or starts one, and sends our
 * piece when the answer is ready. The IDs are in the MDC meanwhile, so every log line of the request can show them.
 */
public class TraceFilter extends OncePerRequestFilter {

    private static final Pattern HEADER = Pattern.compile("00-([0-9a-f]{32})-([0-9a-f]{16})-[0-9a-f]{2}");
    private static final SecureRandom RANDOM = new SecureRandom();

    private final String service;
    private final ObsClient go;

    public TraceFilter(String service, ObsClient go) {
        this.service = service;
        this.go = go;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        var sent = request.getHeader("traceparent");
        var header = HEADER.matcher(sent == null ? "" : sent);
        var known = header.matches();
        var trace = known ? header.group(1) : newId(16);
        var parent = known ? header.group(2) : null;
        var span = newId(8);
        response.setHeader("X-Trace", trace);   // a customer can tell us this number

        var time = Instant.now();
        var start = System.nanoTime();
        var status = 500;                       // until the service has answered
        try (var a = MDC.putCloseable("trace", trace); var b = MDC.putCloseable("span", span)) {
            chain.doFilter(request, response);
            status = response.getStatus();
        } finally {
            var ms = (System.nanoTime() - start) / 1e6;
            go.send(new Span(time, service, status, ms, request.getParameter("customer"), trace, span, parent, null));
        }
    }

    private static String newId(int bytes) {
        var id = new byte[bytes];
        RANDOM.nextBytes(id);
        return HexFormat.of().formatHex(id);
    }
}
