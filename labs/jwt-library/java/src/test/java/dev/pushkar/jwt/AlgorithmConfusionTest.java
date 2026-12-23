package dev.pushkar.jwt;

import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.security.interfaces.RSAPublicKey;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Date;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** The versions v0 to v2 with Nimbus. The clock stands still. */
class AlgorithmConfusionTest {

    static final Instant NOON = Instant.parse("2026-01-01T12:00:00Z");
    static final byte[] SECRET = "a secret for tests, 32 bytes or more".getBytes(StandardCharsets.UTF_8);

    static JwtSignerRS256 login;
    static RSAPublicKey publicKey;
    static String honest;

    @BeforeAll
    static void logIn() throws Exception {
        login = new JwtSignerRS256(JwtSignerRS256.generateKeyPair("key-1"));
        publicKey = login.publicKey().toRSAPublicKey();
        honest = login.sign(ana().build());
    }

    static JWTClaimsSet.Builder ana() {
        return new JWTClaimsSet.Builder().subject("ana").audience("shop-api").claim("role", "user")
                .expirationTime(Date.from(NOON.plusSeconds(3600)));
    }

    static JwtVerifier shopAt(Instant time) {
        return new JwtVerifier(publicKey, "shop-api", Clock.fixed(time, ZoneOffset.UTC));
    }

    @Test
    void legitimateTokenAccepted() throws Exception {
        assertThat(shopAt(NOON).verify(honest).getSubject()).isEqualTo("ana");
        assertThat(AlgorithmConfusionDemo.naiveVerify(honest, publicKey.getEncoded()).getSubject()).isEqualTo("ana");
    }

    @Test
    void naiveVerifierAcceptsForgedToken() throws Exception {
        String forged = AlgorithmConfusionDemo.forge(honest, publicKey.getEncoded());
        assertThat(AlgorithmConfusionDemo.naiveVerify(forged, publicKey.getEncoded()).getClaim("role"))
                .isEqualTo("admin");
        String unsigned = AlgorithmConfusionDemo.forgeUnsigned(honest);
        assertThat(AlgorithmConfusionDemo.naiveVerify(unsigned, publicKey.getEncoded()).getClaim("role"))
                .isEqualTo("admin");
    }

    @Test
    void safeVerifierRejectsForgedToken() throws Exception {
        String forged = AlgorithmConfusionDemo.forge(honest, publicKey.getEncoded());
        assertThatThrownBy(() -> shopAt(NOON).verify(forged))
                .hasMessageContaining("algorithm mismatch")
                .hasMessageContaining("HS256")  // what the token says
                .hasMessageContaining("RS256"); // what the server uses
        String unsigned = AlgorithmConfusionDemo.forgeUnsigned(honest);
        assertThatThrownBy(() -> shopAt(NOON).verify(unsigned)).isInstanceOf(Exception.class);
    }

    @Test
    void wrongKeyRejected() throws Exception {
        RSAKey other = JwtSignerRS256.generateKeyPair("key-1"); // the same name, another key
        String token = new JwtSignerRS256(other).sign(ana().build());
        assertThatThrownBy(() -> shopAt(NOON).verify(token)).hasMessageContaining("signature verification failed");
    }

    @Test
    void tokenForAnotherServiceRejected() throws Exception {
        String token = login.sign(ana().audience("print-api").build());
        assertThatThrownBy(() -> shopAt(NOON).verify(token)).hasMessageContaining("not for shop-api");
    }

    @Test
    void expiredTokenRejected() throws Exception {
        assertThat(shopAt(NOON.plusSeconds(3599)).verify(honest)).isNotNull();
        assertThatThrownBy(() -> shopAt(NOON.plusSeconds(3600)).verify(honest)).hasMessageContaining("expired");
    }

    @Test
    void hs256RoundTrip() throws Exception {
        String token = new JwtSignerHS256(SECRET).sign(ana().build());
        JwtVerifier verifier = new JwtVerifier(SECRET, "shop-api", Clock.fixed(NOON, ZoneOffset.UTC));
        assertThat(verifier.verify(token).getSubject()).isEqualTo("ana");
    }

    @Test
    void hs256WrongSecret() throws Exception {
        String token = new JwtSignerHS256("another secret, also 32 bytes or more".getBytes(StandardCharsets.UTF_8))
                .sign(ana().build());
        JwtVerifier verifier = new JwtVerifier(SECRET, "shop-api", Clock.fixed(NOON, ZoneOffset.UTC));
        assertThatThrownBy(() -> verifier.verify(token)).hasMessageContaining("signature verification failed");
    }

    @Test
    void jwksRoundTrip() throws Exception {
        RSAKey read = RSAKey.parse(login.publicKey().toJSONString());
        assertThat(read.isPrivate()).isFalse();
        assertThat(read.toRSAPublicKey().getModulus()).isEqualTo(publicKey.getModulus());
        assertThat(SignedJWT.parse(honest).getHeader().getKeyID()).isEqualTo(read.getKeyID());
    }
}
