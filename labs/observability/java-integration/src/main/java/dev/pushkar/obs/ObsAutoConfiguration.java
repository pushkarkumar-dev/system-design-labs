package dev.pushkar.obs;

import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.restclient.RestClientCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.web.client.RestClient;

/** Wires both halves of a trace: the filter reads the header, and every RestClient of Spring hands it on. */
@AutoConfiguration
public class ObsAutoConfiguration {

    @Bean
    RestClientCustomizer handTheTraceOn() {
        return builder -> builder.requestInterceptor((request, body, next) -> {
            if (MDC.get("trace") != null) {
                var header = "00-" + MDC.get("trace") + "-" + MDC.get("span") + "-01";
                request.getHeaders().set("traceparent", header);
            }
            return next.execute(request, body);
        });
    }

    @Bean
    ObsClient obsClient(RestClient.Builder builder, @Value("${obs.base-url:http://localhost:8765}") String url) {
        return new ObsClient(builder.baseUrl(url).build());
    }

    @Bean
    TraceFilter traceFilter(ObsClient go, @Value("${obs.service:web}") String service) {
        return new TraceFilter(service, go);
    }
}
