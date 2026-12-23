package dev.pushkar.oauth;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.RequestEntity;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;

import static org.assertj.core.api.Assertions.assertThat;

/** A small server in this test plays the login server: a discovery page and a list with one key. */
@AutoConfigureTestRestTemplate
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class PhotoApiTest {

    static final String PHOTOS = "https://photos.example";
    static final RSAKey key = newKey();
    static final HttpServer loginServer = startLoginServer();
    static final String issuer = "http://localhost:" + loginServer.getAddress().getPort();

    @Autowired
    TestRestTemplate http;

    @DynamicPropertySource
    static void whereTheLoginServerIs(DynamicPropertyRegistry settings) {
        settings.add("spring.security.oauth2.resourceserver.jwt.issuer-uri", () -> issuer);
    }

    @AfterAll
    static void stop() {
        loginServer.stop(0);
    }

    @Test
    void everybodySeesOnlyTheirOwnPhotos() {
        assertThat(list(token("alice", PHOTOS, "photos:read")).getBody()).isEqualTo("[\"beach.jpg\",\"dog.jpg\"]");
        assertThat(list(token("mallory", PHOTOS, "photos:read")).getBody()).isEqualTo("[]");
    }

    @Test
    void aTokenForReadingDeletesNothing() {
        ResponseEntity<String> refused = delete("bicycle.jpg", token("bob", PHOTOS, "photos:read"));
        assertThat(refused.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(refused.getHeaders().getFirst("WWW-Authenticate")).contains("insufficient_scope");

        String both = token("bob", PHOTOS, "photos:read photos:delete");
        assertThat(list(both).getBody()).isEqualTo("[\"bicycle.jpg\"]");
        assertThat(delete("bicycle.jpg", both).getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(list(both).getBody()).isEqualTo("[]");
    }

    @Test
    void aTokenForAnotherServiceIsRefused() {
        ResponseEntity<String> refused = list(token("alice", "https://quiz.example", "photos:read"));
        assertThat(refused.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(refused.getHeaders().getFirst("WWW-Authenticate")).contains("aud claim is not valid");
    }

    @Test
    void aTokenOfAnotherLoginServerIsRefused() {
        assertThat(list(sign(newKey(), issuer, "alice", PHOTOS, "photos:read", 3600)).getStatusCode())
                .isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(list(sign(key, "https://login.example", "alice", PHOTOS, "photos:read", 3600)).getStatusCode())
                .isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    void anOldTokenOrNoneIsRefused() {
        // Spring forgives clocks that are up to 60 seconds wrong, so take two minutes.
        assertThat(list(sign(key, issuer, "alice", PHOTOS, "photos:read", -120)).getStatusCode())
                .isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(http.getForEntity("/photos", String.class).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    ResponseEntity<String> list(String token) {
        return send(HttpMethod.GET, "/photos", token);
    }

    ResponseEntity<String> delete(String name, String token) {
        return send(HttpMethod.DELETE, "/photos/" + name, token);
    }

    ResponseEntity<String> send(HttpMethod method, String path, String token) {
        URI address = URI.create(http.getRootUri() + path);
        return http.exchange(RequestEntity.method(method, address).header("Authorization", "Bearer " + token).build(),
                String.class);
    }

    static String token(String user, String audience, String scope) {
        return sign(key, issuer, user, audience, scope, 3600);
    }

    static String sign(RSAKey with, String issuer, String user, String audience, String scope, int seconds) {
        try {
            SignedJWT token = new SignedJWT(
                    new JWSHeader.Builder(JWSAlgorithm.RS256).keyID(with.getKeyID()).build(),
                    new JWTClaimsSet.Builder().issuer(issuer).subject(user).audience(audience)
                            .claim("scope", scope).expirationTime(Date.from(Instant.now().plusSeconds(seconds)))
                            .build());
            token.sign(new RSASSASigner(with));
            return token.serialize();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    static RSAKey newKey() {
        try {
            return new RSAKeyGenerator(2048).keyID("test-key").algorithm(JWSAlgorithm.RS256).generate();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    static HttpServer startLoginServer() {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
            String self = "http://localhost:" + server.getAddress().getPort();
            page(server, "/.well-known/openid-configuration", """
                    {"issuer": "%s", "jwks_uri": "%s/keys", "subject_types_supported": ["public"]}""".formatted(self, self));
            page(server, "/keys", new JWKSet(key.toPublicJWK()).toString());
            server.start();
            return server;
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    static void page(HttpServer server, String path, String text) {
        byte[] body = text.getBytes(StandardCharsets.UTF_8);
        server.createContext(path, exchange -> {
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
    }
}
