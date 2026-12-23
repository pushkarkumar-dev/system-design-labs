package dev.pushkar.jwt;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;

/** The login server's side with Nimbus: the private key signs, the public half can go on the internet. */
public class JwtSignerRS256 {

    private final RSAKey key;

    public JwtSignerRS256(RSAKey key) {
        this.key = key;
    }

    public static RSAKey generateKeyPair(String name) throws JOSEException {
        return new RSAKeyGenerator(2048).keyID(name).generate();
    }

    public String sign(JWTClaimsSet claims) throws JOSEException {
        JWSHeader header = new JWSHeader.Builder(JWSAlgorithm.RS256).keyID(key.getKeyID()).build();
        SignedJWT jwt = new SignedJWT(header, claims);
        jwt.sign(new RSASSASigner(key));
        return jwt.serialize();
    }

    /** The key without its private half: what a login server publishes. */
    public RSAKey publicKey() {
        return key.toPublicJWK();
    }
}
