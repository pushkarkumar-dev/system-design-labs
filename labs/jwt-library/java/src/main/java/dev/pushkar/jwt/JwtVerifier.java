package dev.pushkar.jwt;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSVerifier;
import com.nimbusds.jose.crypto.MACVerifier;
import com.nimbusds.jose.crypto.RSASSAVerifier;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.nimbusds.jwt.proc.BadJWTException;

import java.security.interfaces.RSAPublicKey;
import java.text.ParseException;
import java.time.Clock;
import java.util.Date;

/**
 * v2 with Nimbus: the server says which algorithm, which key and which audience it accepts.
 *
 * <p>Nimbus compares the signature. The rest is up to you: it does not check an audience unless you
 * ask for it, and neither does Spring.
 */
public class JwtVerifier {

    private final JWSAlgorithm algorithm;
    private final JWSVerifier signature;
    private final String audience;
    private final Clock clock;

    public JwtVerifier(RSAPublicKey key, String audience, Clock clock) {
        this(JWSAlgorithm.RS256, new RSASSAVerifier(key), audience, clock);
    }

    public JwtVerifier(byte[] secret, String audience, Clock clock) throws JOSEException {
        this(JWSAlgorithm.HS256, new MACVerifier(secret), audience, clock);
    }

    private JwtVerifier(JWSAlgorithm algorithm, JWSVerifier signature, String audience, Clock clock) {
        this.algorithm = algorithm;
        this.signature = signature;
        this.audience = audience;
        this.clock = clock;
    }

    public JWTClaimsSet verify(String token) throws ParseException, JOSEException, BadJWTException {
        SignedJWT jwt = SignedJWT.parse(token);
        JWSAlgorithm written = jwt.getHeader().getAlgorithm();
        if (!algorithm.equals(written)) {
            throw new BadJWTException("algorithm mismatch: the token says " + written + ", we use " + algorithm);
        }
        if (!jwt.verify(signature)) {
            throw new BadJWTException("signature verification failed");
        }
        JWTClaimsSet claims = jwt.getJWTClaimsSet();
        if (!claims.getAudience().contains(audience)) {
            throw new BadJWTException("the token is not for " + audience);
        }
        Date end = claims.getExpirationTime();
        if (end == null || !clock.instant().isBefore(end.toInstant())) {
            throw new BadJWTException("the token has expired");
        }
        return claims;
    }
}
