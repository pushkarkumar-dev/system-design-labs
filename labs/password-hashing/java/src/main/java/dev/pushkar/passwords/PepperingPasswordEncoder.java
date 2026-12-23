package dev.pushkar.passwords;

import org.springframework.security.crypto.password.PasswordEncoder;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.Base64;

/**
 * v3: mixes one pepper into the password and gives the result to a slow hash. It does the same as
 * mix() in Go, byte for byte, so a row of one side opens on the other.
 */
public final class PepperingPasswordEncoder implements PasswordEncoder {

    private final PasswordEncoder slow;
    private final SecretKeySpec pepper;

    public PepperingPasswordEncoder(PasswordEncoder slow, byte[] pepper) {
        if (pepper.length < 32) {
            throw new IllegalArgumentException("a pepper needs at least 32 random bytes, this one has " + pepper.length);
        }
        this.slow = slow;
        this.pepper = new SecretKeySpec(pepper, "HmacSHA256");
    }

    @Override
    public String encode(CharSequence password) {
        return slow.encode(mix(password));
    }

    @Override
    public boolean matches(CharSequence password, String row) {
        return slow.matches(mix(password), row);
    }

    @Override
    public boolean upgradeEncoding(String row) {
        return slow.upgradeEncoding(row);
    }

    /** Always 44 letters. With password + pepper, bcrypt would cut the pepper off behind a long password. */
    private String mix(CharSequence password) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(pepper);
            byte[] mixed = mac.doFinal(password.toString().getBytes(StandardCharsets.UTF_8));
            return Base64.getEncoder().encodeToString(mixed);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }
}
