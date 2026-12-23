package dev.pushkar.jwt;

import com.nimbusds.jose.Algorithm;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.crypto.MACVerifier;
import com.nimbusds.jose.crypto.RSASSAVerifier;
import com.nimbusds.jwt.JWT;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.JWTParser;
import com.nimbusds.jwt.PlainJWT;
import com.nimbusds.jwt.SignedJWT;

import java.security.KeyFactory;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.X509EncodedKeySpec;
import java.time.Clock;
import java.time.Instant;
import java.util.Date;

/**
 * v1 with Nimbus, and the attack of 2015. Run: {@code mvn compile exec:java
 * -Dexec.mainClass=dev.pushkar.jwt.AlgorithmConfusionDemo}
 *
 * <p>The thief is a normal user with a token of his own. He writes "admin" into it, writes HS256 into
 * the header and signs with the bytes of the public key. He needs nothing that is secret.
 */
public class AlgorithmConfusionDemo {

    public static void main(String[] args) throws Exception {
        JwtSignerRS256 login = new JwtSignerRS256(JwtSignerRS256.generateKeyPair("key-1"));
        RSAPublicKey publicKey = login.publicKey().toRSAPublicKey();
        String honest = login.sign(new JWTClaimsSet.Builder()
                .subject("ana").audience("shop-api").claim("role", "user")
                .expirationTime(Date.from(Instant.now().plusSeconds(3600))).build());
        String forged = forge(honest, publicKey.getEncoded());

        System.out.println("The token says how to check it (v1): role = "
                + naiveVerify(forged, publicKey.getEncoded()).getClaim("role"));
        try {
            new JwtVerifier(publicKey, "shop-api", Clock.systemUTC()).verify(forged);
            System.out.println("The server says how to check it (v2): accepted. That is a bug.");
        } catch (Exception e) {
            System.out.println("The server says how to check it (v2): " + e.getMessage());
        }
    }

    /** verify(token, key): one key for every algorithm, and the token chooses. Don't copy this. */
    static JWTClaimsSet naiveVerify(String token, byte[] key) throws Exception {
        JWT jwt = JWTParser.parse(token);
        Algorithm written = jwt.getHeader().getAlgorithm();
        boolean fits = false;
        if (jwt instanceof PlainJWT) {
            fits = true; // "none"
        } else if (JWSAlgorithm.HS256.equals(written)) {
            fits = ((SignedJWT) jwt).verify(new MACVerifier(key));
        } else if (JWSAlgorithm.RS256.equals(written)) {
            var publicKey = KeyFactory.getInstance("RSA").generatePublic(new X509EncodedKeySpec(key));
            fits = ((SignedJWT) jwt).verify(new RSASSAVerifier((RSAPublicKey) publicKey));
        }
        if (!fits) {
            throw new SecurityException("signature verification failed");
        }
        return jwt.getJWTClaimsSet();
    }

    /** The thief's token: other claims, HS256, and the public key as the secret. */
    static String forge(String honest, byte[] publicKey) throws Exception {
        JWTClaimsSet claims = new JWTClaimsSet.Builder(SignedJWT.parse(honest).getJWTClaimsSet())
                .claim("role", "admin")
                .build();
        return new JwtSignerHS256(publicKey).sign(claims);
    }

    /** The same, without any signature. */
    static String forgeUnsigned(String honest) throws Exception {
        JWTClaimsSet claims = new JWTClaimsSet.Builder(SignedJWT.parse(honest).getJWTClaimsSet())
                .claim("role", "admin")
                .build();
        return new PlainJWT(claims).serialize();
    }
}
