package dev.pushkar.jwt;

import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jwt.JWTClaimsSet;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.http.RequestEntity;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;

/** v3 in Spring. A small server in this test plays the login server and publishes the list of keys. */
@AutoConfigureTestRestTemplate
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ResourceServerTest {

    static final List<com.nimbusds.jose.jwk.JWK> published = new CopyOnWriteArrayList<>();
    static final AtomicInteger asked = new AtomicInteger();
    static final HttpServer loginServer = startLoginServer();
    static final RSAKey first = newKey("key-1");

    @Autowired
    TestRestTemplate http;

    @DynamicPropertySource
    static void whereTheKeysAre(DynamicPropertyRegistry settings) {
        settings.add("spring.security.oauth2.resourceserver.jwt.jwk-set-uri",
                () -> "http://localhost:" + loginServer.getAddress().getPort() + "/keys");
    }

    @AfterAll
    static void stop() {
        loginServer.stop(0);
    }

    @Test
    void anHonestTokenGetsIn() throws Exception {
        ResponseEntity<String> answer = me(token(first, "shop-api", 3600));
        assertThat(answer.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(answer.getBody()).contains("\"sub\":\"ana\"");
    }

    @Test
    void everythingElseStaysOut() throws Exception {
        String honest = token(first, "shop-api", 3600);
        String forged = AlgorithmConfusionDemo.forge(honest, first.toRSAPublicKey().getEncoded());
        assertThat(http.getForEntity("/me", String.class).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(me(forged).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(me(AlgorithmConfusionDemo.forgeUnsigned(honest)).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(me(token(first, "print-api", 3600)).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        // Spring forgives clocks that are up to 60 seconds wrong, so take two minutes.
        assertThat(me(token(first, "shop-api", -120)).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void aNewKeyNeedsNoRestart() throws Exception {
        String old = token(first, "shop-api", 3600);
        assertThat(me(old).getStatusCode()).isEqualTo(HttpStatus.OK);
        RSAKey second = newKey("key-2");
        assertThat(me(token(second, "shop-api", 3600)).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(me(old).getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    /** v3 in Go waits ten seconds between two questions. Spring asks again at every name it does not know. */
    @Test
    void everyMadeUpNameIsAQuestionToTheLoginServer() throws Exception {
        assertThat(me(token(first, "shop-api", 3600)).getStatusCode()).isEqualTo(HttpStatus.OK);
        int before = asked.get();
        for (int i = 0; i < 20; i++) {
            RSAKey madeUp = new RSAKey.Builder(first).keyID("made-up-" + i).build();
            assertThat(me(token(madeUp, "shop-api", 3600)).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        }
        assertThat(asked.get() - before).isEqualTo(20);
    }

    ResponseEntity<String> me(String token) {
        return http.exchange(RequestEntity.get("/me").header("Authorization", "Bearer " + token).build(), String.class);
    }

    static String token(RSAKey key, String audience, int seconds) throws Exception {
        return new JwtSignerRS256(key).sign(new JWTClaimsSet.Builder()
                .subject("ana").audience(audience).claim("role", "user")
                .expirationTime(Date.from(Instant.now().plusSeconds(seconds))).build());
    }

    /** Makes a key and puts its public half on the list. */
    static RSAKey newKey(String name) {
        try {
            RSAKey key = JwtSignerRS256.generateKeyPair(name);
            published.add(key.toPublicJWK());
            return key;
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    static HttpServer startLoginServer() {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
            server.createContext("/keys", exchange -> {
                asked.incrementAndGet();
                byte[] body = new JWKSet(List.copyOf(published)).toString().getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().set("Content-Type", "application/json");
                exchange.sendResponseHeaders(200, body.length);
                exchange.getResponseBody().write(body);
                exchange.close();
            });
            server.start();
            return server;
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }
}
