package dev.pushkar.passwords;

import org.springframework.security.crypto.argon2.Argon2PasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

/** v2, with the settings of the Go lab: the second choice of RFC 9106. A row says which settings it has. */
public final class PasswordHasherArgon2 {

    static final int SALT_BYTES = 16;
    static final int HASH_BYTES = 32;
    static final int LANES = 4;
    static final int MEMORY_KIB = 64 * 1024;
    static final int PASSES = 3;

    private PasswordHasherArgon2() {}

    public static PasswordEncoder recommended() {
        return new Argon2PasswordEncoder(SALT_BYTES, HASH_BYTES, LANES, MEMORY_KIB, PASSES);
    }
}
