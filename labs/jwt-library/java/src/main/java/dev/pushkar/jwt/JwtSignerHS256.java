package dev.pushkar.jwt;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.MACSigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;

/** v0 with Nimbus: one secret signs, and the same secret checks. It has to be 32 bytes or longer. */
public class JwtSignerHS256 {

    private final MACSigner signer;

    public JwtSignerHS256(byte[] secret) throws JOSEException {
        this.signer = new MACSigner(secret);
    }

    public String sign(JWTClaimsSet claims) throws JOSEException {
        SignedJWT jwt = new SignedJWT(new JWSHeader(JWSAlgorithm.HS256), claims);
        jwt.sign(signer);
        return jwt.serialize();
    }
}
